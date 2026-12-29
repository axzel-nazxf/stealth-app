export const names = ['Free', 'Starter', 'Pro', 'Business'] as const;
export type Plan = (typeof names)[number];
export type Cycle = 'Monthly' | 'Annual';
export type Choice = { plan: Plan; cycle: Cycle };
export const resources = [
  'Projects',
  'Services',
  'Storage',
  'MySQL',
  'Buckets',
  'Domains',
  'Members',
] as const;
export type Usage = Record<(typeof resources)[number], number>;
type Tier = {
  monthly: number;
  cpu: number;
  memory: number;
  transfer: number;
  logs: number;
  limits: Usage;
};
export const tiers: Record<Plan, Tier> = {
  Free: {
    monthly: 0,
    cpu: 0.1,
    memory: 128,
    transfer: 2,
    logs: 1,
    limits: {
      Projects: 1,
      Services: 1,
      Storage: 250,
      MySQL: 0,
      Buckets: 1,
      Domains: 1,
      Members: 1,
    },
  },
  Starter: {
    monthly: 19000,
    cpu: 0.5,
    memory: 512,
    transfer: 20,
    logs: 3,
    limits: {
      Projects: 3,
      Services: 3,
      Storage: 2048,
      MySQL: 1,
      Buckets: 3,
      Domains: 3,
      Members: 1,
    },
  },
  Pro: {
    monthly: 49000,
    cpu: 1,
    memory: 1024,
    transfer: 100,
    logs: 7,
    limits: {
      Projects: 10,
      Services: 10,
      Storage: 10240,
      MySQL: 3,
      Buckets: 10,
      Domains: 10,
      Members: 5,
    },
  },
  Business: {
    monthly: 149000,
    cpu: 2,
    memory: 2048,
    transfer: 300,
    logs: 30,
    limits: {
      Projects: 25,
      Services: 25,
      Storage: 30720,
      MySQL: 10,
      Buckets: 25,
      Domains: 25,
      Members: 10,
    },
  },
};
export const day = 86400000;
export const today = () => Math.floor(Date.now() / day);
export const date = (n: number) =>
  new Date(n * day).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
export const money = (amount: number) => 'Rp' + amount.toLocaleString('id-ID');
export const price = (choice: Choice) =>
  tiers[choice.plan].monthly * (choice.cycle === 'Annual' ? 12 : 1);
export function periodEnd(
  start: number,
  cycle: Cycle,
  anchor = new Date(start * day).getUTCDate(),
) {
  const d = new Date(start * day);
  const month = d.getUTCMonth() + (cycle === 'Annual' ? 12 : 1);
  const last = new Date(
    Date.UTC(d.getUTCFullYear(), month + 1, 0),
  ).getUTCDate();
  return Date.UTC(d.getUTCFullYear(), month, Math.min(anchor, last)) / day;
}
export type Invoice = Choice & {
  id: string;
  issued: number;
  end: number;
  kind: string;
  subtotal: number;
  discount: number;
  total: number;
  coupon: string;
  workspace: string;
};
export type Subscription = Choice & {
  revision: number;
  start: number;
  end: number;
  anchor: number;
  offset: number;
  scheduled?: Choice;
  invoices: Invoice[];
  sent?: string[];
};
export function initial(): Subscription {
  return {
    revision: 0,
    plan: 'Free',
    cycle: 'Monthly',
    start: 0,
    end: 0,
    anchor: 0,
    offset: 0,
    invoices: [],
  };
}
export function over(plan: Plan, usage: Usage) {
  return resources.filter((key) => usage[key] > tiers[plan].limits[key]);
}
export function state(sub: Subscription, now: number) {
  if (sub.plan === 'Free') return 'Free';
  if (now < sub.end)
    return sub.scheduled?.plan === 'Free' ? 'Cancels at period end' : 'Active';
  const late = now - sub.end;
  return late >= 30
    ? 'Review required'
    : late >= 7
      ? 'Restricted'
      : late >= 3
        ? 'Suspended'
        : 'Payment due';
}
export function reconcile(sub: Subscription, now: number) {
  if (sub.scheduled?.plan === 'Free' && now >= sub.end)
    return {
      ...initial(),
      revision: sub.revision,
      invoices: sub.invoices,
      offset: sub.offset,
    };
  return sub;
}
export function reminder(sub: Subscription, now: number) {
  if (sub.plan === 'Free') return '';
  const remaining = sub.end - now;
  if (remaining <= 0) return state(sub, now);
  if (remaining > 7) return '';
  const days = remaining <= 1 ? 1 : remaining <= 3 ? 3 : 7;
  return (
    (sub.scheduled?.plan === 'Free' ? 'Cancellation' : 'Renewal') +
    ' within ' +
    days +
    (days === 1 ? ' day' : ' days')
  );
}
export function quote(
  sub: Subscription,
  choice: Choice,
  now: number,
  code = '',
) {
  if (choice.plan === 'Free')
    throw Error('Use cancellation to return to Free.');
  const active = sub.plan !== 'Free' && now < sub.end;
  if (active && (choice.cycle !== sub.cycle || price(choice) <= price(sub)))
    throw Error('Schedule this change at renewal.');
  const renewing = sub.plan !== 'Free' && !active;
  const kind = active
    ? 'Prorated upgrade'
    : renewing
      ? 'Renewal'
      : 'New subscription';
  const subtotal = active
    ? Math.round(
        ((price(choice) - price(sub)) * (sub.end - now)) /
          (sub.end - sub.start),
      )
    : price(choice);
  const coupon = code.trim().toUpperCase();
  if (coupon && coupon !== 'PREVIEW10') throw Error('Unknown preview coupon.');
  if (coupon && sub.invoices.some((i) => i.coupon === coupon))
    throw Error('Coupon already used in this workspace.');
  const discount = coupon ? Math.round(subtotal * 0.1) : 0;
  const anchor =
    active || now === sub.end ? sub.anchor : new Date(now * day).getUTCDate();
  const end = active ? sub.end : periodEnd(now, choice.cycle, anchor);
  return {
    kind,
    subtotal,
    discount,
    total: subtotal - discount,
    coupon,
    end,
    anchor,
  };
}
export function pay(
  sub: Subscription,
  choice: Choice,
  now: number,
  code: string,
  workspace: string,
) {
  const { anchor, ...amount } = quote(sub, choice, now, code);
  const invoice: Invoice = {
    ...choice,
    ...amount,
    workspace,
    issued: now,
    id: 'PRE-' + crypto.randomUUID().slice(0, 8).toUpperCase(),
  };
  return {
    ...sub,
    ...choice,
    anchor,
    start: now < sub.end ? sub.start : now,
    end: amount.end,
    scheduled: undefined,
    sent: amount.end === sub.end ? sub.sent : [],
    invoices: [invoice, ...sub.invoices],
  };
}
