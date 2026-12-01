/**
 * Client cache for server collections. Each resource is fetched once and kept
 * in memory; mutations update the cache from the server response.
 */
import { create } from 'zustand';
import { useEffect } from 'react';
import type { Entity, ResourceInput, ResourceName } from '@shared/schemas.ts';
import { get, post, patch, del } from './api.ts';
import { useApp } from './store.ts';

interface Coll {
  items: unknown[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
}
interface DataState {
  colls: Partial<Record<ResourceName, Coll>>;
}
export const useData = create<DataState>(() => ({ colls: {} }));

function setColl(name: ResourceName, patchColl: Partial<Coll>) {
  useData.setState((s) => {
    const prev = s.colls[name] ?? { items: [], loaded: false, loading: false, error: null };
    return { colls: { ...s.colls, [name]: { ...prev, ...patchColl } } };
  });
}

const inflight = new Map<ResourceName, Promise<void>>();
export function load(name: ResourceName, force = false): Promise<void> {
  const c = useData.getState().colls[name];
  if (!force && (c?.loaded || inflight.has(name))) return inflight.get(name) ?? Promise.resolve();
  setColl(name, { loading: true });
  const p = get<unknown[]>(`/r/${name}`)
    .then((items) => setColl(name, { items, loaded: true, loading: false, error: null }))
    .catch((e: Error) => setColl(name, { loading: false, error: e.message }))
    .finally(() => inflight.delete(name));
  inflight.set(name, p);
  return p;
}

export function resetData() {
  useData.setState({ colls: {} });
}

export function useCollection<R extends ResourceName>(name: R) {
  const coll = useData((s) => s.colls[name]);
  useEffect(() => {
    void load(name);
  }, [name]);
  return {
    items: (coll?.items ?? []) as Entity<R>[],
    loaded: coll?.loaded ?? false,
    error: coll?.error ?? null,
  };
}

function upsert(name: ResourceName, item: { id: string }) {
  const c = useData.getState().colls[name];
  const items = (c?.items ?? []) as { id: string }[];
  const idx = items.findIndex((i) => i.id === item.id);
  setColl(name, { items: idx >= 0 ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item] });
}

function report(e: unknown): never {
  useApp.getState().toast((e as Error).message, 'error');
  throw e;
}

export async function create_<R extends ResourceName>(name: R, input: ResourceInput<R>): Promise<Entity<R>> {
  try {
    const item = await post<Entity<R>>(`/r/${name}`, input);
    upsert(name, item);
    useApp.getState().pulse(0.6);
    // Server-side rules (e.g. recurring tasks) may create siblings.
    if (name === 'tasks') void load('tasks', true);
    return item;
  } catch (e) {
    return report(e);
  }
}

export async function update<R extends ResourceName>(name: R, id: string, input: Partial<ResourceInput<R>>): Promise<Entity<R>> {
  try {
    const item = await patch<Entity<R>>(`/r/${name}/${id}`, input);
    upsert(name, item);
    if (name === 'tasks' && 'status' in input) void load('tasks', true);
    return item;
  } catch (e) {
    return report(e);
  }
}

export async function remove(name: ResourceName, id: string): Promise<void> {
  try {
    await del(`/r/${name}/${id}`);
    const c = useData.getState().colls[name];
    setColl(name, { items: ((c?.items ?? []) as { id: string }[]).filter((i) => i.id !== id) });
    // Cascades on the server may affect related collections.
    const related: Partial<Record<ResourceName, ResourceName[]>> = {
      habits: ['habitLogs'],
      projects: ['milestones', 'tasks', 'projects'],
      tasks: ['tasks', 'focusSessions'],
      knowledge: ['knowledge'],
      ideas: ['ideas'],
      skills: ['skills'],
    };
    for (const r of related[name] ?? []) if (useData.getState().colls[r]?.loaded) void load(r, true);
  } catch (e) {
    report(e);
  }
}

export async function reorderTasks(items: { id: string; sortOrder: number; status?: string; horizon?: string }[]) {
  try {
    await post('/r/tasks/reorder', items);
    await load('tasks', true);
  } catch (e) {
    report(e);
  }
}

export const data = { create: create_, update, remove, load };
