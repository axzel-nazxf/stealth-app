import { openDB } from 'idb';
import {
  initial,
  reconcile,
  reminder,
  today,
  type Subscription,
} from './plans';
const table = 'subscriptions';
const open = () =>
  openDB('stealth-billing-preview', 1, {
    upgrade(db) {
      db.createObjectStore(table);
    },
  });
export async function loadBilling(scope: string): Promise<Subscription> {
  const db = await open();
  try {
    return (await db.get(table, scope)) ?? initial();
  } finally {
    db.close();
  }
}
export async function write(scope: string, next: Subscription, remove = false) {
  const db = await open();
  try {
    const tx = db.transaction(table, 'readwrite');
    const prior = await tx.store.get(scope);
    if ((prior?.revision ?? 0) !== next.revision)
      throw Error('Billing changed in another tab. Reload before continuing.');
    const saved = { ...next, revision: next.revision + 1 };
    await Promise.all([
      remove ? tx.store.delete(scope) : tx.store.put(saved, scope),
      tx.done,
    ]);
    return saved;
  } finally {
    db.close();
  }
}
export function settle(sub: Subscription) {
  const now = today() + sub.offset;
  const next = reconcile(sub, now);
  const notice = reminder(next, now);
  if (sub.plan !== next.plan)
    return { next, message: 'Subscription ended. Returned to Free.' };
  const sent = next.sent ?? [];
  if (!notice || sent.includes(notice)) return { next, message: '' };
  return { next: { ...next, sent: [...sent, notice] }, message: notice };
}
