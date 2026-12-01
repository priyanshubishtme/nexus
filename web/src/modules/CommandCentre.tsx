/** Module 00 — Central Command Centre: the living home of NEXUS. */
import { motion } from 'framer-motion';
import { Check, Clock, Plus, Trash2, Flame } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useApp, navigate, MODULES } from '../lib/store.ts';
import { useCollection, data } from '../lib/data.ts';
import { today, greeting, relativeDay, fmtDate, addDays, startOfWeek, ymd, daysInMonth } from '../lib/dates.ts';
import { streak, weeklyProgress, overdue, dailySeries } from '../lib/stats.ts';
import { Core3D } from '../components/Core3D.tsx';
import { Panel, Ring, Bar, CountUp, Empty, Input, IconButton, cx } from '../components/ui.tsx';
import { BarChart } from '../components/charts.tsx';
import { MODULE_ICONS } from '../components/Shell.tsx';
import { useFocus, fmtClock } from '../lib/focus.ts';
import type { WidgetId } from '@shared/schemas.ts';

function ClockWidget() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const y = now.getFullYear();
  const m = now.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7;
  const { items: journal } = useCollection('journal');
  const withEntry = new Set(journal.map((j) => j.entryDate));
  return (
    <Panel title="Chronometer">
      <div className="font-display text-4xl text-white tabular-nums text-glow">{now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}<span className="text-lg text-mist">:{String(now.getSeconds()).padStart(2, '0')}</span></div>
      <div className="text-sm text-mist mb-3">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="text-dim">{d}</span>)}
        {Array.from({ length: first }).map((_, i) => <span key={'e' + i} />)}
        {Array.from({ length: daysInMonth(y, m) }).map((_, i) => {
          const d = ymd(new Date(y, m, i + 1));
          return (
            <button key={d} onClick={() => navigate('mind', { date: d })} aria-label={`Journal ${d}`} className={cx('rounded-md py-1 relative hover:bg-white/5', d === today() ? 'bg-accent/20 text-white' : 'text-mist')}>
              {i + 1}
              {withEntry.has(d) && <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 size-1 rounded-full bg-accent" />}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

function ObjectivesWidget() {
  const { items } = useCollection('tasks');
  const [draft, setDraft] = useState('');
  const d = today();
  const list = items.filter((t) => t.kind === 'objective' && (t.horizon === 'today' || t.dueDate === d || overdue(t, d)) && (t.status !== 'done' || t.completedAt?.slice(0, 10) === d));
  const done = list.filter((t) => t.status === 'done').length;
  return (
    <Panel title="Today's objectives" action={<Ring value={list.length ? done / list.length : 0} size={40} stroke={3}>{done}/{list.length}</Ring>}>
      <ul className="space-y-1.5 mb-3">
        {list.map((t) => (
          <li key={t.id} className="flex items-center gap-2 group">
            <button aria-label={t.status === 'done' ? 'Mark not done' : 'Mark done'} onClick={() => void data.update('tasks', t.id, { status: t.status === 'done' ? 'todo' : 'done' })} className={cx('size-5 rounded-md border grid place-items-center shrink-0', t.status === 'done' ? 'bg-accent/30 border-accent' : 'border-white/20 hover:border-accent')}>
              {t.status === 'done' && <Check size={12} />}
            </button>
            <span className={cx('flex-1 text-sm', t.status === 'done' ? 'line-through text-dim' : 'text-silver')}>{t.title}</span>
            {overdue(t, d) && <span className="text-[10px] text-danger">OVERDUE</span>}
          </li>
        ))}
        {!list.length && <li className="text-sm text-dim">Clear horizon. Add an objective below.</li>}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void data.create('tasks', { title: draft.trim(), horizon: 'today' }); setDraft(''); }} className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="New objective for today" aria-label="New objective" className="!py-1.5" />
        <IconButton label="Add objective" type="submit"><Plus size={14} /></IconButton>
      </form>
    </Panel>
  );
}

function DeadlinesWidget() {
  const { items } = useCollection('tasks');
  const { items: ms } = useCollection('milestones');
  const d = today();
  const list = [
    ...items.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate <= addDays(d, 21)).map((t) => ({ id: t.id, title: t.title, date: t.dueDate!, kind: t.kind, go: () => navigate('missions') })),
    ...ms.filter((m) => !m.done && m.dueDate && m.dueDate <= addDays(d, 21)).map((m) => ({ id: m.id, title: m.title, date: m.dueDate!, kind: 'milestone', go: () => navigate('projects', { id: m.projectId }) })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  return (
    <Panel title="Upcoming deadlines" alt>
      {list.length ? (
        <ul className="space-y-2">
          {list.map((x) => (
            <li key={x.id}>
              <button onClick={x.go} className="w-full flex items-center gap-3 text-left hover:bg-white/5 rounded-lg px-1 py-0.5">
                <span className={cx('font-mono text-[11px] w-20 shrink-0', x.date < d ? 'text-danger' : x.date === d ? 'text-warn' : 'text-accent')}>{relativeDay(x.date)}</span>
                <span className="text-sm text-silver flex-1 truncate">{x.title}</span>
                <span className="text-[10px] uppercase text-dim">{x.kind}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-dim">Nothing due in the next three weeks.</p>}
    </Panel>
  );
}

function StatsWidget() {
  const { items: tasks } = useCollection('tasks');
  const { items: focus } = useCollection('focusSessions');
  const { items: journal } = useCollection('journal');
  const w = weeklyProgress(tasks, focus);
  const series = dailySeries(tasks.filter((t) => t.completedAt).map((t) => ({ date: ymd(new Date(t.completedAt!)), value: 1 })), 14);
  const jStreak = streak(journal.map((j) => j.entryDate));
  const stat = (label: string, value: ReactNode) => (
    <div><div className="text-2xl text-white font-display">{value}</div><div className="text-[10px] uppercase tracking-widest text-dim">{label}</div></div>
  );
  return (
    <Panel title="Productivity · this week" className="md:col-span-2">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
        {stat('Objectives done', <CountUp value={w.completed} />)}
        {stat('Due items done', <>{w.dueDone}<span className="text-mist text-base">/{w.dueThisWeek}</span></>)}
        {stat('Focus hours', <CountUp value={w.focusMinutes / 60} decimals={1} />)}
        {stat('Journal streak', <><CountUp value={jStreak} /><span className="text-mist text-base"> d</span></>)}
      </div>
      <BarChart data={series.map((s) => ({ label: s.date.slice(8), sub: fmtDate(s.date), value: s.value }))} height={90} label="Objectives completed per day, last 14 days" format={(n) => `${n} done`} />
    </Panel>
  );
}

function JournalWidget() {
  const { items } = useCollection('journal');
  const recent = items.filter((j) => !j.private).slice(0, 4);
  const moods = ['', '◔', '◑', '◕', '●', '✦'];
  return (
    <Panel title="Recent journal" action={<button className="text-xs text-accent" onClick={() => navigate('mind', { date: today() })}>Write today →</button>}>
      {recent.length ? (
        <ul className="space-y-3">
          {recent.map((j) => (
            <li key={j.id}>
              <button className="text-left w-full group" onClick={() => navigate('mind', { date: j.entryDate, entry: j.id })}>
                <div className="flex items-center gap-2 text-[11px] text-dim"><span>{relativeDay(j.entryDate)}</span><span className="uppercase">{j.kind}</span>{j.mood && <span className="text-accent">{moods[j.mood]}</span>}</div>
                <div className="text-sm text-white group-hover:text-accent">{j.title || '(untitled)'}</div>
                <div className="text-xs text-mist line-clamp-1">{j.text}</div>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title="No entries yet" />}
    </Panel>
  );
}

function HabitsWidget() {
  const { items: habits } = useCollection('habits');
  const { items: logs } = useCollection('habitLogs');
  const d = today();
  return (
    <Panel title="Habits" alt action={<button className="text-xs text-accent" onClick={() => navigate('missions', { tab: 'habits' })}>All →</button>}>
      <ul className="space-y-2.5">
        {habits.filter((h) => !h.archived).map((h) => {
          const mine = logs.filter((l) => l.habitId === h.id);
          const todayLog = mine.find((l) => l.date === d);
          const week = mine.filter((l) => l.date >= startOfWeek(d)).length;
          return (
            <li key={h.id} className="flex items-center gap-3">
              <button aria-label={todayLog ? `Unlog ${h.name}` : `Log ${h.name}`} onClick={() => void (todayLog ? data.remove('habitLogs', todayLog.id) : data.create('habitLogs', { habitId: h.id, date: d }))} className="size-6 rounded-full border grid place-items-center shrink-0" style={{ borderColor: h.color, background: todayLog ? h.color + '55' : undefined }}>
                {todayLog && <Check size={12} />}
              </button>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between text-sm"><span className="text-silver truncate">{h.name}</span><span className="text-xs text-mist inline-flex items-center gap-1"><Flame size={11} />{streak(mine.map((l) => l.date))}</span></div>
                <Bar value={week / h.targetPerWeek} color={h.color} className="mt-1" />
              </div>
            </li>
          );
        })}
        {!habits.length && <li className="text-sm text-dim">No habits tracked yet.</li>}
      </ul>
    </Panel>
  );
}

function ProjectsWidget() {
  const { items } = useCollection('projects');
  const active = items.filter((p) => p.status === 'active');
  return (
    <Panel title="Active projects" action={<button className="text-xs text-accent" onClick={() => navigate('projects')}>Lab →</button>}>
      <ul className="space-y-3">
        {active.map((p) => (
          <li key={p.id}>
            <button onClick={() => navigate('projects', { id: p.id })} className="w-full text-left">
              <div className="flex justify-between text-sm"><span className="text-white">{p.name}</span><span className="text-mist text-xs">{p.progress}%</span></div>
              <Bar value={p.progress / 100} color={p.color} className="mt-1" />
            </button>
          </li>
        ))}
        {!active.length && <li className="text-sm text-dim">No active projects.</li>}
      </ul>
    </Panel>
  );
}

function RemindersWidget() {
  const { items } = useCollection('reminders');
  const [draft, setDraft] = useState('');
  const [when, setWhen] = useState('');
  const open = items.filter((r) => !r.done);
  return (
    <Panel title="Reminders" alt>
      <ul className="space-y-1.5 mb-3">
        {open.map((r) => {
          const due = r.dueAt && Date.parse(r.dueAt) < Date.now();
          return (
            <li key={r.id} className="flex items-center gap-2 group">
              <button aria-label="Complete reminder" onClick={() => void data.update('reminders', r.id, { done: true })} className="size-4 rounded-full border border-white/25 hover:border-accent shrink-0" />
              <span className="flex-1 text-sm text-silver">{r.text}</span>
              {r.dueAt && <span className={cx('text-[11px] inline-flex items-center gap-1', due ? 'text-warn' : 'text-dim')}><Clock size={10} />{new Date(r.dueAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
              <IconButton label="Delete reminder" onClick={() => void data.remove('reminders', r.id)} className="size-6 opacity-0 group-hover:opacity-100 focus:opacity-100"><Trash2 size={12} /></IconButton>
            </li>
          );
        })}
        {!open.length && <li className="text-sm text-dim">No pending reminders.</li>}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!draft.trim()) return; void data.create('reminders', { text: draft.trim(), dueAt: when ? new Date(when).toISOString() : null }); setDraft(''); setWhen(''); }}>
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Remind me…" aria-label="Reminder text" className="!py-1.5" />
        <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Reminder time" className="!py-1.5 !w-44" />
        <IconButton label="Add reminder" type="submit"><Plus size={14} /></IconButton>
      </form>
    </Panel>
  );
}

function QuickWidget() {
  return (
    <Panel title="Quick access" className="md:col-span-2">
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {MODULES.filter((m) => m.id !== 'command').map((m) => {
          const Icon = MODULE_ICONS[m.id];
          return (
            <motion.button key={m.id} whileHover={{ y: -3 }} onClick={() => navigate(m.id)} className="flex flex-col items-center gap-1.5 rounded-2xl py-3 hover:bg-accent/10 text-mist hover:text-white">
              <Icon size={20} strokeWidth={1.5} />
              <span className="text-[10px] text-center leading-tight">{m.label}</span>
            </motion.button>
          );
        })}
      </div>
    </Panel>
  );
}

const WIDGETS: Record<WidgetId, () => ReactNode> = {
  clock: ClockWidget,
  objectives: ObjectivesWidget,
  deadlines: DeadlinesWidget,
  stats: StatsWidget,
  journal: JournalWidget,
  habits: HabitsWidget,
  projects: ProjectsWidget,
  reminders: RemindersWidget,
  quick: QuickWidget,
};

export default function CommandCentre() {
  const username = useApp((s) => s.username);
  const widgets = useApp((s) => s.settings.widgets);
  const focus = useFocus();
  const { items: tasks } = useCollection('tasks');
  const openToday = tasks.filter((t) => t.status !== 'done' && t.kind === 'objective' && (t.horizon === 'today' || t.dueDate === today())).length;
  return (
    <div>
      <section className="relative grid lg:grid-cols-[1fr_auto_1fr] items-center gap-4 mb-6">
        <div>
          <div className="font-mono text-[11px] tracking-[0.3em] text-accent/80">COMMAND CENTRE</div>
          <h1 className="font-display text-3xl md:text-4xl text-white text-glow mt-1">{greeting()}, {username ?? 'Architect'}.</h1>
          <p className="text-mist mt-2 text-sm">{openToday ? `${openToday} objective${openToday === 1 ? '' : 's'} open today.` : 'No open objectives today.'} Press <kbd className="font-mono text-accent">Ctrl K</kbd> to talk to NEXUS.</p>
        </div>
        <button onClick={() => useApp.getState().openPalette()} aria-label="Open NEXUS Intelligence" className="mx-auto">
          <Core3D size={300} className="w-[300px]" />
        </button>
        <div className="lg:text-right space-y-2">
          {focus.running ? (
            <div className="inline-block glass pod px-4 py-3 text-left"><div className="text-[10px] uppercase tracking-widest text-dim">Focus · {focus.label}</div><div className="font-display text-3xl text-white tabular-nums">{fmtClock(focus.remainingMs)}</div></div>
          ) : (
            <button onClick={() => useFocus.getState().start(25, 'Focus')} className="glass pod px-4 py-3 text-sm text-mist hover:text-white">Start a 25-minute focus session</button>
          )}
        </div>
      </section>
      <motion.div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}>
        {widgets.filter((w) => w.visible).map((w) => {
          const W = WIDGETS[w.id];
          return (
            <motion.div key={w.id} className={w.id === 'stats' || w.id === 'quick' ? 'md:col-span-2' : ''} variants={{ hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0 } }}>
              <W />
            </motion.div>
          );
        })}
      </motion.div>
      <p className="text-center text-xs text-dim mt-6">Customize widgets in <button className="text-accent" onClick={() => navigate('settings')}>Personalization</button>.</p>
    </div>
  );
}
