import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ExternalLink, LayoutList, Network, Plus, Trash2 } from 'lucide-react';
import type { Entity } from '@shared/schemas.ts';
import { data, useCollection } from '../lib/data.ts';
import { navigate, useApp } from '../lib/store.ts';
import { layout } from '../lib/graph.ts';
import { fmtDate, today, diffDays } from '../lib/dates.ts';
import { Bar, Button, Chip, Empty, Field, Input, ListEditor, ModuleHeader, Panel, Select, TagInput, TextArea, confirmAction, cx } from '../components/ui.tsx';

type Project = Entity<'projects'>;
const STATUS_COLOR: Record<Project['status'], string> = { idea: '#a78bfa', active: '#22d3ee', paused: '#f59e0b', shipped: '#34d399', archived: '#64748b' };
const W = 800;
const H = 480;

export default function ProjectLab() {
  const { items: projects } = useCollection('projects');
  const selectedId = useApp((s) => s.route.params.id);
  const [view, setView] = useState<'network' | 'list'>('network');
  const selected = projects.find((p) => p.id === selectedId) ?? null;
  const select = (id: string | null) => navigate('projects', id ? { id } : {});
  const create = async () => {
    const p = await data.create('projects', { name: 'New project', status: 'idea', startDate: today() });
    select(p.id);
  };
  return (
    <div>
      <ModuleHeader
        code="05"
        title="Project Laboratory"
        subtitle="Every build, experiment and venture — mapped as a living network."
        actions={
          <>
            <Button size="sm" onClick={() => setView(view === 'network' ? 'list' : 'network')}>
              {view === 'network' ? <LayoutList size={14} /> : <Network size={14} />} {view === 'network' ? 'List view' : 'Network view'}
            </Button>
            <Button size="sm" variant="primary" onClick={create}>
              <Plus size={14} /> Project
            </Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4 min-w-0">
          <Panel title={view === 'network' ? 'Project network' : 'Projects'} className="!p-3 sm:!p-5">
            {!projects.length ? (
              <Empty icon={<Network />} title="No projects yet">
                Create your first project to start the lab.
              </Empty>
            ) : view === 'network' ? (
              <NetworkView projects={projects} selectedId={selectedId} onSelect={select} />
            ) : (
              <ul className="divide-y divide-white/5">
                {projects.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => select(p.id)} className={cx('w-full flex items-center gap-3 py-2.5 px-2 text-left rounded-lg hover:bg-white/5', p.id === selectedId && 'bg-accent/10')}>
                      <span className="size-3 rounded-full shrink-0" style={{ background: p.color, boxShadow: `0 0 8px ${p.color}` }} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-white text-sm truncate">{p.name}</span>
                        <span className="block text-[11px] text-mist truncate">{p.summary || 'No summary'}</span>
                      </span>
                      <span className="text-[11px] uppercase tracking-wider" style={{ color: STATUS_COLOR[p.status] }}>
                        {p.status}
                      </span>
                      <span className="w-24 hidden sm:block">
                        <Bar value={p.progress / 100} color={p.color} />
                      </span>
                      <span className="text-xs text-mist w-9 text-right">{p.progress}%</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Timeline projects={projects} onSelect={select} />
        </div>
        <div className="min-w-0">{selected ? <Detail key={selected.id} p={selected} projects={projects} onClose={() => select(null)} /> : <Panel><Empty title="Select a project">Click a node or row to open its dossier.</Empty></Panel>}</div>
      </div>
    </div>
  );
}

function NetworkView({ projects, selectedId, onSelect }: { projects: Project[]; selectedId?: string; onSelect: (id: string) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const ids = projects.map((p) => p.id);
  const edges = useMemo(() => {
    const set = new Set(ids);
    const out: [string, string][] = [];
    const seen = new Set<string>();
    for (const p of projects)
      for (const l of p.links)
        if (set.has(l) && l !== p.id) {
          const k = [p.id, l].sort().join('|');
          if (!seen.has(k)) {
            seen.add(k);
            out.push([p.id, l]);
          }
        }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects]);
  const base = useMemo(() => {
    const g = layout(ids, edges, { dims: 2 });
    const pts = [...g.values()];
    const xs = pts.map((n) => n.x);
    const ys = pts.map((n) => n.y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const m = new Map<string, { x: number; y: number }>();
    for (const n of pts) m.set(n.id, { x: 70 + (maxX - minX ? ((n.x - minX) / (maxX - minX)) * (W - 140) : (W - 140) / 2), y: 60 + (maxY - minY ? ((n.y - minY) / (maxY - minY)) * (H - 120) : (H - 120) / 2) });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(','), edges]);
  const [local, setLocal] = useState<Record<string, { x: number; y: number }>>({});
  const drag = useRef<{ id: string; moved: boolean } | null>(null);
  const pos = (id: string) => local[id] ?? base.get(id) ?? { x: W / 2, y: H / 2 };
  const toSvg = (e: RPointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const r = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.max(20, Math.min(W - 20, r.x)), y: Math.max(20, Math.min(H - 20, r.y)) };
  };
  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto touch-none select-none"
      role="img"
      aria-label="Project network graph"
      onPointerMove={(e) => {
        if (!drag.current) return;
        drag.current.moved = true;
        const p = toSvg(e);
        setLocal((l) => ({ ...l, [drag.current!.id]: p }));
      }}
      onPointerUp={() => {
        if (drag.current && !drag.current.moved) onSelect(drag.current.id);
        drag.current = null;
      }}
      onPointerLeave={() => (drag.current = null)}
    >
      <defs>
        <filter id="pl-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {edges.map(([a, b]) => {
        const pa = pos(a);
        const pb = pos(b);
        return <line key={a + b} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="var(--nx-accent)" strokeOpacity={0.45} strokeWidth={1.5} filter="url(#pl-glow)" />;
      })}
      {projects.map((p) => {
        const { x, y } = pos(p.id);
        const r = 14 + (p.progress / 100) * 18;
        const sel = p.id === selectedId;
        const c = 2 * Math.PI * (r + 6);
        return (
          <g
            key={p.id}
            transform={`translate(${x},${y})`}
            className="cursor-pointer"
            tabIndex={0}
            role="button"
            aria-label={`${p.name}, ${p.status}, ${p.progress}%`}
            onKeyDown={(e) => e.key === 'Enter' && onSelect(p.id)}
            onPointerDown={(e) => {
              (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture?.(e.pointerId);
              drag.current = { id: p.id, moved: false };
            }}
          >
            <circle r={r + 6} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth={2} />
            <circle r={r + 6} fill="none" stroke={STATUS_COLOR[p.status]} strokeWidth={2} strokeDasharray={`${c * (p.progress / 100)} ${c}`} transform="rotate(-90)" />
            <circle r={r} fill={p.color} fillOpacity={sel ? 0.55 : 0.28} stroke={p.color} strokeWidth={sel ? 2.5 : 1.2} filter="url(#pl-glow)" />
            <text y={r + 22} textAnchor="middle" className="fill-silver text-[12px]" style={{ pointerEvents: 'none' }}>
              {p.name.length > 22 ? p.name.slice(0, 21) + '…' : p.name}
            </text>
            <text y={4} textAnchor="middle" className="fill-white text-[10px] font-mono" style={{ pointerEvents: 'none' }}>
              {p.progress}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Timeline({ projects, onSelect }: { projects: Project[]; onSelect: (id: string) => void }) {
  const dated = projects.filter((p) => p.startDate || p.targetDate);
  if (!dated.length) return null;
  const starts = dated.map((p) => p.startDate ?? p.targetDate!);
  const ends = dated.map((p) => p.targetDate ?? p.startDate!);
  const min = starts.reduce((a, b) => (a < b ? a : b));
  const max = ends.reduce((a, b) => (a > b ? a : b), today());
  const span = Math.max(1, diffDays(max, min));
  const pct = (d: string) => (diffDays(d, min) / span) * 100;
  const t = today();
  return (
    <Panel title={`Timeline · ${fmtDate(min, { month: 'short', year: 'numeric' })} → ${fmtDate(max, { month: 'short', year: 'numeric' })}`}>
      <div className="relative space-y-1.5">
        {t >= min && t <= max && <div className="absolute top-0 bottom-0 w-px bg-accent/60" style={{ left: `${pct(t)}%` }} aria-hidden />}
        {dated.map((p) => {
          const s = p.startDate ?? p.targetDate!;
          const e = p.targetDate ?? p.startDate!;
          return (
            <button key={p.id} onClick={() => onSelect(p.id)} className="relative block w-full h-6 text-left" title={`${p.name}: ${fmtDate(s)} – ${fmtDate(e)}`}>
              <span className="absolute top-0 h-6 rounded-md flex items-center px-2 text-[11px] text-white truncate min-w-6" style={{ left: `${pct(s)}%`, width: `${Math.max(2, pct(e) - pct(s))}%`, background: p.color + '40', border: `1px solid ${p.color}` }}>
                {p.name}
              </span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

/** Text input that persists on blur. */
function Commit({ value, onSave, area, ...rest }: { value: string; onSave: (v: string) => void; area?: boolean; placeholder?: string; type?: string; maxLength?: number; rows?: number }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const done = () => v !== value && onSave(v);
  return area ? <TextArea value={v} onChange={(e) => setV(e.target.value)} onBlur={done} {...rest} /> : <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && done()} {...rest} />;
}

function Detail({ p, projects, onClose }: { p: Project; projects: Project[]; onClose: () => void }) {
  const { items: milestones } = useCollection('milestones');
  const { items: tasks } = useCollection('tasks');
  const [progress, setProgress] = useState(p.progress);
  const [ms, setMs] = useState({ title: '', dueDate: '' });
  const [taskTitle, setTaskTitle] = useState('');
  useEffect(() => setProgress(p.progress), [p.progress]);
  const up = (patch: Parameters<typeof data.update<'projects'>>[2]) => void data.update('projects', p.id, patch);
  const mine = milestones.filter((m) => m.projectId === p.id);
  const linked = tasks.filter((t) => t.projectId === p.id);
  const safe = (u: string) => /^https?:\/\//i.test(u);
  return (
    <Panel
      title="Project dossier"
      action={
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="danger"
            aria-label="Delete project"
            onClick={async () => {
              if (await confirmAction(`Delete project "${p.name}"?`, { danger: true, detail: 'Milestones are removed too.' })) {
                await data.remove('projects', p.id);
                onClose();
              }
            }}
          >
            <Trash2 size={14} />
          </Button>
          <Button size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <Commit value={p.name} maxLength={120} onSave={(name) => name.trim() && up({ name })} />
        </Field>
        <Field label="Summary" className="sm:col-span-2">
          <Commit area rows={2} value={p.summary} onSave={(summary) => up({ summary })} />
        </Field>
        <Field label="Status">
          <Select options={['idea', 'active', 'paused', 'shipped', 'archived']} value={p.status} onChange={(e) => up({ status: e.target.value as Project['status'] })} />
        </Field>
        <Field label={`Progress · ${progress}%`}>
          <input type="range" min={0} max={100} value={progress} onChange={(e) => setProgress(Number(e.target.value))} onPointerUp={() => progress !== p.progress && up({ progress })} onKeyUp={() => progress !== p.progress && up({ progress })} className="w-full accent-[var(--nx-accent)]" />
        </Field>
        <Field label="Repository URL">
          <Commit value={p.repoUrl} placeholder="https://" onSave={(repoUrl) => up({ repoUrl })} />
        </Field>
        <Field label="Docs URL">
          <Commit value={p.docsUrl} placeholder="https://" onSave={(docsUrl) => up({ docsUrl })} />
        </Field>
        {(safe(p.repoUrl) || safe(p.docsUrl)) && (
          <div className="sm:col-span-2 flex gap-3 text-sm">
            {safe(p.repoUrl) && (
              <a href={p.repoUrl} target="_blank" rel="noopener noreferrer" className="text-accent inline-flex items-center gap-1 hover:underline">
                Repository <ExternalLink size={12} />
              </a>
            )}
            {safe(p.docsUrl) && (
              <a href={p.docsUrl} target="_blank" rel="noopener noreferrer" className="text-accent inline-flex items-center gap-1 hover:underline">
                Docs <ExternalLink size={12} />
              </a>
            )}
          </div>
        )}
        <Field label="Start date">
          <Input type="date" value={p.startDate ?? ''} onChange={(e) => up({ startDate: e.target.value || null })} />
        </Field>
        <Field label="Target date">
          <Input type="date" value={p.targetDate ?? ''} onChange={(e) => up({ targetDate: e.target.value || null })} />
        </Field>
        <Field label="Color">
          <Input type="color" value={p.color} onChange={(e) => up({ color: e.target.value })} />
        </Field>
        <Field label="Tags">
          <TagInput value={p.tags} onChange={(tags) => up({ tags })} />
        </Field>
        <div className="sm:col-span-2">
          <span className="text-[11px] uppercase tracking-[0.18em] text-mist">Linked projects</span>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {projects.filter((o) => o.id !== p.id).map((o) => (
              <Chip key={o.id} active={p.links.includes(o.id)} color={o.color} onClick={() => up({ links: p.links.includes(o.id) ? p.links.filter((l) => l !== o.id) : [...p.links, o.id] })}>
                {o.name}
              </Chip>
            ))}
            {projects.length < 2 && <span className="text-xs text-dim">Create more projects to link them.</span>}
          </div>
        </div>
        <Field label="Dev notes" className="sm:col-span-2">
          <Commit area rows={5} value={p.notes} onSave={(notes) => up({ notes })} />
        </Field>
        <div className="sm:col-span-2">
          <span className="text-[11px] uppercase tracking-[0.18em] text-mist">Resources</span>
          <div className="mt-1.5">
            <ListEditor value={p.resources} placeholder="https://resource…" onChange={(resources) => {
              if (resources.every(safe)) up({ resources });
              else useApp.getState().toast('Resources must be http(s) links', 'error');
            }} />
          </div>
          {p.resources.filter(safe).length > 0 && (
            <div className="flex flex-wrap gap-2 mt-1.5 text-xs">
              {p.resources.filter(safe).map((r) => (
                <a key={r} href={r} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline truncate max-w-full">
                  {r.replace(/^https?:\/\//, '')}
                </a>
              ))}
            </div>
          )}
        </div>
        <div className="sm:col-span-2">
          <span className="text-[11px] uppercase tracking-[0.18em] text-mist">Ideas</span>
          <div className="mt-1.5">
            <ListEditor value={p.ideas} placeholder="Feature idea…" onChange={(ideas) => up({ ideas })} />
          </div>
        </div>
      </div>

      <h4 className="text-[11px] uppercase tracking-[0.22em] text-mist mt-6 mb-2">Milestones · {mine.filter((m) => m.done).length}/{mine.length}</h4>
      <ul className="space-y-1.5">
        {mine.map((m) => (
          <li key={m.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={m.done} onChange={(e) => void data.update('milestones', m.id, { done: e.target.checked })} aria-label={`Milestone ${m.title} done`} className="accent-[var(--nx-accent)]" />
            <span className={cx('flex-1 truncate', m.done ? 'line-through text-dim' : 'text-silver')}>{m.title}</span>
            <input type="date" aria-label="Milestone due date" value={m.dueDate ?? ''} onChange={(e) => void data.update('milestones', m.id, { dueDate: e.target.value || null })} className={cx('bg-transparent text-xs', m.dueDate && !m.done && m.dueDate < today() ? 'text-danger' : 'text-mist')} />
            <button aria-label="Delete milestone" onClick={() => void data.remove('milestones', m.id)} className="text-dim hover:text-danger">
              <Trash2 size={12} />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 mt-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ms.title.trim()) return;
          await data.create('milestones', { projectId: p.id, title: ms.title.trim(), dueDate: ms.dueDate || null });
          setMs({ title: '', dueDate: '' });
        }}
      >
        <Input placeholder="New milestone…" value={ms.title} onChange={(e) => setMs({ ...ms, title: e.target.value })} />
        <Input type="date" aria-label="Due" value={ms.dueDate} onChange={(e) => setMs({ ...ms, dueDate: e.target.value })} className="w-40" />
        <Button size="sm" type="submit" aria-label="Add milestone">
          <Plus size={14} />
        </Button>
      </form>

      <h4 className="text-[11px] uppercase tracking-[0.22em] text-mist mt-6 mb-2">Linked tasks · {linked.length}</h4>
      <ul className="space-y-1.5">
        {linked.map((t) => (
          <li key={t.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={t.status === 'done'} onChange={(e) => void data.update('tasks', t.id, { status: e.target.checked ? 'done' : 'todo' })} aria-label={`Task ${t.title} done`} className="accent-[var(--nx-accent)]" />
            <span className={cx('flex-1 truncate', t.status === 'done' ? 'line-through text-dim' : 'text-silver')}>{t.title}</span>
            <span className="text-[11px] text-mist">{t.horizon}</span>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 mt-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!taskTitle.trim()) return;
          await data.create('tasks', { title: taskTitle.trim(), projectId: p.id, horizon: 'week', sortOrder: Date.now() / 1e6 });
          setTaskTitle('');
        }}
      >
        <Input placeholder="New task for this project…" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
        <Button size="sm" type="submit" aria-label="Add task">
          <Plus size={14} />
        </Button>
      </form>
    </Panel>
  );
}
