/**
 * Fictional demonstration data. Nothing here describes a real person.
 * Dates are relative to "today" so the dashboard always looks alive.
 */
import type { DB } from '../db.ts';
import { tx, nowIso } from '../db.ts';
import { insertRow } from '../routes/resources.ts';
import { identitySchema } from '../../shared/schemas.ts';

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};
const doc = (...paras: string[]) => ({
  type: 'doc' as const,
  content: paras.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
});

export function seedDemo(db: DB) {
  tx(db, () => {
    const identity = identitySchema.parse({
      name: 'Architect',
      title: 'Systems builder · lifelong learner (fictional demo persona)',
      biography:
        'A fictional engineer who designs calm, resilient systems. Grew up taking radios apart, now builds software that helps people think clearly.',
      personality: 'Curious, methodical, quietly ambitious. Recharges with long walks and synth music.',
      philosophy: 'Build slowly, think long-term, leave every system better than you found it.',
      vision: 'In ten years: run a small independent lab making open tools for focus and learning.',
      strengths: ['Systems thinking', 'Patience with hard problems', 'Clear writing'],
      weaknesses: ['Over-planning', 'Saying yes too often'],
      ambitions: ['Ship an open-source focus tool', 'Run a half marathon', 'Learn Japanese to conversational level'],
      principles: ['Privacy by default', 'Small daily progress beats heroic bursts', 'Explain it simply or understand it better'],
      interests: ['Robotics', 'Typography', 'Astronomy', 'Cooking'],
      accomplishments: ['Published first technical essay', 'Completed a 30-day writing streak'],
    });
    db.prepare("INSERT OR REPLACE INTO kv(key, value, updatedAt) VALUES ('identity', ?, ?)").run(JSON.stringify(identity), nowIso());

    const tl: [number, string, string, string][] = [
      [-3650, 'First circuit', 'Built a blinking LED kit and got hooked on making things.', 'origin'],
      [-2200, 'Computer science degree', 'Focused on distributed systems and human-computer interaction.', 'education'],
      [-1500, 'First engineering role', 'Joined a small team building logistics software.', 'career'],
      [-400, 'Started daily journaling', 'Writing became the operating system for my thinking.', 'breakthrough'],
      [-30, 'NEXUS initialised', 'Began building a private system for my mind and life.', 'vision'],
    ];
    for (const [o, title, description, category] of tl) insertRow(db, 'timeline', { date: day(o), title, description, category });

    const entries: [number, string, string, number, string[], string][] = [
      [0, 'Quiet morning, clear head', 'Woke early and planned the week. The focus timer helped me stay with one problem for 50 minutes.', 4, ['focus', 'morning'], 'journal'],
      [-1, 'Three good things', 'A long walk at dusk. A friend shared a great book recommendation. Finished a tricky refactor.', 5, ['gratitude'], 'gratitude'],
      [-2, 'On saying no', 'Lesson: protect the calendar. Two meetings were optional and I went anyway.', 3, ['boundaries'], 'lesson'],
      [-4, 'Restless evening', 'Too much screen time. Tomorrow: phone in another room after 21:00.', 2, ['sleep'], 'reflection'],
      [-7, 'Weekly review', 'Shipped the prototype. Reading pace slipped; adjusting the goal rather than abandoning it.', 4, ['review'], 'reflection'],
    ];
    for (const [o, title, text, mood, tags, kind] of entries) {
      insertRow(db, 'journal', { entryDate: day(o), title, content: doc(text), text, mood, tags, kind, category: 'Personal' });
    }

    const mission = insertRow(db, 'tasks', { title: 'Launch personal knowledge garden', kind: 'mission', priority: 2, horizon: 'month', dueDate: day(21) });
    const mission2 = insertRow(db, 'tasks', { title: 'Run a half marathon', kind: 'mission', priority: 2, horizon: 'someday', dueDate: day(90) });
    const objectives: [string, number, string, number | null, string, string?][] = [
      ['Outline garden information architecture', 2, 'today', 0, 'doing'],
      ['Write first three evergreen notes', 3, 'week', 3, 'todo'],
      ['Choose a static host', 3, 'week', 5, 'todo'],
      ['Review monthly budget', 2, 'today', 0, 'todo'],
      ['5 km easy run', 3, 'today', 0, 'todo', 'daily'],
      ['Book dentist appointment', 4, 'month', 12, 'todo'],
      ['Read 30 pages', 3, 'today', null, 'done'],
    ];
    objectives.forEach(([title, priority, horizon, due, status, rec], i) =>
      insertRow(db, 'tasks', {
        title,
        priority,
        horizon,
        status,
        dueDate: due === null ? null : day(due),
        parentId: i < 3 ? mission.id : i === 4 ? mission2.id : null,
        recurrence: rec ?? 'none',
        sortOrder: i,
        completedAt: status === 'done' ? new Date().toISOString() : null,
      }),
    );

    const habits = [
      insertRow(db, 'habits', { name: 'Meditate 10 min', category: 'wellness', targetPerWeek: 7, color: '#a78bfa' }),
      insertRow(db, 'habits', { name: 'Move / run', category: 'fitness', targetPerWeek: 4, color: '#34d399' }),
      insertRow(db, 'habits', { name: 'Deep work block', category: 'discipline', targetPerWeek: 5, color: '#22d3ee' }),
      insertRow(db, 'habits', { name: 'Read', category: 'reading', targetPerWeek: 6, color: '#fbbf24' }),
    ];
    habits.forEach((h, hi) => {
      for (let o = -20; o <= 0; o++) if ((o * (hi + 3)) % (hi + 2) !== 1) insertRow(db, 'habitLogs', { habitId: h.id, date: day(o) });
    });
    for (let o = -13; o <= 0; o++) {
      if (o % 3 === 0) continue;
      const d = new Date();
      d.setDate(d.getDate() + o);
      d.setHours(9, 30, 0, 0);
      insertRow(db, 'focusSessions', { startedAt: d.toISOString(), minutes: 25 + ((o * -7) % 4) * 10, label: 'Deep work' });
    }
    const rem = new Date();
    rem.setHours(rem.getHours() + 3, 0, 0, 0);
    insertRow(db, 'reminders', { text: 'Call the fictional bike shop about the service', dueAt: rem.toISOString() });
    insertRow(db, 'reminders', { text: 'Water the plants', dueAt: new Date(Date.now() + 86400000).toISOString() });

    const p1 = insertRow(db, 'projects', {
      name: 'Knowledge Garden', summary: 'A public, slow-growing collection of evergreen notes.', status: 'active', progress: 35,
      repoUrl: 'https://example.com/garden', tags: ['writing', 'web'], startDate: day(-20), targetDate: day(21), color: '#22d3ee',
      notes: 'Keep it plain HTML. No tracking.', ideas: ['Backlinks graph', 'RSS feed'], resources: ['https://example.com/evergreen-notes'],
    });
    const p2 = insertRow(db, 'projects', {
      name: 'Desk Robot Arm', summary: 'A 4-axis arm that hands me tools. Mostly an excuse to learn kinematics.', status: 'paused', progress: 60,
      tags: ['robotics', 'hardware'], startDate: day(-120), color: '#a78bfa', links: [p1.id],
    });
    const p3 = insertRow(db, 'projects', {
      name: 'Focus Timer CLI', summary: 'Tiny terminal timer that logs sessions to a local file.', status: 'shipped', progress: 100,
      tags: ['tooling'], startDate: day(-200), targetDate: day(-150), color: '#34d399', links: [p1.id],
    });
    insertRow(db, 'projects', { name: 'Home Weather Station', summary: 'Solar-powered sensors on the balcony.', status: 'idea', progress: 0, tags: ['hardware'], color: '#fbbf24', links: [p2.id, p3.id] });
    insertRow(db, 'milestones', { projectId: p1.id, title: 'Information architecture', dueDate: day(2) });
    insertRow(db, 'milestones', { projectId: p1.id, title: 'First 10 notes', dueDate: day(14) });
    insertRow(db, 'milestones', { projectId: p2.id, title: 'Inverse kinematics solver', dueDate: day(-10), done: true });

    const k1 = insertRow(db, 'knowledge', { title: 'Spaced repetition', kind: 'concept', body: 'Review information at increasing intervals to move it into long-term memory.', tags: ['learning'] });
    const k2 = insertRow(db, 'knowledge', { title: 'Forgetting curve', kind: 'concept', body: 'Memory retention decays roughly exponentially without review.', tags: ['learning'], links: [k1.id] });
    const k3 = insertRow(db, 'knowledge', { title: 'Debounce in TypeScript', kind: 'snippet', language: 'ts', body: 'function debounce<T extends (...a: any[]) => void>(fn: T, ms: number) {\n  let t: ReturnType<typeof setTimeout>;\n  return (...a: Parameters<T>) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };\n}', tags: ['code'] });
    const k4 = insertRow(db, 'knowledge', { title: 'Deep Work (book notes)', kind: 'book', body: 'Schedule focus blocks; treat shallow work as a cost.', tags: ['focus'], links: [k1.id] });
    insertRow(db, 'knowledge', { title: 'Forward kinematics', kind: 'note', body: 'Chain of homogeneous transforms from base to end effector.', tags: ['robotics'], links: [k3.id] });
    insertRow(db, 'knowledge', { title: 'Attention residue', kind: 'discovery', body: 'Switching tasks leaves part of attention on the previous task.', tags: ['focus'], links: [k4.id, k2.id] });
    insertRow(db, 'flashcards', { deck: 'Learning', front: 'What does the forgetting curve describe?', back: 'Exponential decay of memory retention over time without review.', dueDate: day(0) });
    insertRow(db, 'flashcards', { deck: 'Robotics', front: 'Degrees of freedom of a 4-axis arm?', back: 'Four (one per independent joint).', dueDate: day(0) });
    insertRow(db, 'flashcards', { deck: 'Japanese', front: 'ありがとう', back: 'Thank you (arigatou)', dueDate: day(1) });

    const tx: [number, 'income' | 'expense', number, string, string][] = [
      [-28, 'income', 4200, 'Salary', 'Monthly salary (fictional)'],
      [-25, 'expense', 1200, 'Housing', 'Rent'],
      [-20, 'expense', 86.4, 'Groceries', 'Weekly shop'],
      [-15, 'expense', 42, 'Transport', 'Transit card'],
      [-12, 'expense', 64.9, 'Groceries', ''],
      [-9, 'expense', 120, 'Learning', 'Online course'],
      [-6, 'expense', 38.5, 'Dining', 'Dinner with friends'],
      [-3, 'expense', 72.1, 'Groceries', ''],
      [-2, 'income', 350, 'Freelance', 'Logo for a friend'],
      [-1, 'expense', 15.99, 'Subscriptions', 'Music'],
      [-40, 'income', 4200, 'Salary', ''],
      [-55, 'expense', 1200, 'Housing', 'Rent'],
      [-45, 'expense', 240, 'Groceries', ''],
      [-50, 'expense', 90, 'Dining', ''],
    ];
    for (const [o, type, amount, category, note] of tx) insertRow(db, 'transactions', { date: day(o), type, amount, category, note });
    insertRow(db, 'budgets', { category: 'Groceries', monthlyLimit: 350 });
    insertRow(db, 'budgets', { category: 'Dining', monthlyLimit: 120 });
    insertRow(db, 'budgets', { category: 'Learning', monthlyLimit: 100 });
    insertRow(db, 'savingsGoals', { name: 'Emergency fund', target: 10000, saved: 6400 });
    insertRow(db, 'savingsGoals', { name: 'Japan trip', target: 3000, saved: 900, deadline: day(240) });
    insertRow(db, 'subscriptions', { name: 'Music streaming', amount: 15.99, cycle: 'monthly', nextDate: day(29) });
    insertRow(db, 'subscriptions', { name: 'Cloud storage', amount: 29.99, cycle: 'yearly', nextDate: day(120) });

    const mem: [number, string, string, string, number][] = [
      [-3000, 'Graduation day', 'Rain all morning, sun for the photos.', 'milestone', 5],
      [-1200, 'First solo hike', 'Twelve kilometres, one wrong turn, zero regrets.', 'experience', 4],
      [-800, 'Bought the old synthesizer', 'Spent the whole weekend making strange sounds.', 'moment', 3],
      [-400, 'Gave a talk at a meetup', 'Hands shaking at the start; laughing by the end.', 'achievement', 5],
      [-150, 'Focus Timer CLI released', 'Twenty strangers starred it. Felt enormous.', 'achievement', 4],
      [-20, 'Stargazing on the roof', 'Saw Saturn\'s rings through a borrowed telescope.', 'moment', 4],
    ];
    for (const [o, title, description, kind, significance] of mem) insertRow(db, 'memories', { date: day(o), title, description, kind, significance });

    const s = (name: string, branch: string, level: number, parentId: string | null = null, description = '') =>
      insertRow(db, 'skills', { name, branch, level, parentId, description, evidence: level ? [{ date: day(-30), note: 'Initial self-assessment', level }] : [] });
    const eng = s('Software engineering', 'Craft', 3, null, 'Designing and building reliable software.');
    s('TypeScript', 'Craft', 3, eng.id as string);
    s('System design', 'Craft', 2, eng.id as string);
    const rob = s('Robotics', 'Craft', 1, null, 'Kinematics, control and electronics.');
    s('Kinematics', 'Craft', 1, rob.id as string);
    const mind = s('Writing', 'Mind', 2, null, 'Clear, honest prose.');
    s('Public speaking', 'Mind', 1, mind.id as string);
    s('Japanese', 'Mind', 1);
    const body = s('Endurance running', 'Body', 2);
    s('Mobility', 'Body', 1, body.id as string);
    insertRow(db, 'books', { title: 'Deep Work', author: 'Cal Newport', status: 'done', pages: 296, pagesRead: 296, finishedOn: day(-40) });
    insertRow(db, 'books', { title: 'The Design of Everyday Things', author: 'Don Norman', status: 'reading', pages: 368, pagesRead: 140 });
    insertRow(db, 'books', { title: 'Gödel, Escher, Bach', author: 'Douglas Hofstadter', status: 'want', pages: 777 });
    insertRow(db, 'improvements', { area: 'Evening screen time', plan: 'Phone charges outside the bedroom. Paper book after 21:00.', status: 'progress' });
    insertRow(db, 'improvements', { area: 'Over-committing', plan: 'Wait 24h before accepting new commitments.', status: 'focus' });

    const i1 = insertRow(db, 'ideas', { title: 'Habit tracker for plants', kind: 'invention', x: 120, y: 80, color: '#34d399', body: 'Soil moisture sensor that nags you kindly.' });
    const i2 = insertRow(db, 'ideas', { title: 'Weekend workshop: build a robot arm', kind: 'business', x: 480, y: 140, color: '#a78bfa', links: [i1.id] });
    insertRow(db, 'ideas', { title: 'Write a zine about focus', kind: 'project', x: 300, y: 340, color: '#22d3ee', links: [i2.id] });
    insertRow(db, 'ideas', { title: 'Can I learn to draw in 30 days?', kind: 'experiment', x: 620, y: 360, color: '#fbbf24' });
  });
}
