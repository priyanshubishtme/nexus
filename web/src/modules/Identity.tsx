import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Save, Trash2, Fingerprint, Check } from 'lucide-react';
import type { Entity, Identity as IdentityT, ResourceInput } from '@shared/schemas.ts';
import { get, put } from '../lib/api.ts';
import { data, useCollection } from '../lib/data.ts';
import { useApp } from '../lib/store.ts';
import { fmtDate, today } from '../lib/dates.ts';
import { Button, Chip, Empty, Field, Input, ListEditor, Modal, ModuleHeader, Panel, Select, TextArea, confirmAction } from '../components/ui.tsx';

const CATS = ['origin', 'education', 'career', 'personal', 'breakthrough', 'vision'] as const;
const CAT_COLOR: Record<string, string> = { origin: '#9085e9', education: '#3987e5', career: '#c98500', personal: '#199e70', breakthrough: '#d95926', vision: '#d55181' };
const TEXTS = [
  ['biography', 'Biography'],
  ['personality', 'Personality'],
  ['philosophy', 'Philosophy'],
  ['vision', 'Vision'],
] as const;
const LISTS = [
  ['strengths', 'Strengths'],
  ['weaknesses', 'Weaknesses'],
  ['ambitions', 'Ambitions'],
  ['principles', 'Principles'],
  ['interests', 'Interests'],
  ['accomplishments', 'Accomplishments'],
] as const;

type TL = Entity<'timeline'>;
type Draft = ResourceInput<'timeline'> & { id?: string };

export default function Identity() {
  const toast = useApp((s) => s.toast);
  const [ident, setIdent] = useState<IdentityT | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    get<IdentityT>('/s/identity').then(setIdent).catch((e: Error) => toast(e.message, 'error'));
  }, [toast]);

  const save = async (v: IdentityT | null = ident) => {
    if (!v) return;
    window.clearTimeout(timer.current);
    setSaving(true);
    try {
      setIdent(await put<IdentityT>('/s/identity', v));
      setDirty(false);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const set = <K extends keyof IdentityT>(k: K, val: IdentityT[K]) => {
    if (!ident) return;
    const next = { ...ident, [k]: val };
    setIdent(next);
    setDirty(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(next), 1500);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div>
      <ModuleHeader
        code="01"
        title="Identity Core"
        subtitle="Who you are, what you stand for, and the path that shaped you."
        actions={
          <Button variant="primary" onClick={() => void save()} disabled={!ident || saving || !dirty}>
            {dirty ? <Save size={15} /> : <Check size={15} />} {saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}
          </Button>
        }
      />
      {!ident ? (
        <Panel>
          <Empty icon={<Fingerprint size={20} />} title="Loading identity…" />
        </Panel>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <Panel title="Profile">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name">
                <Input value={ident.name} maxLength={80} onChange={(e) => set('name', e.target.value)} />
              </Field>
              <Field label="Title">
                <Input value={ident.title} maxLength={120} onChange={(e) => set('title', e.target.value)} placeholder="Builder, explorer…" />
              </Field>
            </div>
            <div className="grid gap-4 mt-4">
              {TEXTS.map(([k, label]) => (
                <Field key={k} label={label}>
                  <TextArea rows={k === 'biography' ? 6 : 3} value={ident[k]} onChange={(e) => set(k, e.target.value)} />
                </Field>
              ))}
            </div>
          </Panel>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 content-start">
            {LISTS.map(([k, label]) => (
              <Panel key={k} alt title={label}>
                <ListEditor value={ident[k]} onChange={(v) => set(k, v)} placeholder={`Add ${label.toLowerCase().replace(/s$/, '')}…`} />
              </Panel>
            ))}
          </div>
        </div>
      )}
      <Timeline />
    </div>
  );
}

function Timeline() {
  const { items, loaded } = useCollection('timeline');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date)).filter((i) => !filter || i.category === filter);

  const submit = async () => {
    if (!draft || !draft.title?.trim()) return;
    const { id, ...body } = draft;
    if (id) await data.update('timeline', id, body);
    else await data.create('timeline', body);
    setDraft(null);
  };
  const del = async (t: { id?: string; title: string }) => {
    if (!t.id || !(await confirmAction(`Delete "${t.title}"?`, { danger: true }))) return;
    await data.remove('timeline', t.id);
    setDraft(null);
  };
  const open = (t: TL) => setDraft({ id: t.id, date: t.date, title: t.title, description: t.description, category: t.category });

  return (
    <Panel
      className="mt-6"
      title="Life Timeline"
      action={
        <Button size="sm" variant="primary" onClick={() => setDraft({ date: today(), title: '', description: '', category: 'personal' })}>
          <Plus size={14} /> Add event
        </Button>
      }
    >
      <div className="flex flex-wrap gap-2 mb-5">
        <Chip active={!filter} onClick={() => setFilter(null)}>All</Chip>
        {CATS.map((c) => (
          <Chip key={c} active={filter === c} color={CAT_COLOR[c]} onClick={() => setFilter(filter === c ? null : c)}>
            {c}
          </Chip>
        ))}
      </div>
      {loaded && sorted.length === 0 ? (
        <Empty title="No timeline events yet">Add your origin, breakthroughs and milestones.</Empty>
      ) : (
        <ol className="relative ml-3 md:ml-0">
          <span className="absolute left-0 md:left-1/2 top-0 bottom-0 w-px bg-gradient-to-b from-accent/60 via-accent/20 to-transparent" aria-hidden />
          {sorted.map((t, i) => {
            const right = i % 2 === 0;
            return (
              <motion.li
                key={t.id}
                initial={{ opacity: 0, x: right ? 30 : -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className={`relative pl-6 md:pl-0 mb-6 md:w-1/2 ${right ? 'md:ml-auto md:pl-8' : 'md:pr-8 md:text-right'}`}
              >
                <span
                  className={`absolute top-2 size-3 rounded-full ring-4 ring-black/40 -left-1.5 ${right ? 'md:-left-1.5' : 'md:left-auto md:-right-1.5'}`}
                  style={{ background: CAT_COLOR[t.category], boxShadow: `0 0 12px ${CAT_COLOR[t.category]}` }}
                />
                <button type="button" onClick={() => open(t)} className="w-full text-left md:text-inherit rounded-xl p-3 hover:bg-white/5 transition-colors" style={{ textAlign: 'inherit' }}>
                  <div className="font-mono text-[11px] text-dim">{fmtDate(t.date, { year: 'numeric', month: 'short', day: 'numeric' })}</div>
                  <div className="font-display text-white tracking-wide">{t.title}</div>
                  {t.description && <p className="text-sm text-mist line-clamp-2 mt-1">{t.description}</p>}
                  <span className="inline-block mt-2 text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full border" style={{ color: CAT_COLOR[t.category], borderColor: CAT_COLOR[t.category] + '66' }}>
                    {t.category}
                  </span>
                </button>
              </motion.li>
            );
          })}
        </ol>
      )}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit event' : 'New event'}>
        {draft && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Field label="Title">
              <Input autoFocus required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date">
                <Input type="date" required value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
              </Field>
              <Field label="Category">
                <Select options={CATS} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Draft['category'] })} />
              </Field>
            </div>
            <Field label="Description">
              <TextArea rows={4} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </Field>
            <div className="flex justify-between gap-2">
              {draft.id ? (
                <Button variant="danger" onClick={() => void del(draft)}>
                  <Trash2 size={14} /> Delete
                </Button>
              ) : (
                <span />
              )}
              <Button variant="primary" type="submit" disabled={!draft.title.trim()}>
                <Save size={14} /> Save
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Panel>
  );
}
