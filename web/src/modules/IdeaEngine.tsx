import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { Lightbulb, Briefcase, Cpu, FolderKanban, FlaskConical, HelpCircle, Link2, Network, Plus, Rocket, Trash2, X, LocateFixed } from 'lucide-react';
import type { Entity } from '@shared/schemas.ts';
import { data, useCollection } from '../lib/data.ts';
import { useApp } from '../lib/store.ts';
import { Button, Field, Input, ModuleHeader, Panel, Select, TextArea, confirmAction, cx } from '../components/ui.tsx';

type Idea = Entity<'ideas'>;
const KINDS = ['idea', 'business', 'invention', 'project', 'experiment', 'question'] as const;
const ICON = { idea: Lightbulb, business: Briefcase, invention: Cpu, project: FolderKanban, experiment: FlaskConical, question: HelpCircle };
const SWATCHES = ['#22d3ee', '#3987e5', '#9085e9', '#d55181', '#d95926', '#c98500', '#199e70', '#e66767'];
const R = 48;

export default function IdeaEngine() {
  const { items } = useCollection('ideas');
  const toast = useApp((s) => s.toast);
  const [extraBoards, setExtraBoards] = useState<string[]>([]);
  const boards = useMemo(() => [...new Set(['Main', ...items.map((i) => i.board), ...extraBoards])], [items, extraBoards]);
  const [board, setBoard] = useState('Main');
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [sel, setSel] = useState<string | null>(null);
  const [connect, setConnect] = useState<string | null | false>(false); // false = off, null = waiting for A
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [capture, setCapture] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const pan = useRef<{ sx: number; sy: number; vx: number; vy: number } | null>(null);
  const nodeDrag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  const nodes = items.filter((i) => i.board === board);
  const pos = (i: Idea) => (drag?.id === i.id ? drag : i);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const selected = items.find((i) => i.id === sel) ?? null;

  const toWorld = (cx: number, cy: number) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      setView((v) => {
        const k = Math.min(3, Math.max(0.2, v.k * Math.exp(-e.deltaY * 0.0015)));
        return { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const create = async (title: string, x: number, y: number) => {
    const it = await data.create('ideas', { title, board, x: Math.round(x), y: Math.round(y), color: SWATCHES[Math.floor(Math.random() * SWATCHES.length)] });
    setSel(it.id);
  };

  const center = () => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: (r.width / 2 - view.x) / view.k, y: (r.height / 2 - view.y) / view.k };
  };

  const toggleLink = async (a: Idea, b: Idea) => {
    if (a.id === b.id) return;
    if (a.links.includes(b.id)) await data.update('ideas', a.id, { links: a.links.filter((l) => l !== b.id) });
    else if (b.links.includes(a.id)) await data.update('ideas', b.id, { links: b.links.filter((l) => l !== a.id) });
    else await data.update('ideas', a.id, { links: [...a.links, b.id] });
  };

  const onBgDown = (e: RPE<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && !(e.target as Element).closest('[data-bg]')) return;
    pan.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPE<HTMLDivElement>) => {
    if (nodeDrag.current) {
      const d = nodeDrag.current;
      const dx = (e.clientX - d.sx) / view.k, dy = (e.clientY - d.sy) / view.k;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      if (d.moved) setDrag({ id: d.id, x: d.ox + dx, y: d.oy + dy });
    } else if (pan.current) {
      const p = pan.current;
      setView((v) => ({ ...v, x: p.vx + e.clientX - p.sx, y: p.vy + e.clientY - p.sy }));
    }
  };
  const onUp = async () => {
    pan.current = null;
    const d = nodeDrag.current;
    nodeDrag.current = null;
    if (d?.moved && drag) {
      const { x, y } = drag;
      await data.update('ideas', d.id, { x: Math.round(x), y: Math.round(y) });
      setDrag(null);
    } else if (d) {
      const n = byId.get(d.id)!;
      if (connect !== false) {
        if (connect === null) setConnect(n.id);
        else {
          const a = byId.get(connect);
          if (a) await toggleLink(a, n);
          setConnect(null);
        }
      } else setSel(n.id);
    }
  };

  const arrange = async () => {
    if (!selected) return;
    const adj = new Map<string, Set<string>>();
    for (const n of nodes) for (const l of n.links) if (byId.has(l)) {
      (adj.get(n.id) ?? adj.set(n.id, new Set()).get(n.id)!).add(l);
      (adj.get(l) ?? adj.set(l, new Set()).get(l)!).add(n.id);
    }
    const depth = new Map([[selected.id, 0]]);
    const queue = [selected.id];
    const rings: string[][] = [[selected.id]];
    while (queue.length) {
      const c = queue.shift()!;
      for (const nb of adj.get(c) ?? []) if (!depth.has(nb)) {
        const dd = depth.get(c)! + 1;
        depth.set(nb, dd);
        (rings[dd] ??= []).push(nb);
        queue.push(nb);
      }
    }
    const rest = nodes.filter((n) => !depth.has(n.id)).map((n) => n.id);
    if (rest.length) rings.push(rest);
    const ups: Promise<unknown>[] = [];
    rings.forEach((ring, d) => {
      if (d === 0) return;
      ring.forEach((id, i) => {
        const a = (i / ring.length) * Math.PI * 2 + d * 0.4;
        const rad = d * 170;
        ups.push(data.update('ideas', id, { x: Math.round(selected.x + Math.cos(a) * rad), y: Math.round(selected.y + Math.sin(a) * rad) }));
      });
    });
    await Promise.all(ups);
    toast('Mind map arranged', 'ok');
  };

  const promote = async (i: Idea) => {
    await data.create('projects', { name: i.title, summary: i.body, status: 'idea' });
    toast(`"${i.title}" promoted to project`, 'ok');
  };

  return (
    <div>
      <ModuleHeader
        code="10"
        title="Idea Engine"
        subtitle="Drag to pan · wheel to zoom · double-click to spawn an idea"
        actions={
          <>
            <Button variant={connect !== false ? 'primary' : 'ghost'} onClick={() => setConnect(connect === false ? null : false)}>
              <Link2 size={14} /> {connect === false ? 'Connect' : connect ? 'Pick target…' : 'Pick source…'}
            </Button>
            <Button disabled={!selected} onClick={arrange}><Network size={14} /> Auto-arrange</Button>
            <Button onClick={() => setView({ x: 0, y: 0, k: 1 })} aria-label="Reset view"><LocateFixed size={14} /></Button>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-1 mb-3">
        {boards.map((b) => (
          <button key={b} onClick={() => { setBoard(b); setSel(null); }} className={cx('px-3 py-1 rounded-full text-xs', b === board ? 'bg-accent/20 text-white border border-accent/50' : 'text-mist hover:text-white glass')}>{b}</button>
        ))}
        <button
          className="px-3 py-1 rounded-full text-xs text-mist hover:text-white glass inline-flex items-center gap-1"
          onClick={() => {
            const n = prompt('New board name')?.trim().slice(0, 60);
            if (n) { setExtraBoards((x) => [...x, n]); setBoard(n); setSel(null); }
          }}
        >
          <Plus size={12} /> New board
        </button>
      </div>
      <form
        className="mb-3"
        onSubmit={(e) => {
          e.preventDefault();
          const t = capture.trim();
          if (!t) return;
          const c = center();
          void create(t.slice(0, 200), c.x + (Math.random() - 0.5) * 60, c.y + (Math.random() - 0.5) * 60);
          setCapture('');
        }}
      >
        <Input placeholder="Quick capture: type an idea and press Enter…" value={capture} onChange={(e) => setCapture(e.target.value)} aria-label="Quick capture idea" />
      </form>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div
          ref={wrap}
          className={cx('relative h-[560px] rounded-2xl glass overflow-hidden touch-none select-none', pan.current ? 'cursor-grabbing' : 'cursor-grab')}
          onPointerDown={onBgDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onDoubleClick={(e) => {
            if ((e.target as Element).closest('[data-node]')) return;
            const w = toWorld(e.clientX, e.clientY);
            void create('New idea', w.x, w.y);
          }}
          style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)', backgroundSize: `${24 * view.k}px ${24 * view.k}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        >
          <div data-bg className="absolute inset-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
            <svg className="absolute overflow-visible pointer-events-none" style={{ left: 0, top: 0, width: 1, height: 1 }}>
              {nodes.flatMap((a) =>
                a.links.filter((l) => byId.has(l)).map((l) => {
                  const p = pos(a), q = pos(byId.get(l)!);
                  const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
                  const dx = q.x - p.x, dy = q.y - p.y;
                  const cxp = mx - dy * 0.2, cyp = my + dx * 0.2;
                  const on = sel === a.id || sel === l;
                  return <path key={a.id + l} d={`M${p.x},${p.y} Q${cxp},${cyp} ${q.x},${q.y}`} fill="none" stroke={on ? a.color : 'rgba(255,255,255,0.25)'} strokeWidth={on ? 2.5 : 1.5} strokeDasharray={on ? undefined : '4 4'} />;
                }),
              )}
            </svg>
            {nodes.map((n, idx) => {
              const p = pos(n);
              const Icon = ICON[n.kind];
              const r1 = 40 + ((idx * 17) % 20), r2 = 60 - ((idx * 13) % 20);
              return (
                <div
                  key={n.id}
                  data-node
                  className={cx('absolute flex flex-col items-center justify-center text-center p-2 cursor-pointer transition-shadow', (sel === n.id || connect === n.id) && 'ring-2 ring-white/70')}
                  style={{
                    left: p.x - R, top: p.y - R, width: R * 2, height: R * 2,
                    borderRadius: `${r1}% ${100 - r1}% ${r2}% ${100 - r2}% / ${r2}% ${r1}% ${100 - r1}% ${100 - r2}%`,
                    background: `radial-gradient(circle at 35% 30%, ${n.color}cc, ${n.color}33 70%)`,
                    boxShadow: `0 0 28px -4px ${n.color}`,
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    nodeDrag.current = { id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false };
                    wrap.current?.setPointerCapture(e.pointerId);
                  }}
                  title={n.title}
                >
                  <Icon size={14} className="text-white/90 mb-0.5" />
                  <span className="text-[11px] leading-tight text-white line-clamp-3">{n.title}</span>
                </div>
              );
            })}
          </div>
          {nodes.length === 0 && <div className="absolute inset-0 grid place-items-center text-mist text-sm pointer-events-none">Double-click anywhere or use quick capture to spawn an idea.</div>}
        </div>
        {selected ? <Editor key={selected.id} idea={selected} boards={boards} onClose={() => setSel(null)} onPromote={() => promote(selected)} /> : (
          <Panel><p className="text-sm text-mist">Select an idea to edit it. Use Connect to link two ideas (click the same pair again to unlink).</p></Panel>
        )}
      </div>
    </div>
  );
}

function Editor({ idea, boards, onClose, onPromote }: { idea: Idea; boards: string[]; onClose: () => void; onPromote: () => void }) {
  const [title, setTitle] = useState(idea.title);
  const [body, setBody] = useState(idea.body);
  const save = (p: Partial<Idea>) => data.update('ideas', idea.id, p);
  return (
    <Panel title="Idea" action={<button aria-label="Close" onClick={onClose} className="text-mist hover:text-white"><X size={14} /></button>}>
      <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== idea.title && save({ title: title.trim() })} /></Field>
      <Field label="Body" className="mt-3"><TextArea rows={6} value={body} onChange={(e) => setBody(e.target.value)} onBlur={() => body !== idea.body && save({ body })} /></Field>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Field label="Kind"><Select options={KINDS} value={idea.kind} onChange={(e) => save({ kind: e.target.value as Idea['kind'] })} /></Field>
        <Field label="Board"><Select options={boards} value={idea.board} onChange={(e) => save({ board: e.target.value })} /></Field>
      </div>
      <div className="flex flex-wrap gap-2 mt-3" role="radiogroup" aria-label="Color">
        {SWATCHES.map((c) => (
          <button key={c} role="radio" aria-checked={idea.color === c} aria-label={c} onClick={() => save({ color: c })} className={cx('w-6 h-6 rounded-full', idea.color === c && 'ring-2 ring-white')} style={{ background: c }} />
        ))}
      </div>
      <div className="text-xs text-dim mt-3">{idea.links.length} outgoing link(s)</div>
      <div className="flex flex-wrap justify-between gap-2 mt-4">
        <Button variant="primary" onClick={onPromote}><Rocket size={14} /> Promote to project</Button>
        <Button variant="danger" onClick={async () => { if (await confirmAction(`Delete "${idea.title}"?`, { danger: true })) { await data.remove('ideas', idea.id); onClose(); } }}><Trash2 size={14} /></Button>
      </div>
    </Panel>
  );
}
