/**
 * Shared data contracts for NEXUS.
 *
 * Every persisted collection ("resource") is described once here. The server
 * uses these definitions to create validated CRUD routes and SQL columns; the
 * web client uses the same schemas for form validation and TypeScript types.
 */
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const isoDateTime = z.string().datetime({ offset: true });
const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const shortText = (max = 200) => z.string().trim().max(max);
const longText = (max = 50_000) => z.string().max(max);
const tags = z.array(z.string().trim().min(1).max(40)).max(30);
const ids = z.array(id).max(200);
const url = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Only http(s) links are allowed');
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const money = z.number().finite().min(0).max(1_000_000_000);

/** Rich-text documents are TipTap/ProseMirror JSON. They are rendered by the editor, never as raw HTML. */
const richDoc = z
  .object({ type: z.literal('doc'), content: z.array(z.any()).optional() })
  .passthrough()
  .refine((v) => JSON.stringify(v).length < 400_000, 'Document too large');

export const resourceSchemas = {
  timeline: z.object({
    date: isoDate,
    title: shortText().min(1),
    description: longText(4000).default(''),
    category: z.enum(['origin', 'education', 'career', 'personal', 'breakthrough', 'vision']).default('personal'),
  }),
  journal: z.object({
    entryDate: isoDate,
    kind: z.enum(['journal', 'reflection', 'gratitude', 'thought', 'lesson']).default('journal'),
    title: shortText().default(''),
    content: richDoc,
    text: longText(200_000).default(''),
    mood: z.number().int().min(1).max(5).nullable().default(null),
    tags: tags.default([]),
    category: shortText(60).default(''),
    private: z.boolean().default(false),
  }),
  tasks: z.object({
    title: shortText().min(1),
    notes: longText(10_000).default(''),
    kind: z.enum(['mission', 'objective']).default('objective'),
    parentId: id.nullable().default(null),
    projectId: id.nullable().default(null),
    status: z.enum(['todo', 'doing', 'done']).default('todo'),
    priority: z.number().int().min(1).max(4).default(3),
    horizon: z.enum(['today', 'week', 'month', 'someday']).default('today'),
    dueDate: isoDate.nullable().default(null),
    recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']).default('none'),
    sortOrder: z.number().finite().default(0),
    completedAt: isoDateTime.nullable().default(null),
  }),
  habits: z.object({
    name: shortText(80).min(1),
    category: z.enum(['discipline', 'fitness', 'wellness', 'learning', 'reading', 'other']).default('discipline'),
    targetPerWeek: z.number().int().min(1).max(7).default(7),
    color: color.default('#22d3ee'),
    archived: z.boolean().default(false),
  }),
  habitLogs: z.object({
    habitId: id,
    date: isoDate,
  }),
  focusSessions: z.object({
    startedAt: isoDateTime,
    minutes: z.number().int().min(1).max(600),
    label: shortText(120).default(''),
    taskId: id.nullable().default(null),
  }),
  reminders: z.object({
    text: shortText(300).min(1),
    dueAt: isoDateTime.nullable().default(null),
    done: z.boolean().default(false),
  }),
  projects: z.object({
    name: shortText(120).min(1),
    summary: longText(4000).default(''),
    status: z.enum(['idea', 'active', 'paused', 'shipped', 'archived']).default('active'),
    progress: z.number().int().min(0).max(100).default(0),
    repoUrl: url.default(''),
    docsUrl: url.default(''),
    notes: longText(50_000).default(''),
    resources: z.array(url).max(50).default([]),
    ideas: z.array(shortText(300)).max(100).default([]),
    tags: tags.default([]),
    startDate: isoDate.nullable().default(null),
    targetDate: isoDate.nullable().default(null),
    color: color.default('#22d3ee'),
    links: ids.default([]),
  }),
  milestones: z.object({
    projectId: id,
    title: shortText().min(1),
    dueDate: isoDate.nullable().default(null),
    done: z.boolean().default(false),
  }),
  knowledge: z.object({
    title: shortText().min(1),
    kind: z.enum(['note', 'concept', 'paper', 'resource', 'book', 'snippet', 'discovery']).default('note'),
    body: longText(100_000).default(''),
    url: url.default(''),
    language: shortText(30).default(''),
    tags: tags.default([]),
    links: ids.default([]),
  }),
  flashcards: z.object({
    deck: shortText(60).min(1).default('General'),
    front: longText(2000).min(1),
    back: longText(4000).min(1),
    ease: z.number().min(1.3).max(3.5).default(2.5),
    intervalDays: z.number().int().min(0).max(3650).default(0),
    dueDate: isoDate,
    reviews: z.number().int().min(0).default(0),
  }),
  transactions: z.object({
    date: isoDate,
    type: z.enum(['income', 'expense']),
    amount: money.positive(),
    category: shortText(40).min(1),
    note: shortText(300).default(''),
  }),
  budgets: z.object({
    category: shortText(40).min(1),
    monthlyLimit: money.positive(),
  }),
  savingsGoals: z.object({
    name: shortText(80).min(1),
    target: money.positive(),
    saved: money.default(0),
    deadline: isoDate.nullable().default(null),
  }),
  subscriptions: z.object({
    name: shortText(80).min(1),
    amount: money.positive(),
    cycle: z.enum(['weekly', 'monthly', 'yearly']).default('monthly'),
    nextDate: isoDate.nullable().default(null),
    category: shortText(40).default('Subscriptions'),
    active: z.boolean().default(true),
  }),
  memories: z.object({
    title: shortText().min(1),
    date: isoDate,
    kind: z.enum(['moment', 'achievement', 'experience', 'milestone', 'event']).default('moment'),
    description: longText(10_000).default(''),
    photoId: id.nullable().default(null),
    tags: tags.default([]),
    significance: z.number().int().min(1).max(5).default(3),
  }),
  skills: z.object({
    name: shortText(80).min(1),
    branch: shortText(40).min(1),
    parentId: id.nullable().default(null),
    level: z.number().int().min(0).max(5).default(0),
    description: longText(2000).default(''),
    evidence: z
      .array(z.object({ date: isoDate, note: shortText(300).min(1), level: z.number().int().min(0).max(5) }))
      .max(200)
      .default([]),
  }),
  books: z.object({
    title: shortText().min(1),
    author: shortText(120).default(''),
    status: z.enum(['want', 'reading', 'done']).default('want'),
    pages: z.number().int().min(0).max(100_000).default(0),
    pagesRead: z.number().int().min(0).max(100_000).default(0),
    finishedOn: isoDate.nullable().default(null),
  }),
  improvements: z.object({
    area: shortText(120).min(1),
    plan: longText(4000).default(''),
    status: z.enum(['focus', 'progress', 'resolved']).default('focus'),
  }),
  ideas: z.object({
    title: shortText().min(1),
    body: longText(10_000).default(''),
    board: shortText(60).default('Main'),
    kind: z.enum(['idea', 'business', 'invention', 'project', 'experiment', 'question']).default('idea'),
    x: z.number().finite().min(-100_000).max(100_000).default(0),
    y: z.number().finite().min(-100_000).max(100_000).default(0),
    color: color.default('#22d3ee'),
    links: ids.default([]),
  }),
} as const;

