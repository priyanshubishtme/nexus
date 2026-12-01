import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Sparkles, Trash2, Pencil, Save, ImagePlus, X } from 'lucide-react';
import type { Entity, ResourceInput } from '@shared/schemas.ts';
import { data, useCollection } from '../lib/data.ts';
import { api } from '../lib/api.ts';
import { useApp } from '../lib/store.ts';
import { fmtDate, today } from '../lib/dates.ts';
import { Button, Chip, Empty, Field, Input, Modal, ModuleHeader, Panel, Select, TagInput, TextArea, Tabs, confirmAction } from '../components/ui.tsx';

type M = Entity<'memories'>;
type Draft = ResourceInput<'memories'> & { id?: string };
const KINDS = ['moment', 'achievement', 'experience', 'milestone', 'event'] as const;
const KIND_COLOR: Record<string, string> = { moment: '#9ec5ff', achievement: '#f5c451', experience: '#5fd3a5', milestone: '#ff8a5c', event: '#e58bd0' };
const IMG_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export default function MemoryUniverse() {
  const { items, loaded } = useCollection('memories');
  const [view, setView] = useState<'stars' | 'reel'>('stars');
  const [kind, setKind] = useState<string | null>(null);
  const [detail, setDetail] = useState<M | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const shown = useMemo(() => [...items].filter((m) => !kind || m.kind === kind).sort((a, b) => a.date.localeCompare(b.date)), [items, kind]);
  const current = detail ? items.find((i) => i.id === detail.id) ?? null : null;

  const newDraft = () => setDraft({ title: '', date: today(), kind: 'moment', description: '', photoId: null, tags: [], significance: 3 });
  const edit = (m: M) => {
    setDetail(null);
    setDraft({ id: m.id, title: m.title, date: m.date, kind: m.kind, description: m.description, photoId: m.photoId, tags: m.tags, significance: m.significance });
  };
  const del = async (m: M) => {
    if (!(await confirmAction(`Delete memory "${m.title}"?`, { danger: true, detail: 'Its photo will be removed too.' }))) return;
    await data.remove('memories', m.id);
    setDetail(null);
  };

  return (
    <div>
      <ModuleHeader
        code="08"
        title="Memory Universe"
        subtitle="Every moment that mattered, a star in your personal sky."
        actions={
          <Button variant="primary" onClick={newDraft}>
            <Plus size={15} /> Add memory
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <Tabs id="mem" tabs={[{ id: 'stars', label: 'Constellation' }, { id: 'reel', label: 'Cinematic' }] as const} value={view} onChange={setView} />
        <div className="flex flex-wrap gap-2 mb-5">
          <Chip active={!kind} onClick={() => setKind(null)}>All</Chip>
          {KINDS.map((k) => (
            <Chip key={k} color={KIND_COLOR[k]} active={kind === k} onClick={() => setKind(kind === k ? null : k)}>
              {k}
            </Chip>
          ))}
        </div>
      </div>
      {loaded && shown.length === 0 ? (
        <Panel>
          <Empty icon={<Sparkles size={20} />} title="Your sky is empty">
            <Button variant="primary" size="sm" onClick={newDraft} className="mt-2">
              <Plus size={14} /> Capture your first memory
            </Button>
          </Empty>
        </Panel>
      ) : view === 'stars' ? (
        <Constellation items={shown} onPick={setDetail} />
      ) : (
        <Reel items={shown} onPick={setDetail} />
      )}

      <Modal open={!!current} onClose={() => setDetail(null)} title={current?.title ?? ''} wide>
        {current && (
          <div className="grid gap-4">
            {current.photoId && <img src={`/api/files/${current.photoId}`} alt={current.title} className="w-full max-h-[50vh] object-contain rounded-xl bg-black/30" />}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-mono text-dim">{fmtDate(current.date, { year: 'numeric', month: 'long', day: 'numeric' })}</span>
              <Chip color={KIND_COLOR[current.kind]}>{current.kind}</Chip>
              <span className="text-accent" aria-label={`Significance ${current.significance} of 5`}>{'★'.repeat(current.significance)}<span className="text-dim">{'★'.repeat(5 - current.significance)}</span></span>
            </div>
            {current.description && <p className="text-silver whitespace-pre-wrap">{current.description}</p>}
            {current.tags.length > 0 && <div className="flex flex-wrap gap-2">{current.tags.map((t) => <Chip key={t}>#{t}</Chip>)}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="danger" onClick={() => void del(current)}><Trash2 size={14} /> Delete</Button>
              <Button variant="primary" onClick={() => edit(current)}><Pencil size={14} /> Edit</Button>
            </div>
          </div>
        )}
      </Modal>
      <Editor draft={draft} setDraft={setDraft} />
    </div>
  );
}

function Constellation({ items, onPick }: { items: M[]; onPick: (m: M) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const W = 1000;
  const H = 520;
  const bg = useMemo(() => Array.from({ length: 140 }, (_, i) => ({ x: hash('x' + i) * W, y: hash('y' + i) * H, r: hash('r' + i) * 1.2 + 0.2, o: hash('o' + i) * 0.5 + 0.1 })), []);
  const pts = useMemo(() => {
    if (!items.length) return [];
    const t0 = Date.parse(items[0].date);
    const t1 = Date.parse(items[items.length - 1].date);
    const span = Math.max(1, t1 - t0);
    return items.map((m) => ({
      m,
      x: items.length === 1 ? W / 2 : 60 + ((Date.parse(m.date) - t0) / span) * (W - 120),
      y: 60 + hash(m.id) * (H - 120),
      r: 3 + m.significance * 2.2,
      c: KIND_COLOR[m.kind],
    }));
  }, [items]);
  const hov = pts.find((p) => p.m.id === hover);
  const years = [...new Set(items.map((m) => m.date.slice(0, 4)))];
  return (
    <Panel className="p-0 overflow-hidden">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Memory constellation">
          <defs>
            <radialGradient id="nx-mem-glow">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
          </defs>
          {bg.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} />)}
          {pts.slice(1).map((p, i) => (
            <motion.line key={p.m.id + 'l'} x1={pts[i].x} y1={pts[i].y} x2={p.x} y2={p.y} stroke="var(--nx-accent)" strokeOpacity={0.25} strokeWidth={1}
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, delay: i * 0.05 }} />
          ))}
          {pts.map((p, i) => (
            <motion.g key={p.m.id} initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.04, type: 'spring' }}
              style={{ transformOrigin: `${p.x}px ${p.y}px`, cursor: 'pointer' }}
              onMouseEnter={() => setHover(p.m.id)} onMouseLeave={() => setHover(null)} onClick={() => onPick(p.m)}
              tabIndex={0} role="button" aria-label={`${p.m.title}, ${p.m.date}`}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPick(p.m)} onFocus={() => setHover(p.m.id)} onBlur={() => setHover(null)}>
              <circle cx={p.x} cy={p.y} r={p.r * 3} fill={p.c} opacity={hover === p.m.id ? 0.35 : 0.12} />
              <circle cx={p.x} cy={p.y} r={p.r} fill={p.c} />
              <circle cx={p.x} cy={p.y} r={p.r * 0.45} fill="url(#nx-mem-glow)" />
            </motion.g>
          ))}
        </svg>
        {hov && (
          <div className="pointer-events-none absolute glass rounded-lg px-3 py-2 text-xs -translate-x-1/2 -translate-y-full"
            style={{ left: `${(hov.x / W) * 100}%`, top: `calc(${(hov.y / H) * 100}% - ${hov.r + 8}px)` }}>
            <div className="text-white whitespace-nowrap">{hov.m.title}</div>
            <div className="text-dim font-mono">{fmtDate(hov.m.date, { year: 'numeric', month: 'short', day: 'numeric' })}</div>
          </div>
        )}
      </div>
      {years.length > 0 && (
        <div className="flex justify-between px-6 py-2 text-[10px] font-mono text-dim border-t border-white/5">
          <span>{years[0]}</span>
          <span>{items.length} memories</span>
          <span>{years[years.length - 1]}</span>
        </div>
      )}
    </Panel>
  );
}

