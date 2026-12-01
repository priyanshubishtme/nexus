import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Eye, EyeOff, Lock, Plus, ShieldAlert, Trash2, Pencil, Download, KeyRound } from 'lucide-react';
import type { VaultPlain } from '@shared/schemas.ts';
import { vaultPlainSchema } from '@shared/schemas.ts';
import { createVaultMeta, decryptJson, encryptJson, passphraseStrength, unlockVault, type VaultMetaWire } from '../lib/vaultCrypto';
import { del, downloadJson, get, post, put } from '../lib/api';
import { useApp } from '../lib/store';
import { Button, Chip, Empty, Field, Input, Modal, ModuleHeader, Panel, Select, TagInput, TextArea, confirmAction } from '../components/ui';

type ItemType = VaultPlain['type'];
const TYPES: ItemType[] = ['note', 'recovery', 'account', 'document', 'credential', 'record'];
interface Wire { id: string; iv: string; ciphertext: string; createdAt: string; updatedAt: string }
interface Item extends VaultPlain { id: string; updatedAt: string }

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let s = '';
  b.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function Notice() {
  return (
    <Panel className="border-amber-400/30">
      <div className="flex gap-3 text-sm text-silver">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
        <p>
          For real passwords use an established password manager (Bitwarden, 1Password, KeePassXC). This vault uses PBKDF2-SHA256 600k + AES-256-GCM in your
          browser via Web Crypto; it has not been independently audited.
        </p>
      </div>
    </Panel>
  );
}

function Strength({ value }: { value: string }) {
  const s = passphraseStrength(value);
  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-1.5 flex-1 rounded" style={{ background: i < s.score ? 'var(--nx-accent)' : 'rgba(255,255,255,0.1)' }} />
        ))}
      </div>
      <div className="text-xs text-mist">{value ? s.label : 'Enter a passphrase'}</div>
    </div>
  );
}

