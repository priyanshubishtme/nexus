import { useMemo, useState } from 'react';
import { BookOpen, Plus, Trash2, Trophy, Sparkles } from 'lucide-react';
import type { Entity } from '@shared/schemas.ts';
import { data, useCollection } from '../lib/data.ts';
import { useApp } from '../lib/store.ts';
import { consistency } from '../lib/stats.ts';
import { addDays, fmtDate, startOfWeek, today, ymd } from '../lib/dates.ts';
import { Bar, Button, Empty, Field, Input, Modal, ModuleHeader, Panel, Select, TextArea, confirmAction, cx } from '../components/ui.tsx';
import { BarChart } from '../components/charts.tsx';

type Skill = Entity<'skills'>;
const LEVELS = ['Unaware', 'Novice', 'Practitioner', 'Competent', 'Proficient', 'Expert'] as const;
const COL_W = 200;
const ROW_H = 92;

export default function Evolution() {
  const { items: skills } = useCollection('skills');
  const [open, setOpen] = useState<Skill | 'new' | null>(null);
  return (
    <div>
      <ModuleHeader
        code="09"
        title="Evolution System"
        subtitle="Growth backed by evidence — skills, reading, discipline and achievements."
        actions={
          <Button size="sm" variant="primary" onClick={() => setOpen('new')}>
            <Plus size={14} /> Skill
          </Button>
        }
      />
      <div className="space-y-4">
        <Panel title="Skill tree" action={<span className="text-[11px] text-dim hidden sm:inline">{LEVELS.map((l, i) => `${i} ${l}`).join(' · ')}</span>}>
          {skills.length ? <SkillTree skills={skills} onOpen={setOpen} /> : <Empty icon={<Sparkles />} title="No skills mapped">Add a skill and record evidence to level it up.</Empty>}
        </Panel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Books />
          <Improvements />
          <Wellness />
          <Achievements />
        </div>
      </div>
      {open && <SkillModal skill={open === 'new' ? null : open} skills={skills} onClose={() => setOpen(null)} />}
    </div>
  );
}

