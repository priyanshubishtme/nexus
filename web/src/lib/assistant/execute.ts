/** Executes parsed intents against local data. Every reply describes what actually happened. */
import { parseCommand, COMMAND_HELP, type Intent } from './parse.ts';
import { data, load, useData } from '../data.ts';
import { useApp, navigate, MODULES } from '../store.ts';
import { useFocus } from '../focus.ts';
import { get, post } from '../api.ts';
import { today, startOfWeek, fmtDate, relativeDay, greeting, ymd } from '../dates.ts';
import { weeklyProgress, streak, overdue } from '../stats.ts';
import type { Entity, ResourceName } from '@shared/schemas.ts';

export interface ResultItem {
  label: string;
  sub?: string;
  go?: () => void;
}
export interface Reply {
  intent: Intent;
  text: string;
  items?: ResultItem[];
  ok: boolean;
}

async function all<R extends ResourceName>(name: R): Promise<Entity<R>[]> {
  await load(name);
  return (useData.getState().colls[name]?.items ?? []) as Entity<R>[];
}

function money(n: number) {
  const currency = useApp.getState().settings.currency;
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n);
}

export async function run(input: string): Promise<Reply> {
  const intent = parseCommand(input);
  const app = useApp.getState();
  app.pulse(1.2);
  const reply = (text: string, items?: ResultItem[], ok = true): Reply => ({ intent, text, items, ok });

  switch (intent.type) {
    case 'help':
      return reply(
        'I am a deterministic command engine running entirely in this browser — no AI model, no cloud. I understand these patterns:',
        COMMAND_HELP.map((g) => ({ label: g.group, sub: g.examples.join(' · ') })),
      );
    case 'time': {
      const d = new Date();
      return reply(`It is ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} on ${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}.`);
    }
    case 'navigate': {
      navigate(intent.module, intent.params);
      const m = MODULES.find((x) => x.id === intent.module)!;
      return reply(`Opening ${m.label}.`);
    }
    case 'journal.open':
      navigate('mind', { date: intent.date });
      return reply(`Opening your journal for ${relativeDay(intent.date).toLowerCase()} (${fmtDate(intent.date, { weekday: 'long', month: 'long', day: 'numeric' })}).`);
    case 'task.create': {
      const t = await data.create('tasks', {
        title: intent.title,
        kind: intent.kind,
        dueDate: intent.dueDate,
        priority: intent.priority,
        horizon: intent.kind === 'mission' ? 'month' : intent.dueDate && intent.dueDate > today() ? 'week' : 'today',
      });
      return reply(`${intent.kind === 'mission' ? 'Mission' : 'Objective'} created: “${t.title}”${t.dueDate ? `, due ${relativeDay(t.dueDate).toLowerCase()}` : ''}.`, [
        { label: t.title, sub: 'Open in Mission Control', go: () => navigate('missions') },
      ]);
    }
    case 'reminder.create': {
      if (!intent.text) return reply('What should I remind you about?', undefined, false);
      const r = await data.create('reminders', { text: intent.text, dueAt: intent.dueAt });
      return reply(`Reminder set: “${r.text}”${r.dueAt ? ` for ${new Date(r.dueAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}. Notifications show while NEXUS is open.`);
    }
    case 'money.log': {
      const t = await data.create('transactions', { date: today(), type: intent.kind, amount: intent.amount, category: intent.category, note: intent.note });
      return reply(`Logged ${intent.kind} of ${money(t.amount)} in ${t.category}.`, [{ label: 'Open Financial Intelligence', go: () => navigate('finance') }]);
    }
    case 'idea.capture': {
      const i = await data.create('ideas', { title: intent.title, x: 80 + Math.random() * 400, y: 80 + Math.random() * 300 });
      return reply(`Idea captured: “${i.title}”.`, [{ label: 'Open Idea Engine', go: () => navigate('ideas') }]);
    }
    case 'knowledge.capture': {
      const k = await data.create('knowledge', { title: intent.title });
      return reply(`Note added to the Knowledge Matrix: “${k.title}”.`, [{ label: 'Open note', go: () => navigate('knowledge', { id: k.id }) }]);
    }
    case 'habit.log': {
      const habits = (await all('habits')).filter((h) => !h.archived);
      const q = intent.name.toLowerCase();
      const h = habits.find((x) => x.name.toLowerCase() === q) ?? habits.find((x) => x.name.toLowerCase().includes(q) || q.includes(x.name.toLowerCase().split(' ')[0]));
      if (!h) return reply(`No habit matches “${intent.name}”. Habits: ${habits.map((x) => x.name).join(', ') || 'none yet'}.`, undefined, false);
      const logs = await all('habitLogs');
      if (logs.some((l) => l.habitId === h.id && l.date === today())) return reply(`“${h.name}” is already logged for today.`);
      await data.create('habitLogs', { habitId: h.id, date: today() });
      const s = streak([...logs.filter((l) => l.habitId === h.id).map((l) => l.date), today()]);
      return reply(`Logged “${h.name}”. Current streak: ${s} day${s === 1 ? '' : 's'}.`);
    }
    case 'focus.start':
      useFocus.getState().start(intent.minutes, intent.label);
      return reply(`Focus timer running: ${intent.minutes} minutes on ${intent.label}. I'll log the session when it ends.`);
    case 'focus.mode':
      app.setFocusMode(intent.on);
      if (intent.on) await app.updateSettings({ mode: 'focus' });
      else if (app.settings.mode === 'focus') await app.updateSettings({ mode: 'nexus' });
      return reply(intent.on ? 'Focus mode active. Distractions dimmed, full screen requested. Say “exit focus mode” to return.' : 'Focus mode disengaged.');
    case 'mode.set':
      await app.setMode(intent.mode);
      return reply(`${intent.mode.toUpperCase()} interface mode engaged.`);
    case 'sound':
      await app.updateSettings({ sound: intent.on });
      return reply(intent.on ? 'Interface sounds enabled.' : 'Interface sounds muted.');
    case 'lock':
      await post('/auth/lock', {});
      app.setSession('locked');
      return reply('System locked.');
    case 'search': {
      const results = await get<{ title: string; label: string; route: string; snippet: string; id: string; resource: string; date?: string }[]>(
        `/search?q=${encodeURIComponent(intent.query)}`,
      );
      if (!results.length) return reply(`Nothing found for “${intent.query}”. Private journal entries and the encrypted vault are not searched.`);
      return reply(
        `${results.length} result${results.length === 1 ? '' : 's'} for “${intent.query}”.`,
        results.slice(0, 12).map((r) => ({
          label: r.title,
          sub: `${r.label}${r.date ? ' · ' + fmtDate(r.date.slice(0, 10)) : ''} — ${r.snippet}`,
          go: () => navigate(r.route as never, r.resource === 'journal' && r.date ? { date: r.date, entry: r.id } : { id: r.id }),
        })),
      );
    }
    case 'report':
      return report(intent.what, reply);
    case 'unknown':
      return reply(
        `I don't have a rule for “${intent.text}”. I'm a local command engine, not a language model. Try “help”, or search for it:`,
        [{ label: `Search for “${intent.text}”`, go: () => void useApp.getState().openPalette(`search ${intent.text}`) }],
        false,
      );
  }
}

async function report(what: Extract<Intent, { type: 'report' }>['what'], reply: (t: string, i?: ResultItem[], ok?: boolean) => Reply): Promise<Reply> {
  const d = today();
  if (what === 'status') {
    const s = await get<{ counts: Record<string, number>; dbBytes: number; uptimeSeconds: number; lastBackup: string | null }>('/data/status');
    const total = Object.values(s.counts).reduce((a, b) => a + b, 0);
    return reply(
      `All systems nominal. ${total} records across modules, database ${(s.dbBytes / 1024 / 1024).toFixed(2)} MB, core uptime ${Math.round(s.uptimeSeconds / 60)} min. ${s.lastBackup ? `Last encrypted backup ${fmtDate(s.lastBackup.slice(0, 10))}.` : 'No encrypted backup yet — create one in System & Security.'}`,
      [{ label: 'Open System & Security', go: () => navigate('system') }],
    );
  }
  if (what === 'weekly') {
    const [tasks, focus, journal] = await Promise.all([all('tasks'), all('focusSessions'), all('journal')]);
    const w = weeklyProgress(tasks, focus, d);
    const entries = journal.filter((j) => j.entryDate >= startOfWeek(d)).length;
    return reply(
      `This week (day ${w.dayOfWeek} of 7): ${w.completed} objectives completed, ${w.dueDone}/${w.dueThisWeek} due items done, ${Math.round(w.focusMinutes / 6) / 10} h of focus, ${entries} journal entr${entries === 1 ? 'y' : 'ies'}.`,
      [{ label: 'Open Mission Control', go: () => navigate('missions', { tab: 'progress' }) }],
    );
  }
  if (what === 'projects') {
    const ps = (await all('projects')).filter((p) => p.status === 'active');
    navigate('projects');
    return reply(
      ps.length ? `${ps.length} active project${ps.length === 1 ? '' : 's'}.` : 'No active projects.',
      ps.map((p) => ({ label: p.name, sub: `${p.progress}% · ${p.summary}`, go: () => navigate('projects', { id: p.id }) })),
    );
  }
  if (what === 'today' || what === 'deadlines') {
    const tasks = (await all('tasks')).filter((t) => t.status !== 'done');
    const list =
      what === 'today'
        ? tasks.filter((t) => t.kind === 'objective' && (t.horizon === 'today' || t.dueDate === d || overdue(t, d)))
        : tasks.filter((t) => t.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 8);
    const g = what === 'today' ? `${greeting()}, ${useApp.getState().username ?? 'Architect'}. ` : '';
    return reply(
      list.length ? `${g}${list.length} ${what === 'today' ? 'objective' : 'deadline'}${list.length === 1 ? '' : 's'} ${what === 'today' ? 'for today' : 'ahead'}.` : `${g}Nothing ${what === 'today' ? 'scheduled for today' : 'due'}.`,
      list.map((t) => ({ label: t.title, sub: t.dueDate ? `${overdue(t, d) ? 'OVERDUE · ' : ''}${relativeDay(t.dueDate)}` : 'No due date', go: () => navigate('missions') })),
    );
  }
  if (what === 'finance') {
    const month = ymd(new Date()).slice(0, 7);
    const tx = (await all('transactions')).filter((t) => t.date.startsWith(month));
    const spent = tx.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
    const income = tx.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
    return reply(`This month: ${money(income)} in, ${money(spent)} out, net ${money(income - spent)}.`, [{ label: 'Open Financial Intelligence', go: () => navigate('finance') }]);
  }
  const [habits, logs] = await Promise.all([all('habits'), all('habitLogs')]);
  return reply(
    habits.length ? `${habits.filter((h) => logs.some((l) => l.habitId === h.id && l.date === d)).length}/${habits.length} habits logged today.` : 'No habits yet.',
    habits.map((h) => ({ label: h.name, sub: `Streak ${streak(logs.filter((l) => l.habitId === h.id).map((l) => l.date), d)} days`, go: () => navigate('missions', { tab: 'habits' }) })),
  );
}
