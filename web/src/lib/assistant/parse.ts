/**
 * NEXUS Intelligence — deterministic command grammar.
 *
 * This is NOT a language model. It is a rule-based parser that recognises a
 * documented set of phrasings (see `COMMAND_HELP`). Anything it does not
 * recognise is reported honestly and offered as a search.
 */
import type { ModuleId } from '../store.ts';
import type { VisualMode } from '@shared/schemas.ts';
import { addDays, today, ymd } from '../dates.ts';

export type Intent =
  | { type: 'navigate'; module: ModuleId; params?: Record<string, string> }
  | { type: 'journal.open'; date: string }
  | { type: 'task.create'; title: string; kind: 'mission' | 'objective'; dueDate: string | null; priority: number }
  | { type: 'reminder.create'; text: string; dueAt: string | null }
  | { type: 'money.log'; kind: 'income' | 'expense'; amount: number; category: string; note: string }
  | { type: 'idea.capture'; title: string }
  | { type: 'knowledge.capture'; title: string }
  | { type: 'habit.log'; name: string }
  | { type: 'focus.start'; minutes: number; label: string }
  | { type: 'focus.mode'; on: boolean }
  | { type: 'mode.set'; mode: VisualMode }
  | { type: 'search'; query: string }
  | { type: 'report'; what: 'status' | 'weekly' | 'projects' | 'today' | 'deadlines' | 'finance' | 'habits' }
  | { type: 'lock' }
  | { type: 'sound'; on: boolean }
  | { type: 'time' }
  | { type: 'help' }
  | { type: 'unknown'; text: string };

const MODULE_WORDS: [RegExp, ModuleId][] = [
  [/\b(command|home|dashboard|hub|centre|center)\b/, 'command'],
  [/\b(identity|profile|about me|who am i|timeline)\b/, 'identity'],
  [/\b(journal|mind|archive|diary|reflections?|gratitude)\b/, 'mind'],
  [/\b(vault|secure|secrets?)\b/, 'vault'],
  [/\b(missions?|tasks?|objectives?|planner|planning|todo|to-do)\b/, 'missions'],
  [/\b(projects?|lab|laboratory)\b/, 'projects'],
  [/\b(knowledge|notes?|matrix|second brain|flashcards?|snippets?)\b/, 'knowledge'],
  [/\b(finance|financial|money|budgets?|expenses?|spending|savings?)\b/, 'finance'],
  [/\b(memor(y|ies)|universe|photos?|constellation)\b/, 'memories'],
  [/\b(evolution|skills?|growth|skill tree|reading|books?)\b/, 'evolution'],
  [/\b(ideas?|brainstorm(ing)?|idea engine|canvas|mind ?map)\b/, 'ideas'],
  [/\b(settings|personali[sz]ation|preferences|customi[sz]e|theme)\b/, 'settings'],
  [/\b(system|security|backup|audit|sessions?)\b/, 'system'],
];

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Extract a date phrase from text. Returns the date and the text with the phrase removed. */
export function extractDate(text: string, ref = today()): { date: string | null; rest: string } {
  const patterns: [RegExp, (m: RegExpMatchArray) => string | null][] = [
    [/\b(?:on |by |for |due )?(\d{4}-\d{2}-\d{2})\b/i, (m) => m[1]],
    [/\b(?:on |by |for |due )?today\b/i, () => ref],
    [/\b(?:on |by |for |due )?tonight\b/i, () => ref],
    [/\b(?:on |by |for |due )?tomorrow\b/i, () => addDays(ref, 1)],
    [/\b(?:on |by |for |due )?yesterday\b/i, () => addDays(ref, -1)],
    [/\bin (\d{1,3}) days?\b/i, (m) => addDays(ref, Number(m[1]))],
    [/\bin (\d{1,2}) weeks?\b/i, (m) => addDays(ref, 7 * Number(m[1]))],
    [/\b(?:by |due )?(?:the )?end of (?:the )?week\b/i, () => addDays(ref, (7 - new Date(ref + 'T12:00').getDay()) % 7)],
    [/\bnext week\b/i, () => addDays(ref, 7)],
    [
      /\b(?:on |by |for |due )?(next )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i,
      (m) => {
        const target = WEEKDAYS.indexOf(m[2].toLowerCase());
        const cur = new Date(ref + 'T12:00').getDay();
        // "friday" and "next friday" both mean the next upcoming one (never today).
        const delta = (target - cur + 7) % 7 || 7;
        return addDays(ref, delta);
      },
    ],
    [
      /\b(?:on |by |for |due )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/i,
      (m) => monthDay(MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)), Number(m[2]), ref),
    ],
    [
      /\b(?:on |by |for |due )?(\d{1,2})(?:st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i,
      (m) => monthDay(MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)), Number(m[1]), ref),
    ],
  ];
  for (const [re, fn] of patterns) {
    const m = text.match(re);
    if (m) {
      const date = fn(m);
      if (date) return { date, rest: (text.slice(0, m.index) + text.slice(m.index! + m[0].length)).replace(/\s{2,}/g, ' ').trim() };
    }
  }
  return { date: null, rest: text };
}