function SkillTree({ skills, onOpen }: { skills: Skill[]; onOpen: (s: Skill) => void }) {
  const { nodes, branches, height } = useMemo(() => {
    const byId = new Map(skills.map((s) => [s.id, s]));
    const branches = [...new Set(skills.map((s) => s.branch))].sort();
    const nodes = new Map<string, { x: number; y: number; s: Skill }>();
    let maxRows = 1;
    branches.forEach((b, col) => {
      const inBranch = skills.filter((s) => s.branch === b);
      const roots = inBranch.filter((s) => !s.parentId || byId.get(s.parentId)?.branch !== b);
      const order: { s: Skill; depth: number }[] = [];
      const seen = new Set<string>();
      const walk = (s: Skill, depth: number) => {
        if (seen.has(s.id)) return;
        seen.add(s.id);
        order.push({ s, depth });
        inBranch.filter((c) => c.parentId === s.id).forEach((c) => walk(c, depth + 1));
      };
      roots.forEach((r) => walk(r, 0));
      inBranch.forEach((s) => walk(s, 0));
      order.forEach(({ s, depth }, i) => nodes.set(s.id, { x: col * COL_W + COL_W / 2 + Math.min(depth, 3) * 14 - 14, y: 60 + i * ROW_H, s }));
      maxRows = Math.max(maxRows, order.length);
    });
    return { nodes, branches, height: 40 + maxRows * ROW_H };
  }, [skills]);
  const width = Math.max(1, branches.length) * COL_W;
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="max-w-none" role="img" aria-label="Skill tree">
        <defs>
          <filter id="ev-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {branches.map((b, i) => (
          <g key={b}>
            {i > 0 && <line x1={i * COL_W} y1={10} x2={i * COL_W} y2={height - 10} stroke="rgb(255 255 255 / 0.05)" />}
            <text x={i * COL_W + COL_W / 2} y={22} textAnchor="middle" className="fill-[var(--nx-accent)] text-[11px] font-mono uppercase tracking-[0.2em]">
              {b}
            </text>
          </g>
        ))}
        {[...nodes.values()].map(({ s, x, y }) => {
          const p = s.parentId ? nodes.get(s.parentId) : undefined;
          if (!p) return null;
          return <path key={s.id + 'e'} d={`M${p.x},${p.y + 24} C${p.x},${(p.y + y) / 2} ${x},${(p.y + y) / 2} ${x},${y - 24}`} fill="none" stroke="var(--nx-accent)" strokeOpacity={s.level > 0 ? 0.6 : 0.2} strokeWidth={1.5} filter="url(#ev-glow)" />;
        })}
        {[...nodes.values()].map(({ s, x, y }) => (
          <g key={s.id} transform={`translate(${x},${y})`} role="button" tabIndex={0} aria-label={`${s.name}: level ${s.level} ${LEVELS[s.level]}`} className="cursor-pointer" onClick={() => onOpen(s)} onKeyDown={(e) => e.key === 'Enter' && onOpen(s)}>
            <SegRing level={s.level} />
            <text y={5} textAnchor="middle" className="fill-white text-[14px] font-mono" style={{ pointerEvents: 'none' }}>
              {s.level}
            </text>
            <text y={38} textAnchor="middle" className="fill-silver text-[11px]" style={{ pointerEvents: 'none' }}>
              {s.name.length > 24 ? s.name.slice(0, 23) + '…' : s.name}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function SegRing({ level, r = 22 }: { level: number; r?: number }) {
  const seg = (2 * Math.PI) / 5;
  const gap = 0.12;
  return (
    <g>
      <circle r={r - 6} fill={level ? 'rgb(34 211 238 / 0.08)' : 'rgb(255 255 255 / 0.03)'} stroke="rgb(255 255 255 / 0.1)" />
      {Array.from({ length: 5 }, (_, i) => {
        const a0 = -Math.PI / 2 + i * seg + gap / 2;
        const a1 = a0 + seg - gap;
        const d = `M${r * Math.cos(a0)},${r * Math.sin(a0)} A${r},${r} 0 0 1 ${r * Math.cos(a1)},${r * Math.sin(a1)}`;
        const on = i < level;
        return <path key={i} d={d} fill="none" stroke={on ? 'var(--nx-accent)' : 'rgb(255 255 255 / 0.12)'} strokeWidth={4} strokeLinecap="round" filter={on ? 'url(#ev-glow)' : undefined} />;
      })}
    </g>
  );
}

function SkillModal({ skill, skills, onClose }: { skill: Skill | null; skills: Skill[]; onClose: () => void }) {
  const [d, setD] = useState({ name: skill?.name ?? '', branch: skill?.branch ?? '', parentId: skill?.parentId ?? null, description: skill?.description ?? '' });
  const [ev, setEv] = useState({ date: today(), note: '', level: skill?.level ?? 0 });
  const branches = [...new Set(skills.map((s) => s.branch))];
  const save = async () => {
    if (!d.name.trim() || !d.branch.trim()) return;
    if (skill) await data.update('skills', skill.id, d);
    else await data.create('skills', d);
    onClose();
  };
  const record = async () => {
    if (!skill || !ev.note.trim()) return;
    await data.update('skills', skill.id, { evidence: [...skill.evidence, { ...ev, note: ev.note.trim() }], level: ev.level });
    useApp.getState().toast(`${skill.name}: ${LEVELS[ev.level]}`, 'ok');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={skill ? skill.name : 'New skill'} wide>
      <div className="grid gap-5 md:grid-cols-2">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="Name">
            <Input autoFocus required maxLength={80} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          </Field>
          <Field label="Branch" hint="e.g. Engineering, Body, Mind">
            <Input required maxLength={40} list="ev-branches" value={d.branch} onChange={(e) => setD({ ...d, branch: e.target.value })} />
            <datalist id="ev-branches">
              {branches.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </Field>
          <Field label="Parent skill">
            <Select options={[{ value: '', label: '— root —' }, ...skills.filter((s) => s.id !== skill?.id).map((s) => ({ value: s.id, label: `${s.branch} / ${s.name}` }))]} value={d.parentId ?? ''} onChange={(e) => setD({ ...d, parentId: e.target.value || null })} />
          </Field>
          <Field label="Description">
            <TextArea rows={3} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
          </Field>
          <div className="flex justify-between gap-2">
            {skill ? (
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  if (await confirmAction(`Delete skill "${skill.name}"?`, { danger: true })) {
                    await data.remove('skills', skill.id);
                    onClose();
                  }
                }}
              >
                <Trash2 size={14} /> Delete
              </Button>
            ) : (
              <span />
            )}
            <Button size="sm" variant="primary" type="submit">
              Save
            </Button>
          </div>
        </form>
        {skill ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <svg width={56} height={56} viewBox="-28 -28 56 56" aria-hidden>
                <SegRing level={skill.level} />
              </svg>
              <div>
                <p className="text-white">
                  Level {skill.level} · {LEVELS[skill.level]}
                </p>
                <p className="text-xs text-mist">{skill.evidence.length} evidence records</p>
              </div>
            </div>
            <form
              className="space-y-2 p-3 rounded-xl border border-accent/20 bg-accent/5"
              onSubmit={(e) => {
                e.preventDefault();
                void record();
              }}
            >
              <p className="text-[11px] uppercase tracking-[0.18em] text-accent">Record evidence</p>
              <div className="grid grid-cols-2 gap-2">
                <Input type="date" aria-label="Evidence date" value={ev.date} onChange={(e) => setEv({ ...ev, date: e.target.value })} />
                <Select aria-label="New level" options={LEVELS.map((l, i) => ({ value: String(i), label: `${i} · ${l}` }))} value={String(ev.level)} onChange={(e) => setEv({ ...ev, level: Number(e.target.value) })} />
              </div>
              <TextArea rows={2} required maxLength={300} placeholder="What did you build, pass or demonstrate?" value={ev.note} onChange={(e) => setEv({ ...ev, note: e.target.value })} />
              <Button size="sm" variant="primary" type="submit" disabled={!ev.note.trim()}>
                Record
              </Button>
            </form>
            <ul className="space-y-1.5 max-h-56 overflow-auto">
              {[...skill.evidence].reverse().map((e, i) => (
                <li key={i} className="text-sm border-l-2 border-accent/40 pl-2">
                  <span className="text-xs text-mist">
                    {fmtDate(e.date, { month: 'short', day: 'numeric', year: 'numeric' })} · L{e.level} {LEVELS[e.level]}
                  </span>
                  <p className="text-silver">{e.note}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-mist">New skills start at level 0 (Unaware). Level up by recording evidence after saving.</p>
        )}
      </div>
    </Modal>
  );
}

type Book = Entity<'books'>;
function Books() {
  const { items: books } = useCollection('books');
  const goal = useApp((s) => s.settings.readingGoal);
  const updateSettings = useApp((s) => s.updateSettings);
  const [title, setTitle] = useState('');
  const year = today().slice(0, 4);
  const doneYear = books.filter((b) => b.status === 'done' && (b.finishedOn ?? b.updatedAt).slice(0, 4) === year).length;
  const up = (b: Book, patch: Partial<Book>) => {
    const next = { ...patch };
    if (patch.status === 'done' && !b.finishedOn) next.finishedOn = today();
    if (patch.status === 'done' && b.pages) next.pagesRead = b.pages;
    void data.update('books', b.id, next);
  };
  return (
    <Panel title="Reading" action={<BookOpen size={14} className="text-mist" />}>
      <div className="flex items-center gap-3 mb-4">
        <div className="flex-1">
          <div className="flex justify-between text-xs text-mist mb-1">
            <span>
              {doneYear} of {goal} books in {year}
            </span>
            <label className="inline-flex items-center gap-1">
              Goal
              <input type="number" min={0} max={1000} defaultValue={goal} onBlur={(e) => Number(e.target.value) !== goal && void updateSettings({ readingGoal: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })} className="nx-input !py-0.5 !px-1 w-14 text-xs" />
            </label>
          </div>
          <Bar value={goal ? doneYear / goal : 0} />
        </div>
      </div>
      <ul className="space-y-2.5">
        {books.map((b) => (
          <li key={b.id} className="text-sm">
            <div className="flex items-center gap-2">
              <span className={cx('flex-1 truncate', b.status === 'done' ? 'text-mist' : 'text-white')}>
                {b.title}
                {b.author && <span className="text-dim"> · {b.author}</span>}
              </span>
              <select aria-label="Book status" value={b.status} onChange={(e) => up(b, { status: e.target.value as Book['status'] })} className="nx-input !py-0.5 !px-1 text-xs w-24">
                {['want', 'reading', 'done'].map((s) => (
                  <option key={s} value={s} className="bg-obsidian">
                    {s}
                  </option>
                ))}
              </select>
              <button aria-label="Delete book" onClick={async () => (await confirmAction(`Remove "${b.title}"?`)) && data.remove('books', b.id)} className="text-dim hover:text-danger">
                <Trash2 size={12} />
              </button>
            </div>
            <div className="flex items-center gap-2 mt-1">
              <div className="flex-1">
                <Bar value={b.pages ? b.pagesRead / b.pages : b.status === 'done' ? 1 : 0} />
              </div>
              <input type="number" aria-label="Pages read" min={0} max={100000} defaultValue={b.pagesRead} key={'r' + b.pagesRead} onBlur={(e) => Number(e.target.value) !== b.pagesRead && up(b, { pagesRead: Math.max(0, Number(e.target.value) || 0) })} className="nx-input !py-0.5 !px-1 w-16 text-xs" />
              <span className="text-dim text-xs">/</span>
              <input type="number" aria-label="Total pages" min={0} max={100000} defaultValue={b.pages} key={'p' + b.pages} onBlur={(e) => Number(e.target.value) !== b.pages && up(b, { pages: Math.max(0, Number(e.target.value) || 0) })} className="nx-input !py-0.5 !px-1 w-16 text-xs" />
            </div>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 mt-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const [t, author = ''] = title.split(' by ');
          if (!t.trim()) return;
          await data.create('books', { title: t.trim(), author: author.trim(), status: 'want' });
          setTitle('');
        }}
      >
        <Input placeholder='Add book ("Title by Author")' value={title} onChange={(e) => setTitle(e.target.value)} />
        <Button size="sm" type="submit" aria-label="Add book">
          <Plus size={14} />
        </Button>
      </form>
    </Panel>
  );
}

function Improvements() {
  const { items } = useCollection('improvements');
  const [area, setArea] = useState('');
  const STATUS_C = { focus: '#f43f5e', progress: '#f59e0b', resolved: '#34d399' } as const;
  return (
    <Panel title="Improvement areas">
      {!items.length && <p className="text-sm text-dim mb-2">Name the weaknesses you are actively working on.</p>}
      <ul className="space-y-3">
        {items.map((it) => (
          <li key={it.id} className="p-3 rounded-xl bg-white/[0.02] border border-white/5" style={{ borderLeft: `3px solid ${STATUS_C[it.status]}` }}>
            <div className="flex items-center gap-2">
              <input aria-label="Area" defaultValue={it.area} key={it.area} maxLength={120} onBlur={(e) => e.target.value.trim() && e.target.value !== it.area && void data.update('improvements', it.id, { area: e.target.value.trim() })} className="flex-1 bg-transparent text-white text-sm outline-none" />
              <select aria-label="Status" value={it.status} onChange={(e) => void data.update('improvements', it.id, { status: e.target.value as typeof it.status })} className="nx-input !py-0.5 !px-1 text-xs w-24">
                {['focus', 'progress', 'resolved'].map((s) => (
                  <option key={s} value={s} className="bg-obsidian">
                    {s}
                  </option>
                ))}
              </select>
              <button aria-label="Delete area" onClick={async () => (await confirmAction(`Delete "${it.area}"?`)) && data.remove('improvements', it.id)} className="text-dim hover:text-danger">
                <Trash2 size={12} />
              </button>
            </div>
            <textarea aria-label="Plan" rows={2} placeholder="Plan…" defaultValue={it.plan} key={it.plan} onBlur={(e) => e.target.value !== it.plan && void data.update('improvements', it.id, { plan: e.target.value })} className="nx-input mt-2 text-xs w-full resize-y" />
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 mt-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!area.trim()) return;
          await data.create('improvements', { area: area.trim() });
          setArea('');
        }}
      >
        <Input placeholder="New improvement area…" value={area} onChange={(e) => setArea(e.target.value)} />
        <Button size="sm" type="submit" aria-label="Add area">
          <Plus size={14} />
        </Button>
      </form>
    </Panel>
  );
}

function Wellness() {
  const { items: habits } = useCollection('habits');
  const { items: logs } = useCollection('habitLogs');
  const { items: sessions } = useCollection('focusSessions');
  const cats = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const h of habits.filter((x) => !x.archived)) m.set(h.category, [...(m.get(h.category) ?? []), consistency(h, logs, 28)]);
    return [...m.entries()].map(([c, v]) => ({ c, n: v.length, avg: v.reduce((a, b) => a + b, 0) / v.length }));
  }, [habits, logs]);
  const weeks = useMemo(() => {
    const cur = startOfWeek(today());
    return Array.from({ length: 8 }, (_, i) => {
      const s = addDays(cur, -7 * (7 - i));
      const e = addDays(s, 6);
      const value = sessions.filter((f) => {
        const d = ymd(new Date(f.startedAt));
        return d >= s && d <= e;
      }).reduce((a, f) => a + f.minutes, 0);
      return { label: fmtDate(s), value, sub: `Week of ${s}` };
    });
  }, [sessions]);
  return (
    <Panel title="Wellness & discipline">
      {!cats.length ? (
        <p className="text-sm text-dim">Track habits in Mission Control to see category consistency.</p>
      ) : (
        <ul className="space-y-2 mb-5">
          {cats.map(({ c, n, avg }) => (
            <li key={c}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-silver capitalize">
                  {c} <span className="text-dim">· {n} habit{n > 1 ? 's' : ''}</span>
                </span>
                <span className="text-mist">{Math.round(avg * 100)}% · 28d</span>
              </div>
              <Bar value={avg} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] uppercase tracking-[0.18em] text-mist mb-2 mt-3">Focus minutes per week</p>
      <BarChart label="Focus minutes per week, last 8 weeks" data={weeks} format={(n) => `${n}m`} />
    </Panel>
  );
}

function Achievements() {
  const { items } = useCollection('memories');
  const list = items.filter((m) => m.kind === 'achievement').sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Panel title="Achievements" action={<Trophy size={14} className="text-mist" />}>
      {!list.length ? (
        <p className="text-sm text-dim">Log memories of kind “achievement” in Memory Universe to see them here.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((m) => (
            <li key={m.id} className="flex gap-3 items-start">
              <Trophy size={14} className="text-accent mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm text-white">{m.title}</p>
                <p className="text-xs text-mist">
                  {fmtDate(m.date, { month: 'short', day: 'numeric', year: 'numeric' })} · {'★'.repeat(m.significance)}
                </p>
                {m.description && <p className="text-xs text-silver line-clamp-2">{m.description}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