export default function Vault() {
  const { settings, toast } = useApp();
  const [status, setStatus] = useState<'loading' | 'uninit' | 'locked' | 'open'>('loading');
  const [meta, setMeta] = useState<VaultMetaWire | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [fails, setFails] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ItemType | 'all'>('all');
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [rekeyOpen, setRekeyOpen] = useState(false);
  const [destroyOpen, setDestroyOpen] = useState(false);
  const lastActivity = useRef(Date.now());

  const loadMeta = useCallback(async () => {
    try {
      const r = await get<{ initialized: boolean; meta: VaultMetaWire | null }>('/vault/meta');
      setMeta(r.meta);
      setStatus(r.initialized ? 'locked' : 'uninit');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }, [toast]);
  useEffect(() => void loadMeta(), [loadMeta]);

  const lock = useCallback(() => {
    setKey(null);
    setItems([]);
    setEditing(null);
    setRekeyOpen(false);
    setPass('');
    setPass2('');
    setStatus((s) => (s === 'open' ? 'locked' : s));
  }, []);

  // Unmount wipes everything (state is discarded with the component).
  useEffect(() => () => lock(), [lock]);

  // Inactivity + visibility auto-lock.
  useEffect(() => {
    if (status !== 'open') return;
    const bump = () => (lastActivity.current = Date.now());
    const evs = ['mousemove', 'keydown', 'pointerdown', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60_000) {
        lock();
        toast('Vault locked (tab was hidden)', 'info');
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const t = setInterval(() => {
      if (Date.now() - lastActivity.current > settings.vaultLockMinutes * 60_000) {
        lock();
        toast('Vault auto-locked after inactivity', 'info');
      }
      if (document.visibilityState === 'hidden' && hiddenAt && Date.now() - hiddenAt > 60_000) lock();
    }, 5000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, bump));
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(t);
    };
  }, [status, settings.vaultLockMinutes, lock, toast]);

  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [waitUntil]);

  async function loadItems(k: CryptoKey) {
    const rows = await get<Wire[]>('/vault/items');
    const out: Item[] = [];
    let bad = 0;
    for (const r of rows) {
      try {
        const p = vaultPlainSchema.parse(await decryptJson<VaultPlain>(k, r, r.id));
        out.push({ ...p, id: r.id, updatedAt: r.updatedAt });
      } catch {
        bad++;
      }
    }
    if (bad) toast(`${bad} item(s) failed to decrypt`, 'error');
    setItems(out);
  }

  async function setup() {
    setErr('');
    if (pass.length < 12) return setErr('Use at least 12 characters');
    if (pass !== pass2) return setErr('Passphrases do not match');
    setBusy(true);
    try {
      const { meta: m, key: k } = await createVaultMeta(pass);
      await post('/vault/setup', m);
      setMeta(m);
      setKey(k);
      setItems([]);
      setPass('');
      setPass2('');
      lastActivity.current = Date.now();
      setStatus('open');
      toast('Vault created', 'ok');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function unlock() {
    if (!meta || Date.now() < waitUntil) return;
    setErr('');
    setBusy(true);
    try {
      const k = await unlockVault(pass, meta);
      if (!k) {
        const f = fails + 1;
        setFails(f);
        const delay = Math.min(30_000, 1000 * 2 ** Math.max(0, f - 1));
        setWaitUntil(Date.now() + delay);
        setNow(Date.now());
        setErr('Wrong passphrase');
        return;
      }
      setFails(0);
      setPass('');
      await loadItems(k);
      setKey(k);
      lastActivity.current = Date.now();
      setStatus('open');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(id: string | null, plain: VaultPlain) {
    if (!key) return;
    const p = vaultPlainSchema.parse(plain);
    const itemId = id ?? newId();
    const enc = await encryptJson(key, p, itemId);
    if (id) {
      const r = await put<{ updatedAt: string }>(`/vault/items/${id}`, enc);
      setItems((xs) => xs.map((x) => (x.id === id ? { ...p, id, updatedAt: r.updatedAt } : x)));
    } else {
      const r = await post<{ id: string; updatedAt: string }>('/vault/items', { id: itemId, ...enc });
      setItems((xs) => [...xs, { ...p, id: itemId, updatedAt: r.updatedAt }]);
    }
    toast('Encrypted & saved', 'ok');
  }

  async function remove(it: Item) {
    if (!(await confirmAction(`Delete "${it.title}"?`, { danger: true, detail: 'This cannot be undone.' }))) return;
    try {
      await del(`/vault/items/${it.id}`);
      setItems((xs) => xs.filter((x) => x.id !== it.id));
      toast('Item deleted', 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  async function exportVault() {
    try {
      const [m, rows] = await Promise.all([get<{ meta: VaultMetaWire }>('/vault/meta'), get<Wire[]>('/vault/items')]);
      downloadJson({ format: 'nexus-vault-v1', meta: m.meta, items: rows }, `nexus-vault-${new Date().toISOString().slice(0, 10)}.json`);
      toast('Encrypted vault exported', 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        (filter === 'all' || i.type === filter) &&
        (!s || i.title.toLowerCase().includes(s) || i.tags.some((t) => t.toLowerCase().includes(s)) || i.fields.some((f) => !f.secret && f.label.toLowerCase().includes(s))),
    );
  }, [items, q, filter]);

  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  return (
    <div className="space-y-5">
      <ModuleHeader
        code="03"
        title="Secure Vault"
        subtitle="Client-side encrypted. The server only ever sees ciphertext."
        actions={
          status === 'open' && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setRekeyOpen(true)}><KeyRound className="h-4 w-4" /> Passphrase</Button>
              <Button size="sm" onClick={exportVault}><Download className="h-4 w-4" /> Export</Button>
              <Button size="sm" variant="primary" onClick={lock}><Lock className="h-4 w-4" /> Lock</Button>
            </div>
          )
        }
      />
      <Notice />

      {status === 'loading' && <Panel><div className="text-mist">Loading…</div></Panel>}

      {status === 'uninit' && (
        <Panel title="Initialize vault" className="max-w-xl">
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), setup())}>
            <p className="text-sm text-amber-200">
              This passphrase is separate from your login password. It never leaves this browser and cannot be recovered — if you forget it, the vault contents are lost.
            </p>
            <Field label="Vault passphrase" hint="At least 12 characters; a long sentence is best.">
              <Input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
            </Field>
            <Strength value={pass} />
            <Field label="Confirm passphrase">
              <Input type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} />
            </Field>
            {err && <div className="text-sm text-danger">{err}</div>}
            <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Deriving key…' : 'Create vault'}</Button>
          </form>
        </Panel>
      )}

      {status === 'locked' && (
        <Panel title="Vault locked" className="max-w-md">
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), unlock())}>
            <Field label="Vault passphrase">
              <Input type="password" autoComplete="current-password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} />
            </Field>
            {err && <div className="text-sm text-danger">{err}{wait > 0 && ` — retry in ${wait}s`}</div>}
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={busy || wait > 0 || !pass}>{busy ? 'Unlocking…' : 'Unlock'}</Button>
              <Button variant="danger" onClick={() => setDestroyOpen(true)}>Destroy vault</Button>
            </div>
          </form>
        </Panel>
      )}

      {status === 'open' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input placeholder="Search title, tag, label…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            <Chip active={filter === 'all'} onClick={() => setFilter('all')}>all</Chip>
            {TYPES.map((t) => (
              <Chip key={t} active={filter === t} onClick={() => setFilter(t)}>{t}</Chip>
            ))}
            <div className="ml-auto flex gap-2">
              <Button variant="danger" size="sm" onClick={() => setDestroyOpen(true)}><Trash2 className="h-4 w-4" /> Destroy</Button>
              <Button variant="primary" size="sm" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New item</Button>
            </div>
          </div>
          {shown.length === 0 ? (
            <Empty title={items.length ? 'No matching items' : 'Vault is empty'}>Add notes, recovery codes, account details or records.</Empty>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {shown.map((it) => (
                <ItemCard key={it.id} item={it} clearSec={settings.clipboardClearSeconds} onEdit={() => setEditing(it)} onDelete={() => remove(it)} />
              ))}
            </div>
          )}
        </>
      )}

      {editing && (
        <ItemEditor
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (p) => {
            await save(editing === 'new' ? null : editing.id, p);
            setEditing(null);
          }}
        />
      )}
      {rekeyOpen && key && (
        <RekeyModal
          onClose={() => setRekeyOpen(false)}
          onDone={(m, k) => {
            setMeta(m);
            setKey(k);
            setRekeyOpen(false);
          }}
          items={items}
        />
      )}
      <DestroyModal
        open={destroyOpen}
        onClose={() => setDestroyOpen(false)}
        onDone={() => {
          lock();
          setDestroyOpen(false);
          setMeta(null);
          setStatus('uninit');
        }}
      />
    </div>
  );
}

