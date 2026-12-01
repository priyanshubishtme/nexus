import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { ChevronLeft, ChevronRight, Mic, MicOff, Plus, Save, Search, Trash2, Lock, BookOpen } from 'lucide-react';
import type { Entity, ResourceInput } from '@shared/schemas.ts';
import { data, useCollection } from '../lib/data.ts';
import { useApp } from '../lib/store.ts';
import { daysInMonth, fmtDate, monthKey, today, ymd } from '../lib/dates.ts';
import { moodAverage } from '../lib/stats.ts';
import { listen, speechSupported, type Listening } from '../lib/speech.ts';
import { Button, Chip, Empty, Field, Input, ModuleHeader, Panel, Select, TagInput, Tabs, confirmAction, cx } from '../components/ui.tsx';
import { LineChart, BarChart } from '../components/charts.tsx';
import RichEditor, { type RichDoc } from '../components/RichEditor.tsx';

type J = Entity<'journal'>;
type Draft = ResourceInput<'journal'> & { id?: string };
const KINDS = ['journal', 'reflection', 'gratitude', 'thought', 'lesson'] as const;
const MOOD_COLOR = ['', '#e66767', '#d95926', '#c98500', '#3987e5', '#199e70'];
const MOOD_LABEL = ['', 'Low', 'Uneasy', 'Steady', 'Good', 'Radiant'];
const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const blank = (date: string): Draft => ({ entryDate: date, kind: 'journal', title: '', content: { type: 'doc', content: [] }, text: '', mood: null, tags: [], category: '', private: false });
const toDraft = (e: J): Draft => ({ id: e.id, entryDate: e.entryDate, kind: e.kind, title: e.title, content: e.content, text: e.text, mood: e.mood, tags: e.tags, category: e.category, private: e.private });

