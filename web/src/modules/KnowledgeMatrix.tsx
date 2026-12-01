import { useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { Entity, ResourceInput } from '@shared/schemas.ts';
import { data, useCollection } from '../lib/data.ts';
import { navigate, useApp, useLowPerf } from '../lib/store.ts';
import { layout } from '../lib/graph.ts';
import { schedule, type Grade } from '../lib/srs.ts';
import { fmtDate, today } from '../lib/dates.ts';
import { Button, Chip, Empty, Field, Input, Modal, ModuleHeader, Panel, Select, Tabs, TagInput, TextArea, confirmAction } from '../components/ui.tsx';

const KINDS = ['note', 'concept', 'paper', 'resource', 'book', 'snippet', 'discovery'] as const;
const KIND_COLOR: Record<string, string> = { note: '#3987e5', concept: '#9085e9', paper: '#d95926', resource: '#199e70', book: '#c98500', snippet: '#d55181', discovery: '#22d3ee' };
type K = Entity<'knowledge'>;
type KDraft = ResourceInput<'knowledge'> & { id?: string };
type CDraft = ResourceInput<'flashcards'> & { id?: string };
type Tab = 'graph' | 'library' | 'cards';

const setParam = (p: Record<string, string>) => {
  const cur = useApp.getState().route.params;
  const next = { ...cur, ...p };
  for (const k of Object.keys(next)) if (!next[k]) delete next[k];
  navigate('knowledge', next);
};

export default function KnowledgeMatrix() {
  const params = useApp((s) => s.route.params);
  const tab = (['graph', 'library', 'cards'].includes(params.tab) ? params.tab : 'graph') as Tab;
  const { items } = useCollection('knowledge');
  const [draft, setDraft] = useState<KDraft | null>(null);
  const selected = items.find((i) => i.id === params.id) ?? null;

  return (
    <div>
      <ModuleHeader
        code="06"
        title="Knowledge Matrix"
        subtitle={`${items.length} nodes in your second brain`}
        actions={
          <Button variant="primary" onClick={() => setDraft({ title: '', kind: 'note', body: '', url: '', language: '', tags: [], links: [] })}>
            <Plus size={14} /> New item
          </Button>
        }
      />
      <Tabs tabs={[{ id: 'graph', label: 'Graph' }, { id: 'library', label: 'Library' }, { id: 'cards', label: 'Flashcards' }] as const} value={tab} onChange={(t) => setParam({ tab: t })} />
      {tab === 'graph' && <GraphView items={items} selected={selected} onEdit={(k) => setDraft({ ...k })} />}
      {tab === 'library' && <Library items={items} selected={selected} onEdit={(k) => setDraft({ ...k })} />}
      {tab === 'cards' && <Cards />}
      {draft && <KEditor draft={draft} items={items} onClose={() => setDraft(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------ graph */

function GraphView({ items, selected, onEdit }: { items: K[]; selected: K | null; onEdit: (k: K) => void }) {
  const low = useLowPerf();
  const [hover, setHover] = useState<string | null>(null);
  const edges = useMemo(() => {
    const ids = new Set(items.map((i) => i.id));
    const seen = new Set<string>();
    const out: [string, string][] = [];
    for (const i of items)
      for (const l of i.links) {
        const key = i.id < l ? i.id + '|' + l : l + '|' + i.id;
        if (ids.has(l) && l !== i.id && !seen.has(key)) {
          seen.add(key);
          out.push([i.id, l]);
        }
      }
    return out;
  }, [items]);
  const pos = useMemo(() => layout(items.map((i) => i.id), edges, { dims: 3 }), [items, edges]);
  const focus = hover ?? selected?.id ?? null;
  const near = useMemo(() => {
    const s = new Set<string>();
    if (focus) {
      s.add(focus);
      for (const [a, b] of edges) if (a === focus) s.add(b);
      else if (b === focus) s.add(a);
    }
    return s;
  }, [focus, edges]);
  const select = (id: string) => setParam({ id: selected?.id === id ? '' : id });

  if (!items.length) return <Panel><Empty title="No knowledge yet">Create notes, concepts and papers to grow the graph.</Empty></Panel>;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Panel className="p-0 overflow-hidden h-[480px] relative">
        {low ? (
          <svg viewBox="-10 -10 20 20" className="w-full h-full" role="img" aria-label="Knowledge graph">
            {edges.map(([a, b]) => {
              const p = pos.get(a)!, q = pos.get(b)!;
              const on = focus && near.has(a) && near.has(b);
              return <line key={a + b} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={on ? 'var(--nx-accent)' : 'rgba(255,255,255,0.15)'} strokeWidth={0.05} />;
            })}
            {items.map((i) => {
              const p = pos.get(i.id)!;
              const dim = focus && !near.has(i.id);
              return (
                <g key={i.id} onClick={() => select(i.id)} onMouseEnter={() => setHover(i.id)} onMouseLeave={() => setHover(null)} className="cursor-pointer" opacity={dim ? 0.3 : 1}>
                  <circle cx={p.x} cy={p.y} r={selected?.id === i.id ? 0.45 : 0.3} fill={KIND_COLOR[i.kind]} />
                  <text x={p.x} y={p.y - 0.5} fontSize={0.4} fill="#cbd5e1" textAnchor="middle">{i.title.slice(0, 24)}</text>
                </g>
              );
            })}
          </svg>
        ) : (
          <Canvas camera={{ position: [0, 0, 16], fov: 55 }} dpr={[1, 1.5]}>
            <ambientLight intensity={0.6} />
            <pointLight position={[10, 10, 10]} intensity={40} />
            {edges.map(([a, b]) => {
              const p = pos.get(a)!, q = pos.get(b)!;
              const on = !!focus && near.has(a) && near.has(b);
              return (
                <line key={a + b}>
                  <bufferGeometry>
                    <bufferAttribute attach="attributes-position" args={[new Float32Array([p.x, p.y, p.z, q.x, q.y, q.z]), 3]} />
                  </bufferGeometry>
                  <lineBasicMaterial color={on ? '#22d3ee' : '#ffffff'} transparent opacity={on ? 0.9 : 0.15} />
                </line>
              );
            })}
            {items.map((i) => {
              const p = pos.get(i.id)!;
              const dim = !!focus && !near.has(i.id);
              const isSel = selected?.id === i.id;
              return (
                <group key={i.id} position={[p.x, p.y, p.z]}>
                  <mesh
                    onClick={(e) => { e.stopPropagation(); select(i.id); }}
                    onPointerOver={(e) => { e.stopPropagation(); setHover(i.id); document.body.style.cursor = 'pointer'; }}
                    onPointerOut={() => { setHover(null); document.body.style.cursor = ''; }}
                    scale={isSel || hover === i.id ? 1.6 : 1}
                  >
                    <sphereGeometry args={[0.28, 20, 20]} />
                    <meshStandardMaterial color={KIND_COLOR[i.kind]} emissive={KIND_COLOR[i.kind]} emissiveIntensity={isSel ? 1.2 : 0.5} transparent opacity={dim ? 0.25 : 1} />
                  </mesh>
                  {(!dim || isSel) && (
                    <Html distanceFactor={12} position={[0, 0.55, 0]} center style={{ pointerEvents: 'none' }}>
                      <div className="text-[11px] whitespace-nowrap text-silver bg-black/40 px-1.5 rounded">{i.title.slice(0, 28)}</div>
                    </Html>
                  )}
                </group>
              );
            })}
            <OrbitControls enableDamping makeDefault />
          </Canvas>
        )}
        <div className="absolute bottom-2 left-2 flex flex-wrap gap-2 text-[10px] text-mist">
          {KINDS.map((k) => (
            <span key={k} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ background: KIND_COLOR[k] }} />{k}</span>
          ))}
        </div>
      </Panel>
      <Detail item={selected} items={items} onEdit={onEdit} />
    </div>
  );
}

function Detail({ item, items, onEdit }: { item: K | null; items: K[]; onEdit: (k: K) => void }) {
  if (!item) return <Panel><Empty title="Select a node">Click a node to inspect it.</Empty></Panel>;
  const linked = items.filter((i) => item.links.includes(i.id) || i.links.includes(item.id));
  return (
    <Panel title={item.title} action={<Button size="sm" onClick={() => onEdit(item)}>Edit</Button>}>
      <div className="flex flex-wrap gap-1 mb-2">
        <Chip color={KIND_COLOR[item.kind]}>{item.kind}</Chip>
        {item.tags.map((t) => <Chip key={t}>#{t}</Chip>)}
      </div>
      {item.kind === 'snippet' ? (
        <pre className="font-mono text-xs bg-black/40 p-3 rounded overflow-auto max-h-64 text-silver">{item.language && <span className="text-dim">// {item.language}{'\n'}</span>}{item.body}</pre>
      ) : (
        <p className="text-sm text-silver whitespace-pre-wrap max-h-64 overflow-auto">{item.body || <span className="text-dim">No body.</span>}</p>
      )}
      {item.url && (
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-accent hover:underline">
          <ExternalLink size={12} /> {item.url.slice(0, 50)}
        </a>
      )}
      {linked.length > 0 && (
        <div className="mt-3">
          <div className="text-[10px] uppercase tracking-widest text-dim mb-1">Connected</div>
          <div className="flex flex-wrap gap-1">{linked.map((l) => <Chip key={l.id} onClick={() => setParam({ id: l.id })}>{l.title}</Chip>)}</div>
        </div>
      )}
      <div className="text-[10px] text-dim mt-3">Updated {fmtDate(item.updatedAt.slice(0, 10))}</div>
    </Panel>
  );
}

/* ------------------------------------------------------------ library */

function Library({ items, selected, onEdit }: { items: K[]; selected: K | null; onEdit: (k: K) => void }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string>('');
  const [tag, setTag] = useState<string>('');
  const allTags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort(), [items]);
  const ql = q.toLowerCase();
  const list = items.filter(
    (i) =>
      (!kind || i.kind === kind) &&
      (!tag || i.tags.includes(tag)) &&
      (!ql || i.title.toLowerCase().includes(ql) || i.body.toLowerCase().includes(ql) || i.tags.some((t) => t.toLowerCase().includes(ql))),
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <Panel>
        <Input placeholder="Search title, body, tags…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search knowledge" />
        <div className="flex flex-wrap gap-1 my-3">
          <Chip active={!kind} onClick={() => setKind('')}>all</Chip>
          {KINDS.map((k) => <Chip key={k} active={kind === k} color={KIND_COLOR[k]} onClick={() => setKind(kind === k ? '' : k)}>{k}</Chip>)}
        </div>
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-3">
            {allTags.map((t) => <Chip key={t} active={tag === t} onClick={() => setTag(tag === t ? '' : t)}>#{t}</Chip>)}
          </div>
        )}
        {list.length === 0 ? (
          <Empty title="Nothing matches" />
        ) : (
          <ul className="divide-y divide-white/5">
            {list.map((i) => (
              <li key={i.id}>
                <button className={`w-full text-left py-2 px-2 rounded hover:bg-white/5 ${selected?.id === i.id ? 'bg-white/5' : ''}`} onClick={() => setParam({ id: i.id })}>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: KIND_COLOR[i.kind] }} />
                    <span className="text-white text-sm truncate">{i.title}</span>
                    <span className="text-[10px] text-dim ml-auto">{i.kind}</span>
                  </div>
                  <div className="text-xs text-mist truncate pl-4">{i.body.slice(0, 120)}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Detail item={selected} items={items} onEdit={onEdit} />
    </div>
  );
}

function KEditor({ draft, items, onClose }: { draft: KDraft; items: K[]; onClose: () => void }) {
  const [d, setD] = useState<KDraft>(draft);
  const [busy, setBusy] = useState(false);
  const others = items.filter((i) => i.id !== d.id);
  const links = d.links ?? [];
  const save = async () => {
    if (!d.title.trim()) return;
    setBusy(true);
    try {
      const { id, ...rest } = d;
      const body: ResourceInput<'knowledge'> = { title: rest.title, kind: rest.kind, body: rest.body, url: rest.url, language: rest.language, tags: rest.tags, links: rest.links };
      const saved = id ? await data.update('knowledge', id, body) : await data.create('knowledge', body);
      setParam({ id: saved.id });
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!d.id || !(await confirmAction(`Delete "${d.title}"?`, { danger: true }))) return;
    await data.remove('knowledge', d.id);
    setParam({ id: '' });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={d.id ? 'Edit knowledge' : 'New knowledge'} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title"><Input autoFocus value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field>
        <Field label="Kind"><Select options={KINDS} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as K['kind'] })} /></Field>
        {d.kind === 'snippet' && <Field label="Language"><Input value={d.language ?? ''} onChange={(e) => setD({ ...d, language: e.target.value })} /></Field>}
        <Field label="URL"><Input type="url" value={d.url ?? ''} onChange={(e) => setD({ ...d, url: e.target.value })} placeholder="https://" /></Field>
      </div>
      <Field label="Body" className="mt-3">
        <TextArea rows={8} className={d.kind === 'snippet' ? 'font-mono text-xs' : ''} value={d.body ?? ''} onChange={(e) => setD({ ...d, body: e.target.value })} />
      </Field>
      <Field label="Tags" className="mt-3"><TagInput value={d.tags ?? []} onChange={(tags) => setD({ ...d, tags })} /></Field>
      <Field label="Links" className="mt-3">
        <div className="flex flex-wrap gap-1 max-h-32 overflow-auto">
          {others.length === 0 && <span className="text-xs text-dim">No other items yet.</span>}
          {others.map((o) => (
            <Chip key={o.id} active={links.includes(o.id)} color={KIND_COLOR[o.kind]} onClick={() => setD({ ...d, links: links.includes(o.id) ? links.filter((x) => x !== o.id) : [...links, o.id] })}>
              {o.title}
            </Chip>
          ))}
        </div>
      </Field>
      <div className="flex justify-between mt-4">
        {d.id ? <Button variant="danger" onClick={del}><Trash2 size={14} /> Delete</Button> : <span />}
        <Button variant="primary" disabled={busy || !d.title.trim()} onClick={save}>Save</Button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ flashcards */

function Cards() {
  const { items } = useCollection('flashcards');
  const [deck, setDeck] = useState('');
  const [draft, setDraft] = useState<CDraft | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const t = today();
  const decks = useMemo(() => {
    const m = new Map<string, { due: number; total: number }>();
    for (const c of items) {
      const v = m.get(c.deck) ?? { due: 0, total: 0 };
      v.total++;
      if (c.dueDate <= t) v.due++;
      m.set(c.deck, v);
    }
    return [...m.entries()].sort();
  }, [items, t]);
  const due = items.filter((c) => c.dueDate <= t && (!deck || c.deck === deck));
  const current = due[0];
  const list = items.filter((c) => !deck || c.deck === deck);

  const grade = async (g: Grade) => {
    if (!current) return;
    await data.update('flashcards', current.id, schedule(current, g));
    setRevealed(false);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Panel title="Decks">
        <ul className="space-y-1">
          <li>
            <button className={`w-full flex justify-between text-sm px-2 py-1 rounded ${!deck ? 'bg-white/10 text-white' : 'text-silver hover:bg-white/5'}`} onClick={() => setDeck('')}>
              <span>All decks</span><span className="text-xs text-mist">{items.filter((c) => c.dueDate <= t).length}/{items.length}</span>
            </button>
          </li>
          {decks.map(([name, v]) => (
            <li key={name}>
              <button className={`w-full flex justify-between text-sm px-2 py-1 rounded ${deck === name ? 'bg-white/10 text-white' : 'text-silver hover:bg-white/5'}`} onClick={() => setDeck(name)}>
                <span className="truncate">{name}</span><span className="text-xs text-mist">{v.due}/{v.total}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="text-[10px] text-dim mt-2">due / total</div>
        <Button className="mt-3 w-full" onClick={() => setDraft({ deck: deck || 'General', front: '', back: '', dueDate: t })}><Plus size={14} /> New card</Button>
      </Panel>
      <div className="space-y-4">
        <Panel title={`Review · ${due.length} due`} action={<Button size="sm" variant={reviewing ? 'subtle' : 'primary'} disabled={!due.length} onClick={() => { setReviewing(!reviewing); setRevealed(false); }}>{reviewing ? 'End session' : 'Start review'}</Button>}>
          {reviewing && current ? (
            <div className="text-center py-4">
              <div className="text-[10px] uppercase tracking-widest text-dim mb-2">{current.deck}</div>
              <div className="text-lg text-white whitespace-pre-wrap">{current.front}</div>
              {revealed ? (
                <>
                  <div className="my-4 border-t border-white/10" />
                  <div className="text-silver whitespace-pre-wrap">{current.back}</div>
                  <div className="flex flex-wrap justify-center gap-2 mt-5">
                    {(['again', 'hard', 'good', 'easy'] as Grade[]).map((g) => (
                      <Button key={g} variant={g === 'again' ? 'danger' : g === 'good' ? 'primary' : 'ghost'} onClick={() => grade(g)}>{g}</Button>
                    ))}
                  </div>
                </>
              ) : (
                <Button className="mt-5" variant="primary" onClick={() => setRevealed(true)}>Reveal answer</Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-mist">{due.length ? 'Cards are waiting. Start a review session.' : 'All caught up. Nothing due today.'}</p>
          )}
        </Panel>
        <Panel title="Cards">
          {list.length === 0 ? (
            <Empty title="No cards" />
          ) : (
            <ul className="divide-y divide-white/5">
              {list.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <button className="flex-1 min-w-0 text-left" onClick={() => setDraft({ ...c })}>
                    <div className="text-sm text-white truncate">{c.front}</div>
                    <div className="text-xs text-mist truncate">{c.back}</div>
                  </button>
                  <span className="text-[10px] text-dim">{c.deck} · {c.dueDate <= t ? 'due' : fmtDate(c.dueDate)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {draft && <CardEditor draft={draft} decks={decks.map((d) => d[0])} onClose={() => setDraft(null)} />}
    </div>
  );
}

function CardEditor({ draft, decks, onClose }: { draft: CDraft; decks: string[]; onClose: () => void }) {
  const [d, setD] = useState<CDraft>(draft);
  const ok = d.front.trim() && d.back.trim() && (d.deck ?? '').trim();
  const save = async () => {
    const body = { deck: d.deck, front: d.front, back: d.back, dueDate: d.dueDate || today() };
    if (d.id) await data.update('flashcards', d.id, body);
    else await data.create('flashcards', body);
    onClose();
  };
  const del = async () => {
    if (!d.id || !(await confirmAction('Delete this card?', { danger: true }))) return;
    await data.remove('flashcards', d.id);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={d.id ? 'Edit card' : 'New card'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Deck">
          <Input list="nx-decks" value={d.deck ?? ''} onChange={(e) => setD({ ...d, deck: e.target.value })} />
          <datalist id="nx-decks">{decks.map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field label="Due date"><Input type="date" value={d.dueDate} onChange={(e) => setD({ ...d, dueDate: e.target.value })} /></Field>
      </div>
      <Field label="Front" className="mt-3"><TextArea rows={3} value={d.front} onChange={(e) => setD({ ...d, front: e.target.value })} /></Field>
      <Field label="Back" className="mt-3"><TextArea rows={4} value={d.back} onChange={(e) => setD({ ...d, back: e.target.value })} /></Field>
      <div className="flex justify-between mt-4">
        {d.id ? <Button variant="danger" onClick={del}><Trash2 size={14} /> Delete</Button> : <span />}
        <Button variant="primary" disabled={!ok} onClick={save}>Save</Button>
      </div>
    </Modal>
  );
}