function Reel({ items, onPick }: { items: M[]; onPick: (m: M) => void }) {
  const byYear = useMemo(() => {
    const g = new Map<string, M[]>();
    for (const m of items) g.set(m.date.slice(0, 4), [...(g.get(m.date.slice(0, 4)) ?? []), m]);
    return [...g];
  }, [items]);
  return (
    <div className="grid gap-6">
      {byYear.map(([year, ms]) => (
        <section key={year}>
          <h2 className="font-display text-3xl tracking-[0.2em] text-white/80 mb-3">{year}</h2>
          <div className="flex gap-4 overflow-x-auto pb-3 snap-x">
            {ms.map((m, i) => (
              <motion.button
                key={m.id}
                type="button"
                onClick={() => onPick(m)}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05 }}
                whileHover={{ y: -4 }}
                className="pod snap-start shrink-0 w-64 text-left overflow-hidden"
              >
                <div className="h-36 bg-black/30 relative" style={{ background: m.photoId ? undefined : `radial-gradient(circle at 30% 30%, ${KIND_COLOR[m.kind]}55, transparent 70%)` }}>
                  {m.photoId && <img src={`/api/files/${m.photoId}`} alt="" loading="lazy" className="w-full h-full object-cover" />}
                  <span className="absolute top-2 right-2 text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full bg-black/50" style={{ color: KIND_COLOR[m.kind] }}>{m.kind}</span>
                </div>
                <div className="p-3">
                  <div className="font-mono text-[11px] text-dim">{fmtDate(m.date)}</div>
                  <div className="text-white truncate">{m.title}</div>
                  <p className="text-xs text-mist line-clamp-2">{m.description}</p>
                </div>
              </motion.button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Editor({ draft, setDraft }: { draft: Draft | null; setDraft: (d: Draft | null) => void }) {
  const toast = useApp((s) => s.toast);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setRemovePhoto(false);
    setDraft(null);
  };
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!IMG_TYPES.includes(f.type)) return toast('Use a PNG, JPEG, WebP or GIF image', 'error');
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setRemovePhoto(false);
  };
  const submit = async () => {
    if (!draft || !draft.title.trim()) return;
    setBusy(true);
    try {
      const old = draft.photoId ?? null;
      let photoId = removePhoto ? null : old;
      if (file) photoId = (await api<{ id: string }>('POST', '/files', undefined, { raw: file })).id;
      const { id, ...body } = draft;
      const input = { ...body, photoId };
      if (id) await data.update('memories', id, input);
      else await data.create('memories', input);
      if (old && old !== photoId) await api('DELETE', `/files/${old}`).catch(() => undefined);
      close();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const img = preview ?? (!removePhoto && draft?.photoId ? `/api/files/${draft.photoId}` : null);
  return (
    <Modal open={!!draft} onClose={close} title={draft?.id ? 'Edit memory' : 'New memory'} wide>
      {draft && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
            <div className="grid gap-4">
              <Field label="Title">
                <Input autoFocus required maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </Field>
              <div className="grid gap-4 grid-cols-2">
                <Field label="Date">
                  <Input type="date" required value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
                </Field>
                <Field label="Kind">
                  <Select options={KINDS} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Draft['kind'] })} />
                </Field>
              </div>
              <Field label={`Significance · ${draft.significance ?? 3}`}>
                <input type="range" min={1} max={5} value={draft.significance ?? 3} onChange={(e) => setDraft({ ...draft, significance: +e.target.value })} className="w-full accent-[var(--nx-accent)]" />
              </Field>
            </div>
            <Field label="Photo">
              <div className="relative aspect-square rounded-xl border border-dashed border-white/15 overflow-hidden grid place-items-center bg-black/20">
                {img ? <img src={img} alt="Memory photo preview" className="w-full h-full object-cover" /> : <ImagePlus className="text-dim" />}
                <label className="absolute inset-0 cursor-pointer" aria-label="Choose photo">
                  <input type="file" accept={IMG_TYPES.join(',')} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
                </label>
                {img && (
                  <button type="button" aria-label="Remove photo" className="absolute top-1 right-1 size-7 grid place-items-center rounded-full bg-black/60 text-white"
                    onClick={() => { if (preview) URL.revokeObjectURL(preview); setFile(null); setPreview(null); setRemovePhoto(true); }}>
                    <X size={14} />
                  </button>
                )}
              </div>
            </Field>
          </div>
          <Field label="Description">
            <TextArea rows={4} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </Field>
          <Field label="Tags">
            <TagInput value={draft.tags ?? []} onChange={(tags) => setDraft({ ...draft, tags })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={busy || !draft.title.trim()}>
              <Save size={14} /> {busy ? 'Saving…' : 'Save memory'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