export default function MindArchive() {
  const params = useApp((s) => s.route.params);
  const toast = useApp((s) => s.toast);
  const { items, loaded } = useCollection('journal');
  const [tab, setTab] = useState<'write' | 'search' | 'summaries'>('write');
  const [date, setDate] = useState(params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : today());
  const [month, setMonth] = useState(monthKey(date));
  const [draft, setDraft] = useState<Draft>(blank(date));
  const [dirty, setDirty] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  const [mic, setMic] = useState<Listening | null>(null);

  const byDate = useMemo(() => {
    const m = new Map<string, J[]>();
    for (const e of items) m.set(e.entryDate, [...(m.get(e.entryDate) ?? []), e]);
    return m;
  }, [items]);

  const openDraft = (d: Draft) => {
    setDraft(d);
    setDirty(false);
    setEditorKey((k) => k + 1);
  };

  // Route params: ?entry=id or ?date=YYYY-MM-DD
  const handled = useRef('');
  useEffect(() => {
    if (!loaded) return;
    const sig = `${params.entry ?? ''}|${params.date ?? ''}`;
    if (handled.current === sig) return;
    handled.current = sig;
    const byId = params.entry && items.find((e) => e.id === params.entry);
    if (byId) {
      setDate(byId.entryDate);
      setMonth(monthKey(byId.entryDate));
      openDraft(toDraft(byId));
      setTab('write');
      return;
    }
    const d = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : date;
    selectDay(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, params.entry, params.date]);

  const selectDay = (d: string) => {
    setDate(d);
    setMonth(monthKey(d));
    const existing = byDate.get(d)?.[0];
    openDraft(existing ? toDraft(existing) : blank(d));
  };

  const patchDraft = (p: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...p }));
    setDirty(true);
  };

  const save = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { id, ...body } = draft;
      const saved = id ? await data.update('journal', id, body) : await data.create('journal', body);
      setDraft((d) => ({ ...d, id: saved.id }));
      setDirty(false);
      toast('Entry saved', 'ok');
    } catch {
      /* toast already shown */
    } finally {
      setSaving(false);
    }
  }, [draft, saving, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (tab === 'write') void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, tab]);

  const remove = async () => {
    if (!draft.id || !(await confirmAction('Delete this entry?', { danger: true, detail: 'This cannot be undone.' }))) return;
    await data.remove('journal', draft.id);
    openDraft(blank(date));
  };

  const toggleMic = () => {
    if (mic) {
      mic.stop();
      setMic(null);
      return;
    }
    const l = listen({
      continuous: true,
      onText: (text, final) => {
        if (final && text.trim()) editorRef.current?.chain().focus('end').insertContent(' ' + text.trim()).run();
      },
      onEnd: () => setMic(null),
      onError: (m) => {
        toast(m, 'error');
        setMic(null);
      },
    });
    setMic(l);
  };
  useEffect(() => () => mic?.stop(), [mic]);

  const onReady = useCallback((ed: Editor) => {
    editorRef.current = ed;
  }, []);

  const dayEntries = byDate.get(date) ?? [];
  const openEntry = (e: J) => {
    setTab('write');
    setDate(e.entryDate);
    setMonth(monthKey(e.entryDate));
    openDraft(toDraft(e));
  };

  return (
    <div>
      <ModuleHeader
        code="02"
        title="Mind Archive"
        subtitle="A quiet place for thoughts, reflections, gratitude and lessons."
        actions={
          <Button variant="ghost" onClick={() => { setTab('write'); selectDay(today()); }}>
            <BookOpen size={15} /> Today
          </Button>
        }
      />
      <Tabs id="mind" tabs={[{ id: 'write', label: 'Write' }, { id: 'search', label: 'Search' }, { id: 'summaries', label: 'Summaries' }] as const} value={tab} onChange={setTab} />

      {tab === 'write' && (
        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          <div className="grid gap-5 content-start">
            <Calendar month={month} setMonth={setMonth} selected={date} byDate={byDate} onPick={selectDay} />
            <Panel alt title={fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })} action={
              <Button size="sm" variant="subtle" onClick={() => openDraft(blank(date))} aria-label="New entry for this day"><Plus size={14} /></Button>
            }>
              {dayEntries.length === 0 ? (
                <p className="text-sm text-dim">No entries yet. Start writing to create one.</p>
              ) : (
                <ul className="grid gap-1">
                  {dayEntries.map((e) => (
                    <li key={e.id}>
                      <button type="button" onClick={() => openDraft(toDraft(e))} className={cx('w-full text-left px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition-colors', draft.id === e.id ? 'bg-accent/15 text-white' : 'text-silver hover:bg-white/5')}>
                        <span className="size-2 rounded-full shrink-0" style={{ background: e.mood ? MOOD_COLOR[e.mood] : '#555' }} />
                        <span className="truncate flex-1">{e.title || e.text.slice(0, 40) || 'Untitled'}</span>
                        <span className="text-[10px] uppercase text-dim">{e.kind}</span>
                        {e.private && <Lock size={11} className="text-dim" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <input
                value={draft.title}
                maxLength={200}
                onChange={(e) => patchDraft({ title: e.target.value })}
                placeholder="Untitled entry"
                aria-label="Title"
                className="flex-1 min-w-[180px] bg-transparent font-display text-xl tracking-wide text-white placeholder:text-dim outline-none"
              />
              {speechSupported() && (
                <Button size="sm" variant={mic ? 'primary' : 'ghost'} onClick={toggleMic} aria-label={mic ? 'Stop dictation' : 'Dictate'}>
                  {mic ? <MicOff size={14} /> : <Mic size={14} />} {mic ? 'Listening…' : 'Dictate'}
                </Button>
              )}
              {draft.id && (
                <Button size="sm" variant="danger" onClick={() => void remove()} aria-label="Delete entry">
                  <Trash2 size={14} />
                </Button>
              )}
              <Button size="sm" variant="primary" onClick={() => void save()} disabled={saving || (!dirty && !!draft.id)} title="Save (Ctrl+S)">
                <Save size={14} /> {saving ? 'Saving…' : dirty || !draft.id ? 'Save' : 'Saved'}
              </Button>
            </div>
            <RichEditor
              key={editorKey}
              value={draft.content as RichDoc}
              onChange={(doc, text) => patchDraft({ content: doc, text })}
              placeholder="What is on your mind?"
              onReady={onReady}
            />
            <div className="grid gap-4 mt-6 pt-4 border-t border-white/5 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Kind">
                <Select options={KINDS} value={draft.kind} onChange={(e) => patchDraft({ kind: e.target.value as Draft['kind'] })} />
              </Field>
              <Field label="Date">
                <Input type="date" value={draft.entryDate} onChange={(e) => e.target.value && patchDraft({ entryDate: e.target.value })} />
              </Field>
              <Field label="Category">
                <Input value={draft.category} maxLength={60} onChange={(e) => patchDraft({ category: e.target.value })} placeholder="e.g. work" />
              </Field>
              <Field label="Private">
                <label className="flex items-center gap-2 text-sm text-silver h-9 cursor-pointer">
                  <input type="checkbox" checked={!!draft.private} onChange={(e) => patchDraft({ private: e.target.checked })} className="accent-[var(--nx-accent)]" />
                  <Lock size={13} /> Hide from search
                </label>
              </Field>
            </div>
            <div className="grid gap-4 mt-4 sm:grid-cols-2">
              <Field label={`Mood${draft.mood ? ` · ${MOOD_LABEL[draft.mood]}` : ''}`}>
                <div className="flex gap-2" role="radiogroup" aria-label="Mood">
                  {[1, 2, 3, 4, 5].map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={draft.mood === m}
                      aria-label={MOOD_LABEL[m]}
                      onClick={() => patchDraft({ mood: draft.mood === m ? null : m })}
                      className={cx('size-9 rounded-full border text-sm transition-all', draft.mood === m ? 'scale-110 text-white' : 'text-mist border-white/10 hover:border-white/30')}
                      style={draft.mood === m ? { background: MOOD_COLOR[m] + '33', borderColor: MOOD_COLOR[m] } : undefined}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Tags">
                <TagInput value={draft.tags ?? []} onChange={(tags) => patchDraft({ tags })} />
              </Field>
            </div>
          </Panel>
        </div>
      )}

      {tab === 'search' && <SearchView items={items} onOpen={openEntry} />}
      {tab === 'summaries' && <Summaries items={items} onOpen={openEntry} />}
    </div>
  );
}

function Calendar({ month, setMonth, selected, byDate, onPick }: { month: string; setMonth: (m: string) => void; selected: string; byDate: Map<string, J[]>; onPick: (d: string) => void }) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const n = daysInMonth(y, m - 1);
  const shift = (k: number) => setMonth(monthKey(ymd(new Date(y, m - 1 + k, 1))));
  const t = today();
  return (
    <Panel>
      <div className="flex items-center justify-between mb-3">
        <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="p-1.5 rounded-full text-mist hover:text-white hover:bg-white/5"><ChevronLeft size={16} /></button>
        <div className="font-display text-sm tracking-widest text-white">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }).toUpperCase()}</div>
        <button type="button" aria-label="Next month" onClick={() => shift(1)} className="p-1.5 rounded-full text-mist hover:text-white hover:bg-white/5"><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEK.map((d, i) => <div key={i} className="text-[10px] text-dim py-1">{d}</div>)}
        {Array.from({ length: offset }, (_, i) => <div key={'o' + i} />)}
        {Array.from({ length: n }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, '0')}`;
          const es = byDate.get(d) ?? [];
          const avg = moodAverage(es);
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              aria-label={`${d}${es.length ? `, ${es.length} entries` : ''}`}
              className={cx('relative aspect-square rounded-lg text-xs transition-colors', d === selected ? 'bg-accent/25 text-white' : d === t ? 'text-accent' : 'text-silver hover:bg-white/5')}
            >
              {i + 1}
              {es.length > 0 && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 size-1.5 rounded-full" style={{ background: avg ? MOOD_COLOR[Math.round(avg)] : 'var(--nx-accent)' }} />}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

function SearchView({ items, onOpen }: { items: J[]; onOpen: (e: J) => void }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [tag, setTag] = useState('');
  const allTags = useMemo(() => [...new Set(items.flatMap((e) => e.tags))].sort(), [items]);
  const ql = q.trim().toLowerCase();
  const res = items
    .filter((e) => (!kind || e.kind === kind) && (!tag || e.tags.includes(tag)) && (!ql || `${e.title} ${e.text} ${e.category}`.toLowerCase().includes(ql)))
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  return (
    <Panel>
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search entries…" className="pl-9" aria-label="Search entries" />
        </div>
        <div className="w-44"><Select options={[{ value: '', label: 'All kinds' }, ...KINDS]} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind filter" /></div>
      </div>
      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {allTags.map((t) => <Chip key={t} active={tag === t} onClick={() => setTag(tag === t ? '' : t)}>#{t}</Chip>)}
        </div>
      )}
      {res.length === 0 ? (
        <Empty title="No matching entries" />
      ) : (
        <ul className="grid gap-2">
          {res.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => onOpen(e)} className="w-full text-left p-3 rounded-xl hover:bg-white/5 border border-white/5 transition-colors">
                <div className="flex items-center gap-2 text-xs text-dim">
                  <span className="size-2 rounded-full" style={{ background: e.mood ? MOOD_COLOR[e.mood] : '#555' }} />
                  {fmtDate(e.entryDate, { year: 'numeric', month: 'short', day: 'numeric' })} · {e.kind}
                  {e.private && <Lock size={11} />}
                </div>
                <div className="text-white mt-1">{e.title || 'Untitled'}</div>
                <p className="text-sm text-mist line-clamp-2">{e.text}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Summaries({ items, onOpen }: { items: J[]; onOpen: (e: J) => void }) {
  const [mode, setMode] = useState<'month' | 'year'>('month');
  const [ref, setRef] = useState(today().slice(0, 7));
  const year = ref.slice(0, 4);
  const [y, m] = ref.split('-').map(Number);
  const scope = items.filter((e) => (mode === 'month' ? e.entryDate.startsWith(ref) : e.entryDate.startsWith(year)));
  const avg = moodAverage(scope);
  const tagCounts = new Map<string, number>();
  scope.forEach((e) => e.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)));
  const topTags = [...tagCounts].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const lessons = scope.filter((e) => e.kind === 'lesson');
  const gratitude = scope.filter((e) => e.kind === 'gratitude').length;
  const series =
    mode === 'month'
      ? Array.from({ length: daysInMonth(y, m - 1) }, (_, i) => {
          const d = `${ref}-${String(i + 1).padStart(2, '0')}`;
          return { label: String(i + 1), value: moodAverage(scope.filter((e) => e.entryDate === d)) };
        })
      : Array.from({ length: 12 }, (_, i) => {
          const k = `${year}-${String(i + 1).padStart(2, '0')}`;
          return { label: new Date(+year, i, 1).toLocaleDateString(undefined, { month: 'short' }), value: moodAverage(scope.filter((e) => e.entryDate.startsWith(k))) };
        });
  const shift = (k: number) => setRef(mode === 'month' ? monthKey(ymd(new Date(y, m - 1 + k, 1))) : `${+year + k}-${String(m).padStart(2, '0')}`);
  const label = mode === 'month' ? new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : year;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Chip active={mode === 'month'} onClick={() => setMode('month')}>Monthly</Chip>
        <Chip active={mode === 'year'} onClick={() => setMode('year')}>Yearly</Chip>
        <div className="flex items-center gap-2 ml-auto">
          <button type="button" aria-label="Previous" onClick={() => shift(-1)} className="p-1.5 rounded-full text-mist hover:text-white hover:bg-white/5"><ChevronLeft size={16} /></button>
          <span className="font-display tracking-widest text-white text-sm min-w-[140px] text-center">{label.toUpperCase()}</span>
          <button type="button" aria-label="Next" onClick={() => shift(1)} className="p-1.5 rounded-full text-mist hover:text-white hover:bg-white/5"><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
        {[
          ['Entries', String(scope.length)],
          ['Avg mood', avg ? avg.toFixed(1) : '—'],
          ['Gratitude', String(gratitude)],
          ['Lessons', String(lessons.length)],
        ].map(([k, v]) => (
          <Panel key={k} alt>
            <div className="text-[11px] uppercase tracking-widest text-dim">{k}</div>
            <div className="font-display text-2xl text-white mt-1">{v}</div>
          </Panel>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <Panel title="Mood trend">
          <LineChart data={series} min={1} max={5} label={`Mood ${label}`} />
        </Panel>
        <Panel title="Top tags">
          {topTags.length ? <BarChart data={topTags.map(([t, n]) => ({ label: t, value: n }))} label="Top tags" /> : <p className="text-sm text-dim">No tags in this period.</p>}
        </Panel>
      </div>
      <Panel title="Lessons learned">
        {lessons.length === 0 ? (
          <p className="text-sm text-dim">No lessons recorded in this period.</p>
        ) : (
          <ul className="grid gap-2">
            {lessons.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => onOpen(e)} className="text-left w-full p-2 rounded-lg hover:bg-white/5">
                  <span className="text-xs text-dim font-mono mr-2">{fmtDate(e.entryDate)}</span>
                  <span className="text-silver">{e.title || e.text.slice(0, 120) || 'Untitled'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