export type ResourceName = keyof typeof resourceSchemas;
export const resourceNames = Object.keys(resourceSchemas) as ResourceName[];

export type ResourceInput<R extends ResourceName> = z.input<(typeof resourceSchemas)[R]>;
export type ResourceData<R extends ResourceName> = z.output<(typeof resourceSchemas)[R]>;
export type Entity<R extends ResourceName> = ResourceData<R> & { id: string; createdAt: string; updatedAt: string };

/** Storage metadata the server needs to map validated objects onto SQL columns. */
export interface ResourceMeta {
  table: string;
  json: string[];
  bool: string[];
  /** Columns searched by the global search and `?q=` filters. */
  search: string[];
  /** Columns that may be used as `?field=value` equality filters. */
  filters: string[];
  /** Date column used by `?from=&to=` range filters. */
  dateField?: string;
  orderBy: string;
  /** Columns referencing stored files; deleting the row deletes the files. */
  files?: string[];
  /** Human label + module route for search results. */
  label: string;
  route: string;
  titleField: string;
  /** Excluded from global search (e.g. private journal entries) unless explicitly requested. */
  privateField?: string;
}

export const resourceMeta: Record<ResourceName, ResourceMeta> = {
  timeline: { table: 'timeline', json: [], bool: [], search: ['title', 'description'], filters: ['category'], dateField: 'date', orderBy: 'date ASC', label: 'Timeline', route: 'identity', titleField: 'title' },
  journal: { table: 'journal_entries', json: ['content', 'tags'], bool: ['private'], search: ['title', 'text', 'category'], filters: ['kind', 'entryDate', 'category'], dateField: 'entryDate', orderBy: 'entryDate DESC, createdAt DESC', label: 'Journal', route: 'mind', titleField: 'title', privateField: 'private' },
  tasks: { table: 'tasks', json: [], bool: [], search: ['title', 'notes'], filters: ['kind', 'status', 'horizon', 'parentId', 'projectId'], dateField: 'dueDate', orderBy: 'sortOrder ASC, createdAt ASC', label: 'Mission Control', route: 'missions', titleField: 'title' },
  habits: { table: 'habits', json: [], bool: ['archived'], search: ['name'], filters: ['category'], orderBy: 'createdAt ASC', label: 'Habit', route: 'missions', titleField: 'name' },
  habitLogs: { table: 'habit_logs', json: [], bool: [], search: [], filters: ['habitId', 'date'], dateField: 'date', orderBy: 'date DESC', label: 'Habit log', route: 'missions', titleField: 'date' },
  focusSessions: { table: 'focus_sessions', json: [], bool: [], search: ['label'], filters: ['taskId'], dateField: 'startedAt', orderBy: 'startedAt DESC', label: 'Focus session', route: 'missions', titleField: 'label' },
  reminders: { table: 'reminders', json: [], bool: ['done'], search: ['text'], filters: [], dateField: 'dueAt', orderBy: 'done ASC, dueAt ASC', label: 'Reminder', route: 'command', titleField: 'text' },
  projects: { table: 'projects', json: ['resources', 'ideas', 'tags', 'links'], bool: [], search: ['name', 'summary', 'notes'], filters: ['status'], orderBy: 'createdAt ASC', label: 'Project', route: 'projects', titleField: 'name' },
  milestones: { table: 'milestones', json: [], bool: ['done'], search: ['title'], filters: ['projectId'], dateField: 'dueDate', orderBy: 'dueDate ASC', label: 'Milestone', route: 'projects', titleField: 'title' },
  knowledge: { table: 'knowledge', json: ['tags', 'links'], bool: [], search: ['title', 'body', 'url'], filters: ['kind'], orderBy: 'updatedAt DESC', label: 'Knowledge', route: 'knowledge', titleField: 'title' },
  flashcards: { table: 'flashcards', json: [], bool: [], search: ['front', 'back', 'deck'], filters: ['deck'], dateField: 'dueDate', orderBy: 'dueDate ASC', label: 'Flashcard', route: 'knowledge', titleField: 'front' },
  transactions: { table: 'transactions', json: [], bool: [], search: ['category', 'note'], filters: ['type', 'category'], dateField: 'date', orderBy: 'date DESC, createdAt DESC', label: 'Transaction', route: 'finance', titleField: 'category' },
  budgets: { table: 'budgets', json: [], bool: [], search: ['category'], filters: [], orderBy: 'category ASC', label: 'Budget', route: 'finance', titleField: 'category' },
  savingsGoals: { table: 'savings_goals', json: [], bool: [], search: ['name'], filters: [], orderBy: 'createdAt ASC', label: 'Savings goal', route: 'finance', titleField: 'name' },
  subscriptions: { table: 'subscriptions', json: [], bool: ['active'], search: ['name', 'category'], filters: [], orderBy: 'nextDate ASC', label: 'Subscription', route: 'finance', titleField: 'name' },
  memories: { table: 'memories', json: ['tags'], bool: [], search: ['title', 'description'], filters: ['kind'], dateField: 'date', orderBy: 'date ASC', files: ['photoId'], label: 'Memory', route: 'memories', titleField: 'title' },
  skills: { table: 'skills', json: ['evidence'], bool: [], search: ['name', 'branch', 'description'], filters: ['branch', 'parentId'], orderBy: 'branch ASC, createdAt ASC', label: 'Skill', route: 'evolution', titleField: 'name' },
  books: { table: 'books', json: [], bool: [], search: ['title', 'author'], filters: ['status'], orderBy: 'createdAt ASC', label: 'Book', route: 'evolution', titleField: 'title' },
  improvements: { table: 'improvements', json: [], bool: [], search: ['area', 'plan'], filters: ['status'], orderBy: 'createdAt ASC', label: 'Improvement area', route: 'evolution', titleField: 'area' },
  ideas: { table: 'ideas', json: ['links'], bool: [], search: ['title', 'body', 'board'], filters: ['board', 'kind'], orderBy: 'createdAt ASC', label: 'Idea', route: 'ideas', titleField: 'title' },
};

