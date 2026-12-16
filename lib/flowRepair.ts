// Repairs a flow file written by hand or by an AI (ChatGPT, Claude…) so its
// connections draw: such files rarely name a line's output the way the builder
// does ("btn:<button id>", "row:<row id>", "next", "any", "card:…"). Lines are
// matched to the step's real outputs by handle, button id, button title or
// position; lines written inside the steps ("next": "step_2" on a button) are
// turned into real lines; missing ids are filled in; and a flow with no usable
// positions is laid out as a tree. An exported flow passes through unchanged.
import type { FlowEdge, FlowGraph, FlowNode, FlowNodeType, FlowOption } from "@/types";
import { outputsOf, uid } from "@/lib/flows";
import { tidyLayout } from "@/lib/flowLayout";

type Any = Record<string, unknown>;
const obj = (v: unknown): Any => (v && typeof v === "object" && !Array.isArray(v) ? (v as Any) : {});
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const norm = (v: unknown) => str(v).toLowerCase().replace(/[\s_\-]+/g, " ").trim();

const TYPES: FlowNodeType[] = ["trigger", "message", "list", "carousel", "cards", "question", "slot_picker", "tag", "assign", "end"];
const TYPE_ALIASES: Record<string, FlowNodeType> = {
  start: "trigger", trigger: "trigger", template: "trigger", entry: "trigger",
  message: "message", text: "message", buttons: "message", button: "message", reply: "message", send: "message", media: "message",
  list: "list", menu: "list",
  carousel: "carousel",
  cards: "cards", card: "cards", products: "cards",
  question: "question", input: "question", ask: "question",
  tag: "tag", label: "tag",
  assign: "assign", handoff: "assign", "hand off": "assign", agent: "assign", human: "assign",
  end: "end", stop: "end", finish: "end",
};

/** Where a line points to, under any of the names generators use. */
const TARGET_KEYS = ["next", "target", "to", "goto", "goTo", "nextStep", "next_step", "nextNodeId", "targetId"];
const targetOf = (o: Any) => {
  for (const k of TARGET_KEYS) if (str(o[k])) return str(o[k]);
  return "";
};

function cleanOptions(list: unknown, prefix: string): FlowOption[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  return list.map((raw) => {
    const o = typeof raw === "string" ? { title: raw } : obj(raw);
    let id = str(o.id) || str(o.value) || str(o.payload);
    if (!id || seen.has(id)) id = uid(prefix);
    seen.add(id);
    const out: FlowOption & Any = { ...o, id, title: str(o.title) || str(o.text) || str(o.label) || str(o.name) };
    for (const k of TARGET_KEYS) delete out[k];
    delete out.value; delete out.payload; delete out.label; delete out.name;
    if (!out.text || out.text === out.title) delete out.text;
    // Remember where the generator pointed this option (read below, then dropped).
    if (targetOf(o)) (out as Any).__to = targetOf(o);
    return out;
  });
}

export interface RepairReport {
  graph: FlowGraph;
  /** Lines that were matched to an output or created from a step's "next". */
  fixedLines: number;
  /** Lines that pointed at a step that doesn't exist, or had no output left. */
  droppedLines: number;
  laidOut: boolean;
  addedStart: boolean;
}

