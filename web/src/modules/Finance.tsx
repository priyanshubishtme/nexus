import { useMemo, useState } from 'react';
import { Plus, Trash2, Receipt, PiggyBank } from 'lucide-react';
import type { Entity } from '@shared/schemas.ts';
import { data, useCollection } from '../lib/data.ts';
import { useApp } from '../lib/store.ts';
import { addDays, daysInMonth, fmtDate, monthKey, today } from '../lib/dates.ts';
import { Bar, Button, Chip, CountUp, Empty, Field, Input, ModuleHeader, Panel, Ring, Select, confirmAction } from '../components/ui.tsx';
import { BarChart, Donut, PairBars } from '../components/charts.tsx';

type Tx = Entity<'transactions'>;
type Sub = Entity<'subscriptions'>;

const shiftMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (m: string, long = false) => new Date(m + '-15').toLocaleDateString(undefined, { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined });
const advance = (d: string, cycle: Sub['cycle']) => {
  if (cycle === 'weekly') return addDays(d, 7);
  const [y, m, day] = d.split('-').map(Number);
  const nd = cycle === 'monthly' ? new Date(y, m, Math.min(day, daysInMonth(y, m))) : new Date(y + 1, m - 1, Math.min(day, daysInMonth(y + 1, m - 1)));
  return `${nd.getFullYear()}-${String(nd.getMonth() + 1).padStart(2, '0')}-${String(nd.getDate()).padStart(2, '0')}`;
};
const monthlyEq = (s: Sub) => (s.cycle === 'weekly' ? (s.amount * 52) / 12 : s.cycle === 'yearly' ? s.amount / 12 : s.amount);
const sumBy = (txs: Tx[], type: Tx['type']) => txs.filter((t) => t.type === type).reduce((a, t) => a + t.amount, 0);
const byCat = (txs: Tx[]) => {
  const m = new Map<string, number>();
  for (const t of txs) if (t.type === 'expense') m.set(t.category, (m.get(t.category) ?? 0) + t.amount);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

export default function Finance() {
  const currency = useApp((s) => s.settings.currency);
  const fmt = useMemo(() => {
    const f = new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 });
    return (n: number) => f.format(n);
  }, [currency]);
  const { items: txs } = useCollection('transactions');
  const [month, setMonth] = useState(monthKey(today()));
  const monthTx = txs.filter((t) => monthKey(t.date) === month);
  const prevTx = txs.filter((t) => monthKey(t.date) === shiftMonth(month, -1));
  const income = sumBy(monthTx, 'income');
  const expense = sumBy(monthTx, 'expense');
  const net = income - expense;
  const rate = income > 0 ? (net / income) * 100 : 0;
  const cats = byCat(monthTx);
  const donut = cats.length > 7 ? [...cats.slice(0, 6), ['Other', cats.slice(6).reduce((a, c) => a + c[1], 0)] as [string, number]] : cats;
  const six = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((m) => {
    const t = txs.filter((x) => monthKey(x.date) === m);
    return { label: monthLabel(m), a: sumBy(t, 'income'), b: sumBy(t, 'expense') };
  });
  const [y, mo] = month.split('-').map(Number);
  const daily = Array.from({ length: daysInMonth(y, mo - 1) }, (_, i) => {
    const d = `${month}-${String(i + 1).padStart(2, '0')}`;
    return { label: String(i + 1), value: monthTx.filter((t) => t.type === 'expense' && t.date === d).reduce((a, t) => a + t.amount, 0) };
  });
  const categories = useMemo(() => [...new Set(txs.map((t) => t.category))].sort(), [txs]);

  return (
    <div>
      <ModuleHeader
        code="07"
        title="Financial Intelligence"
        subtitle="Manual tracking only. No bank connection: every number here is one you entered."
        actions={
          <div className="flex items-center gap-1">
            <Button size="sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</Button>
            <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" className="w-40" />
            <Button size="sm" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</Button>
          </div>
        }
      />
      <datalist id="nx-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        {[
          ['Income', income, 'text-ok'],
          ['Expenses', expense, 'text-danger'],
          ['Net', net, net >= 0 ? 'text-white' : 'text-danger'],
        ].map(([l, v, c]) => (
          <Panel key={l as string}>
            <div className="text-[10px] uppercase tracking-widest text-dim">{l}</div>
            <div className={`text-2xl font-display ${c}`}><CountUp value={v as number} format={fmt} /></div>
          </Panel>
        ))}
        <Panel>
          <div className="text-[10px] uppercase tracking-widest text-dim">Savings rate</div>
          <div className="text-2xl font-display text-white"><CountUp value={rate} format={(n) => `${n.toFixed(1)}%`} /></div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 mb-4">
        <Panel title="Spending by category">
          {donut.length ? <Donut data={donut.map(([label, value]) => ({ label, value }))} format={fmt} label="Spending by category" center={<span className="text-xs text-mist">{fmt(expense)}</span>} /> : <Empty title="No expenses this month" />}
        </Panel>
        <Panel title="Income vs expense · 6 months">
          <PairBars data={six} series={['Income', 'Expense']} format={fmt} label="Income versus expense, last six months" />
        </Panel>
        <Panel title="Daily spend">
          <BarChart data={daily} format={fmt} label="Daily spending this month" />
        </Panel>
      </div>

      <Report month={month} cats={cats} prevCats={byCat(prevTx)} expense={expense} prevExpense={sumBy(prevTx, 'expense')} income={income} prevIncome={sumBy(prevTx, 'income')} fmt={fmt} />
      <Transactions txs={txs} month={month} categories={categories} fmt={fmt} />
      <div className="grid gap-4 lg:grid-cols-2 mt-4">
        <Budgets cats={new Map(cats)} fmt={fmt} />
        <Goals fmt={fmt} />
      </div>
      <Subscriptions fmt={fmt} />
    </div>
  );
}