/* ---------------------------------------------------------------- singletons */

const listOf = (max = 30) => z.array(shortText(300).min(1)).max(max).default([]);

export const identitySchema = z.object({
  name: shortText(80).default('Architect'),
  title: shortText(120).default(''),
  biography: longText(10_000).default(''),
  personality: longText(4000).default(''),
  philosophy: longText(4000).default(''),
  vision: longText(4000).default(''),
  strengths: listOf(),
  weaknesses: listOf(),
  ambitions: listOf(),
  principles: listOf(),
  interests: listOf(),
  accomplishments: listOf(50),
});
export type Identity = z.output<typeof identitySchema>;

export const widgetIds = [
  'clock',
  'objectives',
  'deadlines',
  'stats',
  'journal',
  'habits',
  'projects',
  'reminders',
  'quick',
] as const;
export type WidgetId = (typeof widgetIds)[number];

export const visualModes = ['nexus', 'stealth', 'focus', 'hologram', 'zen'] as const;
export type VisualMode = (typeof visualModes)[number];

export const settingsSchema = z.object({
  mode: z.enum(visualModes).default('nexus'),
  accent: color.default('#22d3ee'),
  secondary: color.default('#a78bfa'),
  animation: z.enum(['off', 'subtle', 'full']).default('full'),
  performance: z.enum(['auto', 'high', 'low']).default('auto'),
  background: z.enum(['nebula', 'grid', 'void', 'aurora']).default('nebula'),
  lighting: z.number().min(0).max(1).default(0.7),
  font: z.enum(['space', 'inter', 'orbitron', 'mono']).default('space'),
  textScale: z.number().min(0.85).max(1.3).default(1),
  sound: z.boolean().default(true),
  volume: z.number().min(0).max(1).default(0.35),
  voiceReplies: z.boolean().default(false),
  voiceName: shortText(120).default(''),
  voiceRate: z.number().min(0.5).max(2).default(1),
  voicePitch: z.number().min(0).max(2).default(0.9),
  skipBoot: z.boolean().default(false),
  autoLockMinutes: z.number().int().min(1).max(240).default(15),
  vaultLockMinutes: z.number().int().min(1).max(60).default(5),
  clipboardClearSeconds: z.number().int().min(5).max(300).default(20),
  currency: z.string().regex(/^[A-Z]{3}$/).default('USD'),
  readingGoal: z.number().int().min(0).max(1000).default(12),
  widgets: z
    .array(z.object({ id: z.enum(widgetIds), visible: z.boolean() }))
    .max(widgetIds.length)
    .default(widgetIds.map((w) => ({ id: w, visible: true }))),
});
export type Settings = z.output<typeof settingsSchema>;

