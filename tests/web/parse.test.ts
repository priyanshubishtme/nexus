import { describe, it, expect } from 'vitest';
import { parseCommand, extractDate } from '../../web/src/lib/assistant/parse.ts';

const REF = '2026-12-01'; // a Tuesday

describe('assistant date extraction', () => {
  it.each([
    ['tomorrow', '2026-12-02'],
    ['in 3 days', '2026-12-04'],
    ['by friday', '2026-12-04'],
    ['next tuesday', '2026-12-08'],
    ['on dec 24', '2026-12-24'],
    ['5th jan', '2027-01-05'],
    ['2027-02-03', '2027-02-03'],
  ])('%s → %s', (phrase, expected) => {
    expect(extractDate(`do it ${phrase}`, REF).date).toBe(expected);
  });
});

describe('assistant intents', () => {
  it('opens journals', () => {
    expect(parseCommand("Open today's journal.", REF)).toEqual({ type: 'journal.open', date: REF });
    expect(parseCommand('open journal for yesterday', REF)).toEqual({ type: 'journal.open', date: '2026-11-30' });
  });
  it('navigates by module words', () => {
    expect(parseCommand('Show my active projects.', REF)).toEqual({ type: 'report', what: 'projects' });
    expect(parseCommand('open mission control', REF)).toMatchObject({ type: 'navigate', module: 'missions' });
    expect(parseCommand('go to the vault', REF)).toMatchObject({ type: 'navigate', module: 'vault' });
    expect(parseCommand('open flashcards', REF)).toMatchObject({ type: 'navigate', module: 'knowledge', params: { tab: 'cards' } });
  });
  it('activates focus mode and other modes', () => {
    expect(parseCommand('Activate focus mode.', REF)).toEqual({ type: 'focus.mode', on: true });
    expect(parseCommand('exit focus mode', REF)).toEqual({ type: 'focus.mode', on: false });
    expect(parseCommand('stealth mode', REF)).toEqual({ type: 'mode.set', mode: 'stealth' });
    expect(parseCommand('switch to zen', REF)).toEqual({ type: 'mode.set', mode: 'zen' });
  });
  it('creates missions and objectives with dates and priority', () => {
    expect(parseCommand('Create a new mission.', REF)).toEqual({ type: 'navigate', module: 'missions', params: { new: 'mission' } });
    expect(parseCommand('create a new mission launch the garden by friday', REF)).toEqual({
      type: 'task.create', title: 'Launch the garden', kind: 'mission', dueDate: '2026-12-04', priority: 3,
    });
    expect(parseCommand('add task call the plumber tomorrow high priority', REF)).toEqual({
      type: 'task.create', title: 'Call the plumber', kind: 'objective', dueDate: '2026-12-02', priority: 2,
    });
  });
  it('reports weekly progress and status', () => {
    expect(parseCommand('Show my weekly progress.', REF)).toEqual({ type: 'report', what: 'weekly' });
    expect(parseCommand('system status', REF)).toEqual({ type: 'report', what: 'status' });
  });
  it('logs money', () => {
    expect(parseCommand('log expense 12.50 on lunch with team', REF)).toEqual({ type: 'money.log', kind: 'expense', amount: 12.5, category: 'Lunch', note: 'with team' });
    expect(parseCommand('earned 300 from freelance', REF)).toMatchObject({ type: 'money.log', kind: 'income', amount: 300, category: 'Freelance' });
  });
  it('captures reminders with time', () => {
    const r = parseCommand('remind me to stretch tomorrow at 4pm', REF);
    expect(r.type).toBe('reminder.create');
    if (r.type === 'reminder.create') {
      expect(r.text).toBe('Stretch');
      expect(new Date(r.dueAt!).getHours()).toBe(16);
    }
  });
  it('starts focus timers, captures ideas, logs habits, searches', () => {
    expect(parseCommand('start focus 50 minutes on thesis', REF)).toEqual({ type: 'focus.start', minutes: 50, label: 'Thesis' });
    expect(parseCommand('idea: solar bike lamp', REF)).toEqual({ type: 'idea.capture', title: 'Solar bike lamp' });
    expect(parseCommand('log meditate', REF)).toEqual({ type: 'habit.log', name: 'meditate' });
    expect(parseCommand('search robotics', REF)).toEqual({ type: 'search', query: 'robotics' });
  });
  it('is honest about unknown input', () => {
    expect(parseCommand('compose a symphony about my cat and email it to everyone', REF).type).toBe('unknown');
  });
});