function ItemCard({ item, clearSec, onEdit, onDelete }: { item: Item; clearSec: number; onEdit: () => void; onDelete: () => void }) {
  const toast = useApp((s) => s.toast);
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  async function copy(v: string) {
    try {
      await navigator.clipboard.writeText(v);
      toast(`Copied — clipboard clears in ${clearSec}s`, 'ok');
      setTimeout(async () => {
        try {
          let current: string | null = null;
          try {
            current = await navigator.clipboard.readText();
          } catch {
            current = null;
          }
          if (current === null || current === v) {
            await navigator.clipboard.writeText('');
            toast('Clipboard cleared', 'info');
          }
        } catch {
          /* document may not be focused */
        }
      }, clearSec * 1000);
    } catch {
      toast('Clipboard unavailable', 'error');
    }
  }
  return (
    <Panel>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-[var(--nx-accent)]">{item.type}</div>
          <div className="text-lg text-white">{item.title}</div>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="subtle" onClick={onEdit} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
          <Button size="sm" variant="subtle" onClick={onDelete} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>
      {item.type === 'credential' && (
        <p className="mb-2 text-xs text-amber-300">Credential storage: prefer a dedicated, audited password manager for live passwords.</p>
      )}
      <div className="space-y-2">
        {item.fields.map((f, i) => (
          <div key={i} className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-1.5">
            <span className="w-28 shrink-0 truncate text-xs text-mist">{f.label}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-sm text-silver">{f.secret && !revealed[i] ? '••••••••••' : f.value}</span>
            {f.secret && (
              <button type="button" className="text-mist hover:text-white" aria-label={revealed[i] ? 'Hide' : 'Reveal'} onClick={() => setRevealed((r) => ({ ...r, [i]: !r[i] }))}>
                {revealed[i] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
            <button type="button" className="text-mist hover:text-white" aria-label="Copy" onClick={() => copy(f.value)}>
              <Copy className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {item.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-silver">{item.notes}</p>}
      {item.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">{item.tags.map((t) => <Chip key={t}>{t}</Chip>)}</div>
      )}
    </Panel>
  );
}

function ItemEditor({ item, onClose, onSave }: { item: Item | null; onClose: () => void; onSave: (p: VaultPlain) => Promise<void> }) {
  const [type, setType] = useState<ItemType>(item?.type ?? 'note');
  const [title, setTitle] = useState(item?.title ?? '');
  const [fields, setFields] = useState(item?.fields ?? [{ label: '', value: '', secret: true }]);
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [tags, setTags] = useState<string[]>(item?.tags ?? []);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const upd = (i: number, p: Partial<VaultPlain['fields'][number]>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));
  async function submit() {
    if (!title.trim()) return setErr('Title is required');
    setBusy(true);
    try {
      await onSave({ type, title: title.trim(), fields: fields.filter((f) => f.label || f.value), notes, tags });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={item ? 'Edit vault item' : 'New vault item'} wide>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type"><Select options={TYPES} value={type} onChange={(e) => setType(e.target.value as ItemType)} /></Field>
          <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        </div>
        {type === 'credential' && (
          <p className="text-xs text-amber-300">For real passwords use Bitwarden, 1Password or KeePassXC. This vault has not been independently audited.</p>
        )}
        <div className="space-y-2">
          <div className="text-[11px] uppercase tracking-[0.18em] text-mist">Fields</div>
          {fields.map((f, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input placeholder="Label" value={f.label} onChange={(e) => upd(i, { label: e.target.value })} className="w-36" />
              <Input placeholder="Value" type={f.secret ? 'password' : 'text'} autoComplete="off" value={f.value} onChange={(e) => upd(i, { value: e.target.value })} className="flex-1" />
              <label className="flex items-center gap-1 text-xs text-mist">
                <input type="checkbox" checked={f.secret} onChange={(e) => upd(i, { secret: e.target.checked })} /> secret
              </label>
              <Button size="sm" variant="subtle" aria-label="Remove field" onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button size="sm" onClick={() => setFields((fs) => [...fs, { label: '', value: '', secret: false }])}><Plus className="h-4 w-4" /> Add field</Button>
        </div>
        <Field label="Notes"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Field label="Tags"><TagInput value={tags} onChange={setTags} /></Field>
        {err && <div className="text-sm text-danger">{err}</div>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={submit}>{busy ? 'Encrypting…' : 'Save'}</Button>
        </div>
      </div>
    </Modal>
  );
}

function RekeyModal({ items, onClose, onDone }: { items: Item[]; onClose: () => void; onDone: (m: VaultMetaWire, k: CryptoKey) => void }) {
  const toast = useApp((s) => s.toast);
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setErr('');
    if (p1.length < 12) return setErr('Use at least 12 characters');
    if (p1 !== p2) return setErr('Passphrases do not match');
    setBusy(true);
    try {
      const { meta, key } = await createVaultMeta(p1);
      const enc = await Promise.all(
        items.map(async (it) => {
          const { id, updatedAt: _u, ...plain } = it;
          return { id, ...(await encryptJson(key, plain, id)) };
        }),
      );
      await post('/vault/rekey', { meta, items: enc });
      toast('Vault re-encrypted with new passphrase', 'ok');
      onDone(meta, key);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title="Change vault passphrase">
      <div className="space-y-4">
        <p className="text-sm text-mist">All {items.length} items will be decrypted in memory and re-encrypted with a new key.</p>
        <Field label="New passphrase"><Input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></Field>
        <Strength value={p1} />
        <Field label="Confirm"><Input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></Field>
        {err && <div className="text-sm text-danger">{err}</div>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={go}>{busy ? 'Re-encrypting…' : 'Change passphrase'}</Button>
        </div>
      </div>
    </Modal>
  );
}

function DestroyModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useApp((s) => s.toast);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    if (!(await confirmAction('Permanently destroy the vault?', { danger: true, detail: 'All vault items and metadata are deleted. This cannot be undone.' }))) return;
    try {
      await post('/vault/destroy', { password: pw });
      setPw('');
      toast('Vault destroyed', 'ok');
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Destroy vault">
      <div className="space-y-4">
        <Field label="Account password"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        {err && <div className="text-sm text-danger">{err}</div>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={!pw} onClick={go}>Destroy</Button>
        </div>
      </div>
    </Modal>
  );
}