type Fmt = (n: number) => string;

function Report({ month, cats, prevCats, expense, prevExpense, income, prevIncome, fmt }: { month: string; cats: [string, number][]; prevCats: [string, number][]; expense: number; prevExpense: number; income: number; prevIncome: number; fmt: Fmt }) {
  const pct = (a: number, b: number) => (b === 0 ? (a === 0 ? '0%' : 'new') : `${a >= b ? '+' : ''}${(((a - b) / b) * 100).toFixed(0)}%`);
  const prev = new Map(prevCats);
  return (
    <Panel title={`Monthly report · ${monthLabel(month, true)}`} className="mb-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="text-sm text-silver space-y-1">
          <div>Expenses {fmt(expense)} <span className="text-mist">({pct(expense, prevExpense)} vs previous month)</span></div>
          <div>Income {fmt(income)} <span className="text-mist">({pct(income, prevIncome)} vs previous month)</span></div>
        </div>
        <ol className="text-sm space-y-1">
          {cats.slice(0, 5).map(([c, v], i) => (
            <li key={c} className="flex justify-between gap-2">
              <span className="text-silver">{i + 1}. {c}</span>
              <span className="text-mist">{fmt(v)} <span className="text-dim text-xs">{pct(v, prev.get(c) ?? 0)}</span></span>
            </li>
          ))}
          {!cats.length && <li className="text-dim">No spending recorded.</li>}
        </ol>
      </div>
    </Panel>
  );
}