function monthDay(month: number, day: number, ref: string): string | null {
  if (month < 0 || day < 1 || day > 31) return null;
  const r = new Date(ref + 'T12:00');
  let d = new Date(r.getFullYear(), month, day);
  if (d.getMonth() !== month) return null;
  if (ymd(d) < ref) d = new Date(r.getFullYear() + 1, month, day);
  return ymd(d);
}

function extractTime(text: string, date: string | null): { dueAt: string | null; rest: string } {
  const m = text.match(/\bat (\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!m) return { dueAt: date ? new Date(date + 'T09:00').toISOString() : null, rest: text };
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]?.toLowerCase() === 'pm' && h < 12) h += 12;
  if (m[3]?.toLowerCase() === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return { dueAt: null, rest: text };
  let d = date ?? today();
  const candidate = new Date(`${d}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  if (!date && candidate.getTime() < Date.now()) {
    d = addDays(d, 1);
  }
  return {
    dueAt: new Date(`${d}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`).toISOString(),
    rest: (text.slice(0, m.index) + text.slice(m.index! + m[0].length)).trim(),
  };
}

function clean(s: string): string {
  return s
    .replace(/^["'“”‘’]+|["'“”‘’.!?]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function parseCommand(raw: string, ref = today()): Intent {
  const text = raw.trim().replace(/^(hey |ok |okay )?(nexus|jarvis)[,:]?\s*/i, '').replace(/^(please |could you |can you |would you )/i, '').trim();
  const t = text.toLowerCase().replace(/[.!?]+$/, '');
  if (!t) return { type: 'help' };

  if (/^(help|commands|what can you do|\?)$/.test(t)) return { type: 'help' };
  if (/^(what('s| is) the )?(time|date)( is it)?( now)?$|^what day is it$/.test(t)) return { type: 'time' };
  if (/^(lock|lock (the )?(system|screen|nexus|session)|lockdown)$/.test(t)) return { type: 'lock' };

  // Modes
  const mode = t.match(/\b(nexus|stealth|focus|hologram|zen)\s+mode\b|\b(?:switch|change|set) (?:to |mode to )?(nexus|stealth|focus|hologram|zen)\b/);
  if (mode && !/^(start|begin)/.test(t)) {
    const m = (mode[1] ?? mode[2]) as VisualMode;
    if (m === 'focus' && /\b(activate|enable|enter|start|turn on|engage)\b/.test(t)) return { type: 'focus.mode', on: true };
    if (m === 'focus' && /\b(deactivate|disable|exit|leave|stop|turn off|end)\b/.test(t)) return { type: 'focus.mode', on: false };
    return { type: 'mode.set', mode: m };
  }
  if (/^(exit|leave|end) focus$/.test(t)) return { type: 'focus.mode', on: false };

  if (/\b(mute|sound off|disable sounds?|silence)\b/.test(t)) return { type: 'sound', on: false };
  if (/\b(unmute|sound on|enable sounds?)\b/.test(t)) return { type: 'sound', on: true };

  // Focus timer
  const focus = t.match(/^(?:start|begin|run)(?: a)? (?:focus|pomodoro|deep work)(?: session| timer)?(?: for)?(?: (\d{1,3}) ?(?:m|min|mins|minutes))?(?: on (.+))?$/);
  if (focus) return { type: 'focus.start', minutes: Math.min(180, Number(focus[1] ?? 25)), label: focus[2] ? capitalise(clean(focus[2])) : 'Focus' };

  // Journal
  const jr = t.match(/^(?:open|show|write|start|go to)?\s*(?:my |the )?(today'?s|yesterday'?s|tomorrow'?s)? ?journal(?: entry)?(?: for| on)? ?(.*)$/);
  if (jr && (jr[1] || jr[2] || /^(open|write|start)/.test(t))) {
    if (jr[1]?.startsWith('yesterday')) return { type: 'journal.open', date: addDays(ref, -1) };
    if (jr[1]?.startsWith('tomorrow')) return { type: 'journal.open', date: addDays(ref, 1) };
    const { date } = extractDate(jr[2] ?? '', ref);
    return { type: 'journal.open', date: date ?? ref };
  }

  // Creation
  const create = text.match(/^(?:create|add|new|make|set up|start)(?: a| an| new)*\s+(mission|goal|task|objective|todo|to-do)\s*(?:called|named|to|:|-)?\s*(.*)$/i);
  if (create) {
    const kind = /mission|goal/i.test(create[1]) ? 'mission' : 'objective';
    let body = create[2];
    let priority = 3;
    const pr = body.match(/\b(?:with )?(critical|urgent|high|low) priority\b|\bpriority (critical|urgent|high|low)\b|\b(urgent)\b/i);
    if (pr) {
      const p = (pr[1] ?? pr[2] ?? pr[3]).toLowerCase();
      priority = p === 'critical' || p === 'urgent' ? 1 : p === 'high' ? 2 : 4;
      body = body.replace(pr[0], ' ');
    }
    const { date, rest } = extractDate(body, ref);
    const title = capitalise(clean(rest));
    if (!title) return { type: 'navigate', module: 'missions', params: { new: kind } };
    return { type: 'task.create', title, kind, dueDate: date, priority };
  }
  const todo = text.match(/^(?:i need to|i have to|remember to do|todo:?)\s+(.+)$/i);
  if (todo) {
    const { date, rest } = extractDate(todo[1], ref);
    return { type: 'task.create', title: capitalise(clean(rest)), kind: 'objective', dueDate: date, priority: 3 };
  }

  const remind = text.match(/^(?:remind me(?: to)?|add (?:a )?reminder(?: to)?|reminder:?)\s+(.+)$/i);
  if (remind) {
    const { date, rest } = extractDate(remind[1], ref);
    const timed = extractTime(rest, date);
    return { type: 'reminder.create', text: capitalise(clean(timed.rest.replace(/^to /i, ''))), dueAt: timed.dueAt };
  }

  const money = t.match(/^(?:log|add|record|spent|i spent|paid|earned|received|got)\s+(?:an? )?(expense|income)?\s*(?:of )?[$€£₹¥]?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:[$€£₹¥]|dollars|euros|pounds|rupees|usd|eur|gbp|inr)?\s*(?:(?:on|for|in|from)\s+(.+))?$/);
  if (money) {
    const amount = Number(money[2].replace(',', '.'));
    const income = money[1] === 'income' || /^(earned|received|got)/.test(t);
    const what = clean(money[3] ?? '');
    const category = what ? capitalise(what.split(/\s+/)[0]) : income ? 'Income' : 'General';
    if (amount > 0) return { type: 'money.log', kind: income ? 'income' : 'expense', amount, category, note: what.split(/\s+/).slice(1).join(' ') };
  }

  const idea = text.match(/^(?:capture|save|new|add|log)(?: an?)? idea[:\s-]+(.+)$|^idea[:\s-]+(.+)$/i);
  if (idea) return { type: 'idea.capture', title: capitalise(clean(idea[1] ?? idea[2])) };

  const note = text.match(/^(?:add|save|new|create)(?: a)? (?:note|knowledge note)[:\s-]+(.+)$/i);
  if (note) return { type: 'knowledge.capture', title: capitalise(clean(note[1])) };

  const habit = t.match(/^(?:log|check|mark|tick|done|did)(?: off)?(?: habit)?\s+(.+?)(?: (?:habit|as done|done|today))*$/);
  if (habit && !/journal|expense|income|\d/.test(habit[1])) return { type: 'habit.log', name: clean(habit[1]) };

  // Reports
  if (/\b(system )?status\b|\bdiagnostics?\b|\bhow are (you|systems)\b/.test(t)) return { type: 'report', what: 'status' };
  if (/\b(weekly|this week'?s?|week) (progress|report|review|stats)\b|\bhow (was|is) my week\b/.test(t)) return { type: 'report', what: 'weekly' };
  if (/\b(active|current|my) projects\b/.test(t)) return { type: 'report', what: 'projects' };
  if (/\b(today'?s? (objectives|tasks|plan|agenda)|what('s| is) (on )?(my plan|today)|brief me|briefing)\b/.test(t)) return { type: 'report', what: 'today' };
  if (/\b(deadlines?|what'?s due|upcoming)\b/.test(t)) return { type: 'report', what: 'deadlines' };
  if (/\b(spending|finances?|money) (this month|report|summary)\b|\bhow much (did i|have i) spen[dt]\b/.test(t)) return { type: 'report', what: 'finance' };
  if (/\b(habits?|streaks?) (status|report|overview)\b|\bmy (habits|streaks)\b/.test(t)) return { type: 'report', what: 'habits' };

  const search = text.match(/^(?:search|find|look up|lookup|where is|where's)(?: for)?\s+(.+)$/i);
  if (search) return { type: 'search', query: clean(search[1]) };

  // Navigation (last, because module words are broad)
  if (/^(open|show|go to|goto|take me to|navigate to|launch|view|display)\b/.test(t) || t.split(/\s+/).length <= 3) {
    if (/\bfocus timer\b/.test(t)) return { type: 'navigate', module: 'missions', params: { tab: 'focus' } };
    if (/\bflashcards?\b/.test(t)) return { type: 'navigate', module: 'knowledge', params: { tab: 'cards' } };
    if (/\bskill tree\b/.test(t)) return { type: 'navigate', module: 'evolution' };
    for (const [re, module] of MODULE_WORDS) if (re.test(t)) return { type: 'navigate', module };
  }

  return { type: 'unknown', text };
}

export const COMMAND_HELP: { group: string; examples: string[] }[] = [
  { group: 'Navigate', examples: ['open mission control', 'show my active projects', 'go to vault', 'open flashcards'] },
  { group: 'Journal', examples: ["open today's journal", 'open journal for yesterday', 'open journal on 2026-11-02'] },
  { group: 'Create', examples: ['create a new mission launch the garden by friday', 'add task call mom tomorrow high priority', 'remind me to stretch at 4pm', 'idea: solar bike lamp', 'add note: CAP theorem'] },
  { group: 'Track', examples: ['log expense 12.50 on lunch', 'earned 300 from freelance', 'log meditate', 'start focus 50 minutes on thesis'] },
  { group: 'Report', examples: ['show my weekly progress', 'system status', 'brief me', "what's due", 'spending this month', 'my habits'] },
  { group: 'System', examples: ['activate focus mode', 'stealth mode', 'zen mode', 'mute', 'lock', 'search robotics'] },
];