export function repairGraph(input: unknown): RepairReport {
  const g = obj(input);
  const rawNodes = Array.isArray(g.nodes) ? g.nodes : Array.isArray(g.steps) ? g.steps : [];
  const rawEdges = Array.isArray(g.edges) ? g.edges : Array.isArray(g.connections) ? g.connections : Array.isArray(g.links) ? g.links : [];

  // ── Steps ──
  const ids = new Set<string>();
  const inline: { source: string; handle: string; target: string }[] = [];
  let positioned = 0;
  const nodes: FlowNode[] = rawNodes.map((raw, i) => {
    const n = obj(raw);
    let id = str(n.id) || str(n.key) || str(n.name);
    if (!id || ids.has(id)) id = uid("n");
    ids.add(id);
    const typeRaw = norm(n.type || obj(n.data).type);
    const type: FlowNodeType = TYPES.includes(typeRaw as FlowNodeType) ? (typeRaw as FlowNodeType) : TYPE_ALIASES[typeRaw] ?? "message";
    // Data may be nested (exported) or flat on the step (generated).
    const data: Any = { ...n, ...obj(n.data) };
    for (const k of ["id", "type", "position", "data", "key", "x", "y"]) delete data[k];
    if (type !== "trigger" && type !== "list" && !data.text && typeof data.message === "string") data.text = data.message;
    if (data.options && !data.buttons && !data.rows) {
      if (type === "list") data.rows = data.options; else data.buttons = data.options;
    }
    delete data.options; delete data.message;
    if (data.buttons !== undefined) data.buttons = cleanOptions(data.buttons, "b");
    if (data.rows !== undefined) data.rows = cleanOptions(data.rows, "r");
    if (Array.isArray(data.cards)) {
      data.cards = (data.cards as unknown[]).map((c) => {
        const card = obj(c);
        return { ...card, buttons: cleanOptions(card.buttons, "b") };
      });
    }
    // A single "then" line written on the step itself.
    const stepNext = targetOf(data);
    for (const k of TARGET_KEYS) delete data[k];

    const p = obj(n.position);
    const x = Number(p.x ?? n.x), y = Number(p.y ?? n.y);
    const hasPos = Number.isFinite(x) && Number.isFinite(y);
    if (hasPos) positioned++;
    const node: FlowNode = { id, type, position: hasPos ? { x, y } : { x: i * 340, y: 0 }, data };

    for (const list of [data.buttons, data.rows] as (FlowOption[] | undefined)[]) {
      for (const o of list || []) {
        const to = (o as unknown as Any).__to;
        delete (o as unknown as Any).__to;
        if (typeof to === "string") inline.push({ source: id, handle: `${list === data.rows ? "row" : "btn"}:${o.id}`, target: to });
      }
    }
    for (const c of (data.cards as Any[] | undefined) || []) {
      for (const b of (c.buttons as FlowOption[]) || []) {
        const to = (b as unknown as Any).__to;
        delete (b as unknown as Any).__to;
        if (typeof to === "string") inline.push({ source: id, handle: str(b.id), target: to });
      }
    }
    if (stepNext) inline.push({ source: id, handle: "", target: stepNext });
    return node;
  });

  // ── A flow needs its Start step ──
  let addedStart = false;
  if (!nodes.some((n) => n.type === "trigger")) {
    addedStart = true;
    let id = "start";
    while (ids.has(id)) id = uid("start");
    ids.add(id);
    nodes.unshift({ id, type: "trigger", position: { x: -340, y: 0 }, data: { templateId: null, buttons: [] } });
  }
  // Lines may name a step by its title instead of its id.
  const byName = new Map<string, string>();
  for (const raw of rawNodes) {
    const n = obj(raw);
    const id = str(n.id) || str(n.key) || str(n.name);
    for (const alias of [n.name, n.title, obj(n.data).name, obj(n.data).title]) if (str(alias) && ids.has(id)) byName.set(norm(alias), id);
  }
  const resolveNode = (ref: string) => (ids.has(ref) ? ref : byName.get(norm(ref)) ?? "");

  // ── Lines ──
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const used = new Map<string, Set<string>>(); // step → outputs already wired
  const edges: FlowEdge[] = [];
  const edgeIds = new Set<string>();
  let fixed = 0, dropped = 0;

  const match = (node: FlowNode, handleRaw: string, label: string): string => {
    const outs = outputsOf(node.type, node.data);
    const handles = outs.map(([h]) => h);
    const taken = used.get(node.id) ?? new Set<string>();
    const free = (h: string) => (taken.has(h) ? "" : h);
    const h = handleRaw.trim();
    if (h && handles.includes(h)) return free(h);
    // The output's own id, with or without its prefix (btn:, row:, card:…).
    const bare = h.replace(/^(btn|button|row|option|opt|card|output|out|handle)[:_\-\s]*/i, "");
    for (const cand of [h, bare]) {
      if (!cand) continue;
      const hit = handles.find((x) => x === `btn:${cand}` || x === `row:${cand}` || x.endsWith(`:${cand}`));
      if (hit) return free(hit);
    }
    // Words for the "then" and "anything else" outputs.
    const w = norm(h || label);
    if (["next", "then", "default", "continue", "done", "after", "out", "output", "success", "valid"].includes(w) && handles.includes("next")) return free("next");
    if (["any", "else", "other", "fallback", "any other reply", "otherwise"].includes(w) && handles.includes("any")) return free("any");
    // A button or row by its title.
    for (const cand of [h, label]) {
      const t = norm(cand);
      if (!t) continue;
      const hit = outs.find(([, title]) => norm(title) === t || norm(title.split(" · ").pop()) === t);
      if (hit) return free(hit[0]);
    }
    // A position: "0"/"1"/"2"… or "button_1", "option2".
    const num = /(\d+)$/.exec(bare || h)?.[1];
    if (num !== undefined) {
      const real = handles.filter((x) => x !== "any");
      const idx = Number(num) - (zeroBased.has(node.id) ? 0 : 1);
      if (real[idx]) return free(real[idx]);
    }
    // Nothing named: the first output not yet wired (the trigger's "any" last).
    const order = [...handles.filter((x) => x !== "any"), ...handles.filter((x) => x === "any")];
    return order.find((x) => !taken.has(x)) ?? "";
  };

  const add = (source: string, handleRaw: string, label: string, target: string, id?: string) => {
    const s = resolveNode(source), t = resolveNode(target);
    const node = byId.get(s);
    if (!node || !byId.has(t)) { dropped++; return; }
    const handle = match(node, handleRaw, label);
    if (!handle) { dropped++; return; }
    (used.get(s) ?? used.set(s, new Set()).get(s)!).add(handle);
    let eid = id || "";
    if (!eid || edgeIds.has(eid)) eid = uid("e");
    edgeIds.add(eid);
    if (handle !== handleRaw) fixed++;
    edges.push({ id: eid, source: s, sourceHandle: handle, target: t });
  };

  // Exact lines first, so a guessed one never takes an output a real one names.
  const parsed = rawEdges.map((raw) => {
    const e = obj(raw);
    return {
      source: str(e.source) || str(e.from) || str(e.sourceId) || str(e.source_id) || str(e.fromNode) || str(e.start),
      target: str(e.target) || str(e.to) || str(e.targetId) || str(e.target_id) || str(e.toNode) || str(e.end),
      handle: str(e.sourceHandle) || str(e.source_handle) || str(e.handle) || str(e.output) || str(e.port) || str(e.button) || str(e.buttonId) || str(e.option) || str(e.condition) || str(e.on),
      label: str(e.label) || str(e.title) || str(e.text) || str(e.when),
      id: str(e.id),
    };
  });
  // Numbered outputs: counted from 0 when any line from that step says 0.
  const zeroBased = new Set(parsed.filter((p) => /(^|\D)0$/.test(p.handle)).map((p) => resolveNode(p.source)));
  const exact = (p: (typeof parsed)[number]) => {
    const node = byId.get(resolveNode(p.source));
    return !!node && outputsOf(node.type, node.data).some(([h]) => h === p.handle);
  };
  for (const p of parsed.filter(exact)) add(p.source, p.handle, p.label, p.target, p.id);
  for (const p of parsed.filter((p) => !exact(p))) add(p.source, p.handle, p.label, p.target, p.id);
  for (const l of inline) {
    const dup = edges.some((e) => e.source === resolveNode(l.source) && e.target === resolveNode(l.target) && (!l.handle || e.sourceHandle.endsWith(l.handle.replace(/^(btn|row):/, ""))));
    if (!dup) { if (l.handle) fixed++; add(l.source, l.handle, "", l.target); }
  }

  // A Start step we added leads to the first step nothing else leads to.
  if (addedStart) {
    const start = nodes[0];
    const hasIn = new Set(edges.map((e) => e.target));
    const root = nodes.find((n) => n !== start && !hasIn.has(n.id)) ?? nodes[1];
    if (root) add(start.id, "any", "", root.id);
  }

  // ── Positions: lay out a flow that has none (or all on one spot) ──
  const spots = new Set(nodes.map((n) => `${Math.round(n.position.x)},${Math.round(n.position.y)}`));
  const laidOut = nodes.length > 1 && (positioned < rawNodes.length || spots.size < nodes.length);
  if (laidOut) {
    const pos = tidyLayout(
      nodes.map((n) => ({ id: n.id, isStart: n.type === "trigger", width: 300, height: 150, y: n.position.y, outputs: outputsOf(n.type, n.data).map(([h]) => h) })),
      edges,
    );
    for (const n of nodes) if (pos[n.id]) n.position = pos[n.id];
  }

  return { graph: { nodes, edges }, fixedLines: fixed, droppedLines: dropped, laidOut, addedStart };
}