function Transactions({ txs, month, categories, fmt }: { txs: Tx[]; month: string; categories: string[]; fmt: Fmt }) {
  const [form, setForm] = useState({ date: today(), type: 'expense' as Tx['type'], amount: '', category: '', note: '' });
  const [type, setType] = useState('');
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const add = async () => {
    const amount = Number(form.amount);
    if (!(amount > 0) || !form.category.trim()) return;
    await data.create('transactions', { ...form, amount, category: form.category.trim() });
    setForm({ ...form, amount: '', note: '' });
  };
  const ql = q.toLowerCase();
  const list = txs.filter((t) => (all || monthKey(t.date) === month) && (!type || t.type === type) && (!cat || t.category === cat) && (!ql || t.note.toLowerCase().includes(ql) || t.category.toLowerCase().includes(ql)));
  return (
    <Panel title="Transactions">
      <form className="grid gap-2 grid-cols-2 md:grid-cols-6 items-end mb-4" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
        <Field label="Type"><Select options={['expense', 'income']} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Tx['type'] })} /></Field>
        <Field label="Amount"><Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
        <Field label="Category"><Input list="nx-cats" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
        <Field label="Note"><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        <Button type="submit" variant="primary"><Plus size={14} /> Add</Button>
      </form>
      <div className="flex flex-wrap gap-2 items-center mb-3">
        <Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search transactions" />
        <Select options={[{ value: '', label: 'All types' }, 'income', 'expense']} value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter type" />
        <Select options={[{ value: '', label: 'All categories' }, ...categories]} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter category" />
        <Chip active={all} onClick={() => setAll(!all)}>all months</Chip>
      </div>
      {list.length === 0 ? (
        <Empty icon={<Receipt />} title="No transactions" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-dim text-left">
              <tr><th className="py-1">Date</th><th>Category</th><th>Note</th><th className="text-right">Amount</th><th /></tr>
            </thead>
            <tbody>
              {list.slice(0, 200).map((t) => (
                <tr key={t.id} className="border-t border-white/5">
                  <td className="py-1.5 text-mist whitespace-nowrap">{fmtDate(t.date)}</td>
                  <td>
                    <input className="bg-transparent text-silver w-28" list="nx-cats" defaultValue={t.category} onBlur={(e) => e.target.value.trim() && e.target.value !== t.category && data.update('transactions', t.id, { category: e.target.value.trim() })} aria-label="Category" />
                  </td>
                  <td>
                    <input className="bg-transparent text-mist w-full" defaultValue={t.note} onBlur={(e) => e.target.value !== t.note && data.update('transactions', t.id, { note: e.target.value })} aria-label="Note" />
                  </td>
                  <td className={`text-right whitespace-nowrap ${t.type === 'income' ? 'text-ok' : 'text-white'}`}>{t.type === 'income' ? '+' : '−'}{fmt(t.amount)}</td>
                  <td className="text-right">
                    <button aria-label="Delete transaction" className="text-dim hover:text-danger p-1" onClick={async () => (await confirmAction('Delete transaction?', { danger: true })) && data.remove('transactions', t.id)}><Trash2 size={13} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Budgets({ cats, fmt }: { cats: Map<string, number>; fmt: Fmt }) {
  const { items } = useCollection('budgets');
  const [f, setF] = useState({ category: '', limit: '' });
  const add = async () => {
    const monthlyLimit = Number(f.limit);
    if (!f.category.trim() || !(monthlyLimit > 0)) return;
    await data.create('budgets', { category: f.category.trim(), monthlyLimit });
    setF({ category: '', limit: '' });
  };
  return (
    <Panel title="Budgets">
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Input list="nx-cats" placeholder="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Budget category" />
        <Input type="number" min="0" placeholder="Monthly limit" value={f.limit} onChange={(e) => setF({ ...f, limit: e.target.value })} aria-label="Monthly limit" />
        <Button type="submit"><Plus size={14} /></Button>
      </form>
      {items.length === 0 && <Empty title="No budgets" />}
      <ul className="space-y-3">
        {items.map((b) => {
          const spent = cats.get(b.category) ?? 0;
          const p = spent / b.monthlyLimit;
          return (
            <li key={b.id}>
              <div className="flex justify-between text-sm mb-1 gap-2">
                <span className="text-silver">{b.category} {p > 1 && <span className="text-danger text-xs ml-1">over budget</span>}</span>
                <span className="text-mist flex items-center gap-1">
                  {fmt(spent)} /
                  <input type="number" className="bg-transparent w-20 text-right" defaultValue={b.monthlyLimit} onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== b.monthlyLimit && data.update('budgets', b.id, { monthlyLimit: Number(e.target.value) })} aria-label="Limit" />
                  <button aria-label="Delete budget" className="text-dim hover:text-danger" onClick={() => data.remove('budgets', b.id)}><Trash2 size={12} /></button>
                </span>
              </div>
              <Bar value={Math.min(1, p)} color={p > 0.9 ? 'var(--color-danger)' : 'var(--nx-accent)'} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Goals({ fmt }: { fmt: Fmt }) {
  const { items } = useCollection('savingsGoals');
  const [f, setF] = useState({ name: '', target: '', deadline: '' });
  const add = async () => {
    const target = Number(f.target);
    if (!f.name.trim() || !(target > 0)) return;
    await data.create('savingsGoals', { name: f.name.trim(), target, deadline: f.deadline || null });
    setF({ name: '', target: '', deadline: '' });
  };
  const contribute = async (g: Entity<'savingsGoals'>) => {
    const v = Number(prompt(`Contribution to ${g.name}`, '') ?? '');
    if (v > 0) await data.update('savingsGoals', g.id, { saved: Math.round((g.saved + v) * 100) / 100 });
  };
  return (
    <Panel title="Savings goals">
      <form className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Input placeholder="Goal" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Goal name" />
        <Input type="number" min="0" placeholder="Target" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} aria-label="Target" />
        <Input type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} aria-label="Deadline" />
        <Button type="submit"><Plus size={14} /> Add</Button>
      </form>
      {items.length === 0 && <Empty icon={<PiggyBank />} title="No goals" />}
      <ul className="grid sm:grid-cols-2 gap-3">
        {items.map((g) => (
          <li key={g.id} className="flex items-center gap-3 p-2 rounded bg-white/[0.03]">
            <Ring value={g.saved / g.target} label={g.name}>
              <span className="text-[10px] text-white">{Math.round((g.saved / g.target) * 100)}%</span>
            </Ring>
            <div className="min-w-0 flex-1">
              <div className="text-sm text-white truncate">{g.name}</div>
              <div className="text-xs text-mist">{fmt(g.saved)} / {fmt(g.target)}{g.deadline && ` · by ${fmtDate(g.deadline)}`}</div>
              <div className="flex gap-2 mt-1">
                <Button size="sm" onClick={() => contribute(g)}>+ Contribute</Button>
                <button aria-label="Delete goal" className="text-dim hover:text-danger" onClick={async () => (await confirmAction(`Delete ${g.name}?`, { danger: true })) && data.remove('savingsGoals', g.id)}><Trash2 size={12} /></button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Subscriptions({ fmt }: { fmt: Fmt }) {
  const { items } = useCollection('subscriptions');
  const [f, setF] = useState({ name: '', amount: '', cycle: 'monthly' as Sub['cycle'], nextDate: today(), category: 'Subscriptions' });
  const add = async () => {
    const amount = Number(f.amount);
    if (!f.name.trim() || !(amount > 0)) return;
    await data.create('subscriptions', { ...f, name: f.name.trim(), amount, nextDate: f.nextDate || null });
    setF({ ...f, name: '', amount: '' });
  };
  const log = async (s: Sub) => {
    const date = s.nextDate ?? today();
    await data.create('transactions', { date, type: 'expense', amount: s.amount, category: s.category || 'Subscriptions', note: s.name });
    await data.update('subscriptions', s.id, { nextDate: advance(date, s.cycle) });
    useApp.getState().toast(`Logged ${s.name} payment`, 'ok');
  };
  const total = items.filter((s) => s.active).reduce((a, s) => a + monthlyEq(s), 0);
  return (
    <Panel title="Subscriptions" action={<span className="text-xs text-mist">{fmt(total)} / month equivalent</span>} className="mt-4">
      <form className="grid grid-cols-2 md:grid-cols-6 gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Subscription name" />
        <Input type="number" min="0" step="0.01" placeholder="Amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} aria-label="Amount" />
        <Select options={['weekly', 'monthly', 'yearly']} value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value as Sub['cycle'] })} aria-label="Cycle" />
        <Input type="date" value={f.nextDate} onChange={(e) => setF({ ...f, nextDate: e.target.value })} aria-label="Next date" />
        <Input list="nx-cats" placeholder="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category" />
        <Button type="submit"><Plus size={14} /> Add</Button>
      </form>
      {items.length === 0 && <Empty title="No subscriptions" />}
      <ul className="divide-y divide-white/5">
        {items.map((s) => (
          <li key={s.id} className={`flex flex-wrap items-center gap-3 py-2 ${s.active ? '' : 'opacity-50'}`}>
            <span className="text-sm text-white flex-1 min-w-32">{s.name}</span>
            <span className="text-xs text-mist">{fmt(s.amount)} / {s.cycle}</span>
            <span className="text-xs text-dim">next {s.nextDate ? fmtDate(s.nextDate) : '—'}</span>
            <Chip active={s.active} onClick={() => data.update('subscriptions', s.id, { active: !s.active })}>{s.active ? 'active' : 'paused'}</Chip>
            <Button size="sm" disabled={!s.active} onClick={() => log(s)}>Log payment</Button>
            <button aria-label="Delete subscription" className="text-dim hover:text-danger" onClick={async () => (await confirmAction(`Delete ${s.name}?`, { danger: true })) && data.remove('subscriptions', s.id)}><Trash2 size={13} /></button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
