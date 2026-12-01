import { useCallback, useEffect, useState } from 'react';
import { Bell, LogOut, RefreshCw } from 'lucide-react';
import { downloadJson, get, post } from '../lib/api';
import { useApp } from '../lib/store';
import { Button, Field, Input, ModuleHeader, Panel, confirmAction } from '../components/ui';

interface Status {
  counts: Record<string, number>;
  dbBytes: number;
  uptimeSeconds: number;
  node: string;
  secureCookies: boolean;
  host: string;
  lastBackup: string | null;
  audit: { at: string; event: string; detail: string; ip: string }[];
}
interface Sess { id: string; current: boolean; userAgent: string; createdAt: string; lastSeenAt: string; locked: boolean }

const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const fmtUp = (s: number) => `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
const fmtDate = (d: string) => new Date(d).toLocaleString();
const today = () => new Date().toISOString().slice(0, 10);

function useRun() {
  const toast = useApp((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok, 'ok');
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export default function System() {
  const [status, setStatus] = useState<Status | null>(null);
  const [sessions, setSessions] = useState<Sess[]>([]);
  const toast = useApp((s) => s.toast);
  const load = useCallback(async () => {
    try {
      const [st, ss] = await Promise.all([get<Status>('/data/status'), get<Sess[]>('/auth/sessions')]);
      setStatus(st);
      setSessions(ss);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }, [toast]);
  useEffect(() => void load(), [load]);

  return (
    <div className="space-y-5">
      <ModuleHeader
        code="SC"
        title="System & Security"
        subtitle="Status, sessions, backups and data controls."
        actions={
          <div className="flex gap-2">
            <Button size="sm" onClick={load}><RefreshCw className="h-4 w-4" /> Refresh</Button>
            <Button size="sm" variant="danger" onClick={() => post('/auth/logout').finally(() => location.reload())}><LogOut className="h-4 w-4" /> Sign out</Button>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Status" className="lg:col-span-2">
          {!status ? (
            <div className="text-mist">Loading…</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {[
                  ['Database', fmtBytes(status.dbBytes)],
                  ['Uptime', fmtUp(status.uptimeSeconds)],
                  ['Last backup', status.lastBackup ? fmtDate(status.lastBackup) : 'Never'],
                  ['Host', status.host],
                  ['Secure cookies', status.secureCookies ? 'On (HTTPS)' : 'Off (HTTP/localhost)'],
                  ['Runtime', status.node],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-white/5 bg-white/[0.02] p-2">
                    <div className="text-[10px] uppercase tracking-[0.18em] text-mist">{k}</div>
                    <div className="text-white">{v}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {Object.entries(status.counts).map(([k, n]) => (
                  <span key={k} className="rounded-full border border-white/10 px-2.5 py-0.5 text-xs text-silver">
                    {k} <span className="text-[var(--nx-accent)]">{n}</span>
                  </span>
                ))}
              </div>
              {!status.lastBackup && <p className="mt-3 text-xs text-amber-300">No encrypted backup has been made yet.</p>}
            </>
          )}
        </Panel>
        <Posture />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Sessions">
          <ul className="space-y-2">
            {sessions.map((s) => (
              <li key={s.id} className="rounded-lg border border-white/5 bg-white/[0.02] p-2 text-sm">
                <div className="truncate text-silver">{s.userAgent || 'Unknown device'}</div>
                <div className="text-xs text-dim">
                  {s.current && <span className="text-[var(--nx-accent)]">This session · </span>}
                  {s.locked && 'Locked · '}last seen {fmtDate(s.lastSeenAt)} · started {fmtDate(s.createdAt)}
                </div>
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            className="mt-3"
            disabled={sessions.length < 2}
            onClick={async () => {
              if (!(await confirmAction('Sign out all other sessions?'))) return;
              try {
                await post('/auth/sessions/revoke-others');
                toast('Other sessions revoked', 'ok');
                load();
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          >
            Revoke other sessions
          </Button>
        </Panel>
        <ChangePassword />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Backup onDone={load} />
        <Restore />
        <PlainExport />
        <Wipe />
      </div>

      <Panel title="Notifications">
        <p className="mb-2 text-sm text-mist">Allow browser notifications so reminders can alert you while NEXUS is open.</p>
        <Button
          size="sm"
          onClick={async () => {
            if (typeof Notification === 'undefined') return toast('Notifications not supported in this browser', 'error');
            const p = await Notification.requestPermission();
            toast(`Notification permission: ${p}`, p === 'granted' ? 'ok' : 'info');
          }}
        >
          <Bell className="h-4 w-4" /> Enable notifications
        </Button>
      </Panel>

      <Panel title="Audit log (recent 50)">
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-mist">
              <tr><th className="py-1 pr-3">Time</th><th className="pr-3">Event</th><th className="pr-3">Detail</th><th>IP</th></tr>
            </thead>
            <tbody>
              {status?.audit.map((a, i) => (
                <tr key={i} className="border-t border-white/5 text-silver">
                  <td className="py-1 pr-3 whitespace-nowrap">{fmtDate(a.at)}</td>
                  <td className="pr-3 text-white">{a.event}</td>
                  <td className="pr-3">{a.detail}</td>
                  <td className="text-dim">{a.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function Posture() {
  const facts: [boolean, string][] = [
    [true, 'Secure Vault: encrypted end-to-end in your browser (PBKDF2-SHA256 600k + AES-256-GCM). Server stores ciphertext only.'],
    [true, 'Backups: AES-256-GCM with a scrypt-derived key from your backup passphrase.'],
    [true, 'Passwords hashed; sessions use HttpOnly cookies with CSRF tokens.'],
    [false, 'Journal and all other modules are stored UNENCRYPTED in SQLite on disk. Use full-disk encryption on this machine.'],
    [false, 'Server binds to localhost by default. Remote access requires an HTTPS reverse proxy (and secure cookies).'],
    [true, 'No third-party requests, CDNs, telemetry or analytics.'],
  ];
  return (
    <Panel title="Security posture">
      <ul className="space-y-2 text-sm">
        {facts.map(([ok, t]) => (
          <li key={t} className="flex gap-2">
            <span className={ok ? 'text-emerald-400' : 'text-amber-300'}>{ok ? '●' : '▲'}</span>
            <span className="text-silver">{t}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ChangePassword() {
  const { busy, run } = useRun();
  const [cur, setCur] = useState('');
  const [n1, setN1] = useState('');
  const [n2, setN2] = useState('');
  const [err, setErr] = useState('');
  return (
    <Panel title="Change password">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          if (n1.length < 12) return setErr('Use at least 12 characters');
          if (n1 !== n2) return setErr('Passwords do not match');
          if (await run(() => post('/auth/change-password', { currentPassword: cur, newPassword: n1 }), 'Password changed')) {
            setCur('');
            setN1('');
            setN2('');
          }
        }}
      >
        <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="New password" hint="At least 12 characters"><Input type="password" autoComplete="new-password" value={n1} onChange={(e) => setN1(e.target.value)} /></Field>
        <Field label="Confirm new password"><Input type="password" autoComplete="new-password" value={n2} onChange={(e) => setN2(e.target.value)} /></Field>
        {err && <div className="text-sm text-danger">{err}</div>}
        <Button type="submit" variant="primary" disabled={busy || !cur}>Change password</Button>
      </form>
    </Panel>
  );
}

function Backup({ onDone }: { onDone: () => void }) {
  const { busy, run } = useRun();
  const [pw, setPw] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [err, setErr] = useState('');
  return (
    <Panel title="Encrypted backup">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          if (p1.length < 12) return setErr('Backup passphrase must be at least 12 characters');
          if (p1 !== p2) return setErr('Passphrases do not match');
          const ok = await run(async () => {
            const env = await post('/data/backup', { password: pw, passphrase: p1 });
            downloadJson(env, `nexus-${today()}.nexusbak`);
          }, 'Encrypted backup downloaded');
          if (ok) {
            setPw('');
            setP1('');
            setP2('');
            onDone();
          }
        }}
      >
        <p className="text-xs text-mist">Store the backup passphrase safely — without it the backup cannot be decrypted.</p>
        <Field label="Account password"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="Backup passphrase"><Input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></Field>
        <Field label="Confirm passphrase"><Input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></Field>
        {err && <div className="text-sm text-danger">{err}</div>}
        <Button type="submit" variant="primary" disabled={busy || !pw}>{busy ? 'Encrypting…' : 'Create backup'}</Button>
      </form>
    </Panel>
  );
}

function Restore() {
  const { busy, run } = useRun();
  const [file, setFile] = useState<{ name: string; data: unknown } | null>(null);
  const [pw, setPw] = useState('');
  const [pp, setPp] = useState('');
  const [err, setErr] = useState('');
  return (
    <Panel title="Restore backup">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          if (!file) return setErr('Choose a .nexusbak file');
          if (!(await confirmAction('Restore this backup?', { danger: true, detail: 'All current data will be replaced by the backup contents.' }))) return;
          if (await run(() => post('/data/restore', { password: pw, passphrase: pp, backup: file.data }), 'Backup restored')) location.reload();
        }}
      >
        <Field label="Backup file">
          <input
            type="file"
            accept=".nexusbak,application/json"
            className="block w-full text-sm text-mist file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-3 file:py-1 file:text-white"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return setFile(null);
              try {
                setFile({ name: f.name, data: JSON.parse(await f.text()) });
                setErr('');
              } catch {
                setFile(null);
                setErr('File is not a valid backup');
              }
            }}
          />
        </Field>
        <Field label="Account password"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="Backup passphrase"><Input type="password" value={pp} onChange={(e) => setPp(e.target.value)} /></Field>
        {err && <div className="text-sm text-danger">{err}</div>}
        <Button type="submit" variant="danger" disabled={busy || !file || !pw || !pp}>{busy ? 'Restoring…' : 'Restore'}</Button>
      </form>
    </Panel>
  );
}

function PlainExport() {
  const { busy, run } = useRun();
  const [pw, setPw] = useState('');
  return (
    <Panel title="Plain JSON export">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(async () => downloadJson(await post('/data/export', { password: pw }), `nexus-export-${today()}.json`), 'Export downloaded')) setPw('');
        }}
      >
        <p className="text-xs text-amber-300">Warning: this file is NOT encrypted (vault items remain ciphertext). Anyone with the file can read your journal and data.</p>
        <Field label="Account password"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Button type="submit" disabled={busy || !pw}>Export JSON</Button>
      </form>
    </Panel>
  );
}

function Wipe() {
  const { busy, run } = useRun();
  const [pw, setPw] = useState('');
  const [txt, setTxt] = useState('');
  return (
    <Panel title="Delete all data" className="border-danger/30">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(await confirmAction('Delete ALL data permanently?', { danger: true, detail: 'Every module, the vault and files will be erased. Make a backup first.' }))) return;
          if (await run(() => post('/data/wipe', { password: pw, confirm: txt }), 'All data deleted')) location.reload();
        }}
      >
        <Field label="Account password"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label='Type "DELETE EVERYTHING"'><Input value={txt} onChange={(e) => setTxt(e.target.value)} /></Field>
        <Button type="submit" variant="danger" disabled={busy || !pw || txt !== 'DELETE EVERYTHING'}>Delete everything</Button>
      </form>
    </Panel>
  );
}
