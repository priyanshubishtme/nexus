import { useMemo, useState, type DragEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Pause, Pencil, Play, Plus, Repeat, Square, Target, Trash2 } from 'lucide-react';
import type { Entity } from '@shared/schemas.ts';
import { data, reorderTasks, useCollection } from '../lib/data.ts';
import { navigate, useApp } from '../lib/store.ts';
import { fmtClock, useFocus } from '../lib/focus.ts';
import { consistency, dailySeries, missionProgress, overdue, streak, weeklyProgress } from '../lib/stats.ts';
import { addDays, daysInMonth, fmtDate, today, ymd } from '../lib/dates.ts';
import { Button, Chip, Empty, Field, Input, Modal, ModuleHeader, Panel, Ring, Select, Tabs, TextArea, confirmAction, cx } from '../components/ui.tsx';
import { BarChart, HeatStrip } from '../components/charts.tsx';

type Task = Entity<'tasks'>;
type Horizon = Task['horizon'];
const HORIZONS: Horizon[] = ['today', 'week', 'month', 'someday'];
const PRIORITY: Record<number, { label: string; color: string }> = {
  1: { label: 'Critical', color: '#f43f5e' },
  2: { label: 'High', color: '#f59e0b' },
  3: { label: 'Normal', color: '#22d3ee' },
  4: { label: 'Low', color: '#94a3b8' },
};
const TABS = [
  { id: 'board', label: 'Board' },
  { id: 'missions', label: 'Missions' },
  { id: 'habits', label: 'Habits' },
  { id: 'focus', label: 'Focus' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'progress', label: 'Progress' },
] as const;
type TabId = (typeof TABS)[number]['id'];

type Draft = { id?: string; title: string; notes: string; kind: Task['kind']; parentId: string | null; priority: number; horizon: Horizon; dueDate: string | null; recurrence: Task['recurrence']; status: Task['status'] };
const blank = (p: Partial<Draft> = {}): Draft => ({ title: '', notes: '', kind: 'objective', parentId: null, priority: 3, horizon: 'today', dueDate: null, recurrence: 'none', status: 'todo', ...p });

export default function MissionControl() {
  const params = useApp((s) => s.route.params);
  const tab = (TABS.some((t) => t.id === params.tab) ? params.tab : 'board') as TabId;
  const { items: tasks } = useCollection('tasks');
  const [draft, setDraft] = useState<Draft | null>(params.new === 'mission' || params.new === 'objective' ? blank({ kind: params.new }) : null);
  const setTab = (t: TabId) => navigate('missions', { tab: t });
  const openNew = (p: Partial<Draft> = {}) => setDraft(blank(p));
  const close = () => {
    setDraft(null);
    if (params.new) navigate('missions', { tab });
  };

  return (
    <div>
      <ModuleHeader
        code="04"
        title="Mission Control"
        subtitle="Missions, objectives, habits and focus — one operational surface."
        actions={
          <>
            <Button size="sm" onClick={() => openNew({ kind: 'mission', horizon: 'month' })}>
              <Target size={14} /> Mission
            </Button>
            <Button size="sm" variant="primary" onClick={() => openNew()}>
              <Plus size={14} /> Objective
            </Button>
          </>
        }
      />
      <Tabs tabs={TABS} value={tab} onChange={setTab} id="mc" />
      {tab === 'board' && <Board tasks={tasks} onEdit={(t) => setDraft({ ...t })} onNew={openNew} />}
      {tab === 'missions' && <Missions tasks={tasks} onEdit={(t) => setDraft({ ...t })} onNew={openNew} />}
      {tab === 'habits' && <Habits />}
      {tab === 'focus' && <Focus tasks={tasks} />}
      {tab === 'calendar' && <Calendar tasks={tasks} onEdit={(t) => setDraft({ ...t })} onNew={openNew} />}
      {tab === 'progress' && <Progress tasks={tasks} />}
      {draft && <TaskModal draft={draft} tasks={tasks} onClose={close} />}
    </div>
  );
}