export const singletonSchemas = { identity: identitySchema, settings: settingsSchema } as const;
export type SingletonName = keyof typeof singletonSchemas;

/* ---------------------------------------------------------------- vault */

/** Only opaque ciphertext crosses the wire; the server never sees vault plaintext or keys. */
const b64 = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(2_000_000);
export const vaultSetupSchema = z.object({
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(310_000).max(10_000_000),
  salt: b64.max(64),
  verifierIv: b64.max(32),
  verifier: b64.max(512),
});
export type VaultMeta = z.output<typeof vaultSetupSchema>;
export const vaultItemSchema = z.object({ iv: b64.max(32), ciphertext: b64 });
export const vaultRekeySchema = z.object({
  meta: vaultSetupSchema,
  items: z.array(vaultItemSchema.extend({ id })).max(10_000),
});

/** Shape of decrypted vault items (client side only). */
export const vaultPlainSchema = z.object({
  type: z.enum(['note', 'recovery', 'account', 'document', 'credential', 'record']),
  title: shortText().min(1),
  fields: z.array(z.object({ label: shortText(80), value: longText(20_000), secret: z.boolean() })).max(50),
  notes: longText(50_000).default(''),
  tags: tags.default([]),
});
export type VaultPlain = z.output<typeof vaultPlainSchema>;

/* ---------------------------------------------------------------- auth */

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(1024),
});
export const passwordPolicy = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(1024)
  .refine((p) => new Set(p).size >= 6, 'Use a less repetitive password');
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: passwordPolicy,
});
export const backupPassphraseSchema = z.object({
  password: z.string().min(1).max(1024),
  passphrase: passwordPolicy,
});
