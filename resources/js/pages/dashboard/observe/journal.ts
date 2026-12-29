import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { servicesFor, type Workspace } from '../preview';
import type { Entry, Recorded, Notice } from './events';
import { percent } from './usage';

type Rule = { metric: 'CPU' | 'Memory'; limit: number; enabled: boolean };
type Data = {
  events: Recorded[];
  preferences: Record<Notice, boolean>;
  rule: Rule;
  active: string[];
};
const initial: Data = {
  events: [],
  preferences: {
    Incidents: true,
    Recoveries: true,
    Deployments: true,
    Changes: false,
    Billing: true,
  },
  rule: { metric: 'Memory', limit: 60, enabled: false },
  active: [],
};

function journal(key: string) {
  let data = initial;
  let warning = false;
  const listeners = new Set<() => void>();
  function read() {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return initial;
      const parsed: Data = JSON.parse(raw);
      if (
        !parsed.rule ||
        !parsed.preferences ||
        !Array.isArray(parsed.active) ||
        !Array.isArray(parsed.events) ||
        !parsed.events.every(
          (e) => typeof e.message === 'string' && Number.isFinite(e.at),
        )
      )
        throw Error();
      return {
        ...parsed,
        preferences: { ...initial.preferences, ...parsed.preferences },
      };
    } catch {
      warning = true;
      return data;
    }
  }
  if (key) data = read();
  function emit() {
    listeners.forEach((fn) => fn());
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    function sync(e: StorageEvent) {
      if (e.key === key) {
        data = read();
        emit();
      }
    }
    window.addEventListener('storage', sync);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', sync);
    };
  }
  function patch(update: (current: Data) => Data) {
    if (!key) return;
    const next = update(warning ? data : read());
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      warning = true;
    }
    data = next;
    emit();
  }
  function record(entries: Entry[], active?: string[]) {
    if (!entries.length && !active) return;
    patch((current) => {
      const added: Recorded[] = entries.map((e) => ({
        ...e,
        id: crypto.randomUUID(),
        at: e.at ?? Date.now(),
        inbox: !!e.notice && current.preferences[e.notice],
        archived: false,
        read: false,
      }));
      const events = [...added.reverse(), ...current.events]
        .sort((a, b) => b.at - a.at)
        .slice(0, 300);
      return { ...current, events, active: active ?? current.active };
    });
  }
  return {
    subscribe,
    snapshot: () => data,
    record,
    patch,
    warning: () => warning,
  };
}
const Log = createContext<(entries: Entry[]) => void>(() => {});
export const ActivityProvider = Log.Provider;
export function useActivity() {
  return useContext(Log);
}

export function useJournal(key: string, space: Workspace) {
  const store = useMemo(() => journal(key), [key]);
  const data = useSyncExternalStore(
    store.subscribe,
    store.snapshot,
    () => initial,
  );
  const [now, tick] = useState(Date.now);
  const { rule, active } = data;
  useEffect(() => {
    if (!key) return;
    function check() {
      const time = Date.now();
      tick(time);
      if (!rule.enabled) return;
      const next: string[] = [];
      const events: Entry[] = [];
      for (const p of space.projects)
        for (const s of servicesFor(p)) {
          const id = JSON.stringify([p.name, s.id]);
          const value = percent(s, rule.metric, time);
          const high = value >= rule.limit;
          if (high) next.push(id);
          if (!s.stopped && high !== active.includes(id))
            events.push({
              category: 'Monitoring',
              project: p.name,
              service: s.id,
              notice: high ? 'Incidents' : 'Recoveries',
              message:
                rule.metric +
                (high ? ' reached ' : ' recovered to ') +
                value +
                '% · threshold ' +
                rule.limit +
                '%',
            });
        }
      if (events.length || next.length !== active.length)
        store.record(events, next);
    }
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, [store, space, rule, active, key]);
  useEffect(() => {
    const pending = data.events.filter((e) => e.at > now).at(-1);
    if (!pending) return;
    const timer = setTimeout(
      () => tick(Date.now()),
      Math.max(1, pending.at - Date.now() + 5),
    );
    return () => clearTimeout(timer);
  }, [data.events, now]);
  const events = data.events.filter((e) => e.at <= Math.max(now, Date.now()));
  return {
    data,
    events,
    now,
    unread: events.filter((e) => e.inbox && !e.read && !e.archived).length,
    ...store,
  };
}
export type Journal = ReturnType<typeof useJournal>;