function TaskModal({ draft, tasks, onClose }: { draft: Draft; tasks: Task[]; onClose: () => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const missions = tasks.filter((t) => t.kind === 'mission' && t.id !== d.id);
  const save = async () => {
    if (!d.title.trim()) return;
    setBusy(true);
    try {
      const { id, ...body } = d;
      if (id) await data.update('tasks', id, body);
      else await data.create('tasks', { ...body, sortOrder: Date.now() / 1e6 });
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (d.id && (await confirmAction(`Delete "${d.title}"?`, { danger: true }))) {
      await data.remove('tasks', d.id);
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={d.id ? 'Edit task' : d.kind === 'mission' ? 'New mission' : 'New objective'}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Title" className="sm:col-span-2">
          <Input autoFocus required maxLength={200} value={d.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <TextArea value={d.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        <Field label="Kind">
          <Select options={['objective', 'mission']} value={d.kind} onChange={(e) => set('kind', e.target.value as Draft['kind'])} />
        </Field>
        <Field label="Parent mission">
          <Select options={[{ value: '', label: '— none —' }, ...missions.map((m) => ({ value: m.id, label: m.title }))]} value={d.parentId ?? ''} onChange={(e) => set('parentId', e.target.value || null)} />
        </Field>
        <Field label="Priority">
          <Select options={[1, 2, 3, 4].map((p) => ({ value: String(p), label: `${p} · ${PRIORITY[p].label}` }))} value={String(d.priority)} onChange={(e) => set('priority', Number(e.target.value))} />
        </Field>
        <Field label="Horizon">
          <Select options={HORIZONS} value={d.horizon} onChange={(e) => set('horizon', e.target.value as Horizon)} />
        </Field>
        <Field label="Due date">
          <Input type="date" value={d.dueDate ?? ''} onChange={(e) => set('dueDate', e.target.value || null)} />
        </Field>
        <Field label="Recurrence">
          <Select options={['none', 'daily', 'weekly', 'monthly']} value={d.recurrence} onChange={(e) => set('recurrence', e.target.value as Draft['recurrence'])} />
        </Field>
        <Field label="Status">
          <Select options={['todo', 'doing', 'done']} value={d.status} onChange={(e) => set('status', e.target.value as Draft['status'])} />
        </Field>
        <div className="sm:col-span-2 flex justify-between gap-2 pt-2">
          {d.id ? (
            <Button variant="danger" size="sm" onClick={del}>
              <Trash2 size={14} /> Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={busy || !d.title.trim()}>
              Save
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function toggleDone(t: Task) {
  return data.update('tasks', t.id, { status: t.status === 'done' ? 'todo' : 'done' });
}

function TaskCard({ t, tasks, onEdit, move }: { t: Task; tasks: Task[]; onEdit: (t: Task) => void; move?: (dir: 'up' | 'down' | 'left' | 'right') => void }) {
  const pr = PRIORITY[t.priority] ?? PRIORITY[3];
  const parent = t.parentId ? tasks.find((x) => x.id === t.parentId) : null;
  const late = overdue(t);
  return (
    <div className="glass rounded-xl p-3 border border-white/5 hover:border-accent/30 transition-colors group" style={{ borderLeft: `3px solid ${pr.color}` }}>
      <div className="flex items-start gap-2">
        <button
          aria-label={t.status === 'done' ? 'Mark not done' : 'Mark done'}
          onClick={() => void toggleDone(t)}
          className={cx('mt-0.5 size-4 shrink-0 rounded border grid place-items-center', t.status === 'done' ? 'bg-accent/40 border-accent' : 'border-white/30 hover:border-accent')}
        >
          {t.status === 'done' && <Check size={11} />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={cx('text-sm leading-snug break-words', t.status === 'done' ? 'line-through text-dim' : 'text-white')}>
            {t.kind === 'mission' && <Target size={12} className="inline mr-1 text-accent" />}
            {t.title}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px]">
            <span style={{ color: pr.color }}>{pr.label}</span>
            {t.dueDate && <span className={late ? 'text-danger' : 'text-mist'}>{late ? 'Overdue · ' : ''}{fmtDate(t.dueDate)}</span>}
            {t.recurrence !== 'none' && (
              <span className="text-mist inline-flex items-center gap-0.5" title={`Repeats ${t.recurrence}`}>
                <Repeat size={10} /> {t.recurrence}
              </span>
            )}
            {t.status === 'doing' && <span className="text-accent">In progress</span>}
            {parent && <span className="text-dim truncate">↳ {parent.title}</span>}
          </div>
        </div>
        <button aria-label="Edit" onClick={() => onEdit(t)} className="text-mist hover:text-white">
          <Pencil size={13} />
        </button>
      </div>
      {move && (
        <div className="flex gap-1 mt-2 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
          {(['left', 'up', 'down', 'right'] as const).map((d) => {
            const Icon = { left: ArrowLeft, up: ArrowUp, down: ArrowDown, right: ArrowRight }[d];
            return (
              <button key={d} aria-label={`Move ${d}`} onClick={() => move(d)} className="size-6 grid place-items-center rounded hover:bg-white/10 text-mist hover:text-white">
                <Icon size={12} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Board({ tasks, onEdit, onNew }: { tasks: Task[]; onEdit: (t: Task) => void; onNew: (p?: Partial<Draft>) => void }) {
  const [showDone, setShowDone] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Horizon | null>(null);
  const cols = useMemo(() => {
    const m = {} as Record<Horizon, Task[]>;
    for (const h of HORIZONS) m[h] = tasks.filter((t) => t.horizon === h && (showDone || t.status !== 'done')).sort((a, b) => a.sortOrder - b.sortOrder);
    return m;
  }, [tasks, showDone]);

  const place = (id: string, h: Horizon, index: number) => {
    const list = cols[h].filter((t) => t.id !== id);
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    list.splice(Math.max(0, Math.min(index, list.length)), 0, t);
    void reorderTasks(list.map((x, i) => ({ id: x.id, sortOrder: i * 10, horizon: h })));
  };
  const move = (t: Task, d: 'up' | 'down' | 'left' | 'right') => {
    const idx = cols[t.horizon].findIndex((x) => x.id === t.id);
    if (d === 'up' && idx > 0) place(t.id, t.horizon, idx - 1);
    if (d === 'down' && idx < cols[t.horizon].length - 1) place(t.id, t.horizon, idx + 1);
    const hi = HORIZONS.indexOf(t.horizon);
    const nh = d === 'left' ? HORIZONS[hi - 1] : d === 'right' ? HORIZONS[hi + 1] : undefined;
    if (nh) place(t.id, nh, cols[nh].length);
  };
  const onDrop = (e: DragEvent, h: Horizon, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    const id = e.dataTransfer.getData('text/plain') || dragId;
    setOver(null);
    setDragId(null);
    if (id) place(id, h, index);
  };

  return (
    <div>
      <label className="inline-flex items-center gap-2 text-xs text-mist mb-3 cursor-pointer">
        <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="accent-[var(--nx-accent)]" /> Show completed
      </label>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {HORIZONS.map((h) => (
          <section
            key={h}
            aria-label={`${h} column`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(h);
            }}
            onDragLeave={() => setOver((o) => (o === h ? null : o))}
            onDrop={(e) => onDrop(e, h, cols[h].length)}
            className={cx('glass pod rounded-2xl p-3 min-h-48 transition-colors', over === h && 'ring-1 ring-accent/60')}
          >
            <header className="flex items-center justify-between mb-3 px-1">
              <h3 className="text-[11px] uppercase tracking-[0.22em] text-mist">
                {h} <span className="text-dim">· {cols[h].length}</span>
              </h3>
              <button aria-label={`Add to ${h}`} onClick={() => onNew({ horizon: h })} className="text-mist hover:text-accent">
                <Plus size={14} />
              </button>
            </header>
            <div className="space-y-2">
              {cols[h].map((t, i) => (
                <div
                  key={t.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', t.id);
                    e.dataTransfer.effectAllowed = 'move';
                    setDragId(t.id);
                  }}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => onDrop(e, h, i)}
                  className={cx('cursor-grab active:cursor-grabbing', dragId === t.id && 'opacity-40')}
                >
                  <TaskCard t={t} tasks={tasks} onEdit={onEdit} move={(d) => move(t, d)} />
                </div>
              ))}
              {!cols[h].length && <p className="text-xs text-dim text-center py-6">Drop tasks here</p>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Missions({ tasks, onEdit, onNew }: { tasks: Task[]; onEdit: (t: Task) => void; onNew: (p?: Partial<Draft>) => void }) {
  const missions = tasks.filter((t) => t.kind === 'mission');
  const [quick, setQuick] = useState<Record<string, string>>({});
  if (!missions.length)
    return (
      <Panel>
        <Empty icon={<Target />} title="No missions yet">
          <Button size="sm" variant="primary" onClick={() => onNew({ kind: 'mission', horizon: 'month' })}>
            Define a mission
          </Button>
        </Empty>
      </Panel>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {missions.map((m) => {
        const p = missionProgress(m.id, tasks);
        const children = tasks.filter((t) => t.parentId === m.id);
        const add = async () => {
          const title = (quick[m.id] ?? '').trim();
          if (!title) return;
          await data.create('tasks', { title, kind: 'objective', parentId: m.id, horizon: 'week', sortOrder: Date.now() / 1e6 });
          setQuick((q) => ({ ...q, [m.id]: '' }));
        };
        return (
          <Panel key={m.id}>
            <div className="flex items-start gap-4">
              <Ring value={p.total ? p.done / p.total : 0} size={64} label={`${p.done} of ${p.total} objectives done`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className={cx('text-white font-medium truncate', m.status === 'done' && 'line-through text-dim')}>{m.title}</h3>
                  <button aria-label="Edit mission" onClick={() => onEdit(m)} className="text-mist hover:text-white">
                    <Pencil size={13} />
                  </button>
                </div>
                <p className="text-xs text-mist">
                  {p.done}/{p.total} objectives · {m.dueDate ? `due ${fmtDate(m.dueDate)}` : 'no deadline'}
                </p>
                {m.notes && <p className="text-sm text-silver mt-1 line-clamp-2">{m.notes}</p>}
              </div>
            </div>
            <div className="mt-4 space-y-2">
              {children.map((c) => (
                <TaskCard key={c.id} t={c} tasks={[]} onEdit={onEdit} />
              ))}
            </div>
            <form
              className="flex gap-2 mt-3"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <Input placeholder="Add objective…" value={quick[m.id] ?? ''} onChange={(e) => setQuick((q) => ({ ...q, [m.id]: e.target.value }))} />
              <Button size="sm" type="submit" aria-label="Add objective">
                <Plus size={14} />
              </Button>
            </form>
          </Panel>
        );
      })}
    </div>
  );
}

const HABIT_CATS = ['discipline', 'fitness', 'wellness', 'learning', 'reading', 'other'] as const;
type Habit = Entity<'habits'>;

function Habits() {
  const { items: habits } = useCollection('habits');
  const { items: logs } = useCollection('habitLogs');
  const [edit, setEdit] = useState<Partial<Habit> | null>(null);
  const t = today();
  const days = Array.from({ length: 28 }, (_, i) => addDays(t, i - 27));
  const toggle = async (h: Habit) => {
    const log = logs.find((l) => l.habitId === h.id && l.date === t);
    if (log) await data.remove('habitLogs', log.id);
    else await data.create('habitLogs', { habitId: h.id, date: t });
  };
  const save = async () => {
    if (!edit?.name?.trim()) return;
    const body = { name: edit.name, category: edit.category ?? 'discipline', targetPerWeek: edit.targetPerWeek ?? 7, color: edit.color ?? '#22d3ee' };
    if (edit.id) await data.update('habits', edit.id, body);
    else await data.create('habits', body);
    setEdit(null);
  };
  const active = habits.filter((h) => !h.archived);
  return (
    <Panel
      title="Habits"
      action={
        <Button size="sm" variant="primary" onClick={() => setEdit({ category: 'discipline', targetPerWeek: 7, color: '#22d3ee', name: '' })}>
          <Plus size={14} /> Habit
        </Button>
      }
    >
      {!active.length && <Empty title="No habits tracked yet" />}
      <div className="space-y-3">
        {active.map((h) => {
          const mine = logs.filter((l) => l.habitId === h.id);
          const set = new Set(mine.map((l) => l.date));
          const doneToday = set.has(t);
          return (
            <div key={h.id} className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-white/[0.02] border border-white/5">
              <button
                aria-label={doneToday ? `Unmark ${h.name} today` : `Mark ${h.name} done today`}
                onClick={() => void toggle(h)}
                className="size-9 rounded-full border-2 grid place-items-center shrink-0 transition-colors"
                style={{ borderColor: h.color, background: doneToday ? h.color + '55' : 'transparent' }}
              >
                {doneToday && <Check size={16} />}
              </button>
              <div className="min-w-32 flex-1">
                <p className="text-white text-sm">{h.name}</p>
                <p className="text-[11px] text-mist">
                  {h.category} · {h.targetPerWeek}×/week · streak {streak(set)}d · {Math.round(consistency(h, logs) * 100)}% consistent
                </p>
              </div>
              <HeatStrip days={days.map((d) => ({ date: d, done: set.has(d) }))} color={h.color} />
              <div className="flex gap-1">
                <button aria-label="Edit habit" onClick={() => setEdit(h)} className="text-mist hover:text-white p-1">
                  <Pencil size={13} />
                </button>
                <button
                  aria-label="Delete habit"
                  onClick={async () => {
                    if (await confirmAction(`Delete habit "${h.name}" and its history?`, { danger: true })) await data.remove('habits', h.id);
                  }}
                  className="text-mist hover:text-danger p-1"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Edit habit' : 'New habit'}>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Name" className="sm:col-span-2">
              <Input autoFocus required maxLength={80} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field label="Category">
              <Select options={HABIT_CATS} value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value as Habit['category'] })} />
            </Field>
            <Field label="Target per week">
              <Input type="number" min={1} max={7} value={edit.targetPerWeek ?? 7} onChange={(e) => setEdit({ ...edit, targetPerWeek: Math.min(7, Math.max(1, Number(e.target.value) || 1)) })} />
            </Field>
            <Field label="Color">
              <Input type="color" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })} />
            </Field>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button size="sm" onClick={() => setEdit(null)}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" type="submit">
                Save
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </Panel>
  );
}

function Focus({ tasks }: { tasks: Task[] }) {
  const f = useFocus();
  const { items: sessions } = useCollection('focusSessions');
  const [mins, setMins] = useState(25);
  const [label, setLabel] = useState('Deep work');
  const [taskId, setTaskId] = useState('');
  const open = tasks.filter((t) => t.status !== 'done');
  const series = dailySeries(
    sessions.map((s) => ({ date: ymd(new Date(s.startedAt)), value: s.minutes })),
    14,
  );
  const total = f.running ? f.minutes * 60_000 : mins * 60_000;
  const remaining = f.running ? f.remainingMs : total;
  return (
    <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <Panel title="Focus chamber">
        <div className="flex flex-col items-center gap-5">
          <Ring value={f.running ? 1 - remaining / total : 0} size={220} stroke={6} label="Focus timer">
            <div className="text-center">
              <div className="font-mono text-5xl text-white text-glow tabular-nums">{fmtClock(remaining)}</div>
              <div className="text-xs text-mist mt-1">{f.running ? (f.paused ? 'Paused' : f.label) : 'Ready'}</div>
            </div>
          </Ring>
          {!f.running ? (
            <>
              <div className="flex flex-wrap justify-center gap-2">
                {[15, 25, 50, 90].map((m) => (
                  <Chip key={m} active={mins === m} onClick={() => setMins(m)}>
                    {m} min
                  </Chip>
                ))}
                <Input aria-label="Custom minutes" type="number" min={1} max={600} value={mins} onChange={(e) => setMins(Math.min(600, Math.max(1, Number(e.target.value) || 1)))} className="w-20" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 w-full">
                <Field label="Label">
                  <Input maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} />
                </Field>
                <Field label="Link to task">
                  <Select options={[{ value: '', label: '— none —' }, ...open.map((t) => ({ value: t.id, label: t.title }))]} value={taskId} onChange={(e) => setTaskId(e.target.value)} />
                </Field>
              </div>
              <Button variant="primary" onClick={() => f.start(mins, label.trim() || 'Focus', taskId || null)}>
                <Play size={14} /> Engage
              </Button>
            </>
          ) : (
            <div className="flex gap-2">
              {f.paused ? (
                <Button variant="primary" onClick={f.resume}>
                  <Play size={14} /> Resume
                </Button>
              ) : (
                <Button onClick={f.pause}>
                  <Pause size={14} /> Pause
                </Button>
              )}
              <Button variant="danger" onClick={() => void f.stop(true)}>
                <Square size={14} /> Stop &amp; log
              </Button>
            </div>
          )}
        </div>
      </Panel>
      <div className="space-y-4">
        <Panel title="Focus minutes · 14 days">
          <BarChart label="Focus minutes per day, last 14 days" data={series.map((s) => ({ label: fmtDate(s.date, { day: 'numeric' }), value: s.value, sub: s.date }))} format={(n) => `${n}m`} />
        </Panel>
        <Panel title="Recent sessions">
          {!sessions.length && <p className="text-sm text-dim">No sessions logged yet.</p>}
          <ul className="space-y-1.5 max-h-72 overflow-auto">
            {sessions.slice(0, 15).map((s) => (
              <li key={s.id} className="flex items-center justify-between text-sm gap-2">
                <span className="text-silver truncate">
                  {s.label || 'Focus'}
                  {s.taskId && <span className="text-dim"> · {tasks.find((t) => t.id === s.taskId)?.title ?? ''}</span>}
                </span>
                <span className="text-mist shrink-0 text-xs">
                  {s.minutes}m · {fmtDate(ymd(new Date(s.startedAt)))}
                </span>
                <button aria-label="Delete session" onClick={() => void data.remove('focusSessions', s.id)} className="text-dim hover:text-danger">
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function Calendar({ tasks, onEdit, onNew }: { tasks: Task[]; onEdit: (t: Task) => void; onNew: (p?: Partial<Draft>) => void }) {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const first = new Date(ym.y, ym.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const n = daysInMonth(ym.y, ym.m);
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => ymd(new Date(ym.y, ym.m, i + 1)))];
  while (cells.length % 7) cells.push(null);
  const t = today();
  const shift = (d: number) => setYm(({ y, m }) => ({ y: m + d < 0 ? y - 1 : m + d > 11 ? y + 1 : y, m: (m + d + 12) % 12 }));
  return (
    <Panel
      title={first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
      action={
        <div className="flex gap-1">
          <Button size="sm" aria-label="Previous month" onClick={() => shift(-1)}>
            <ArrowLeft size={14} />
          </Button>
          <Button size="sm" onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() })}>
            Today
          </Button>
          <Button size="sm" aria-label="Next month" onClick={() => shift(1)}>
            <ArrowRight size={14} />
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-7 gap-1 text-[10px] uppercase tracking-widest text-dim mb-1">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="px-1">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) =>
          d ? (
            <div
              key={d}
              role="button"
              tabIndex={0}
              aria-label={`Add task due ${d}`}
              onClick={() => onNew({ dueDate: d, horizon: d === t ? 'today' : 'week' })}
              onKeyDown={(e) => e.key === 'Enter' && onNew({ dueDate: d })}
              className={cx('min-h-20 rounded-lg p-1 border text-left cursor-pointer hover:border-accent/40 transition-colors overflow-hidden', d === t ? 'border-accent/60 bg-accent/5' : 'border-white/5 bg-white/[0.015]')}
            >
              <div className={cx('text-xs mb-1', d === t ? 'text-accent' : 'text-mist')}>{Number(d.slice(8))}</div>
              {tasks
                .filter((x) => x.dueDate === d)
                .slice(0, 4)
                .map((x) => (
                  <button
                    key={x.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(x);
                    }}
                    className={cx('block w-full truncate text-left text-[10px] rounded px-1 mb-0.5', x.status === 'done' ? 'text-dim line-through' : overdue(x) ? 'text-danger bg-danger/10' : 'text-silver bg-white/5')}
                    style={{ borderLeft: `2px solid ${PRIORITY[x.priority]?.color}` }}
                  >
                    {x.title}
                  </button>
                ))}
            </div>
          ) : (
            <div key={`e${i}`} />
          ),
        )}
      </div>
    </Panel>
  );
}

function Progress({ tasks }: { tasks: Task[] }) {
  const { items: sessions } = useCollection('focusSessions');
  const t = today();
  const wk = weeklyProgress(tasks, sessions, t);
  const month = t.slice(0, 7);
  const doneMonth = tasks.filter((x) => x.completedAt?.slice(0, 7) === month).length;
  const focusMonth = sessions.filter((s) => s.startedAt.slice(0, 7) === month).reduce((a, s) => a + s.minutes, 0);
  const late = tasks.filter((x) => overdue(x)).length;
  const series = dailySeries(
    tasks.filter((x) => x.completedAt).map((x) => ({ date: ymd(new Date(x.completedAt!)), value: 1 })),
    14,
  );
  const stats = [
    { label: 'Completed this week', value: String(wk.completed) },
    { label: 'Due this week done', value: wk.dueThisWeek ? `${wk.dueDone}/${wk.dueThisWeek} (${Math.round((wk.dueDone / wk.dueThisWeek) * 100)}%)` : '—' },
    { label: 'Focus this week', value: `${wk.focusMinutes} min` },
    { label: 'Overdue', value: String(late), danger: late > 0 },
    { label: 'Completed this month', value: String(doneMonth) },
    { label: 'Focus this month', value: `${Math.round((focusMonth / 60) * 10) / 10} h` },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        {stats.map((s) => (
          <Panel key={s.label} className="!p-4">
            <div className="text-[10px] uppercase tracking-[0.18em] text-mist">{s.label}</div>
            <div className={cx('text-xl font-display mt-1', s.danger ? 'text-danger' : 'text-white')}>{s.value}</div>
          </Panel>
        ))}
      </div>
      <Panel title="Tasks completed · last 14 days">
        <BarChart label="Tasks completed per day, last 14 days" data={series.map((s) => ({ label: fmtDate(s.date, { day: 'numeric' }), value: s.value, sub: s.date }))} />
      </Panel>
    </div>
  );
}
