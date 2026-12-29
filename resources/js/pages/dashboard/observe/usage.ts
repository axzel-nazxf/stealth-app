import { runningAt, type Service } from '../preview';

export function seedFor(id: string) {
  return Array.from(id).reduce((n, c) => n + c.charCodeAt(0), 0);
}
export function wave(x: number) {
  return (
    0.35 * Math.sin(x / 6) +
    0.18 * Math.cos(x / 2) +
    0.26 * Math.sin(x * 2.31) +
    0.21 * Math.cos(x / 13)
  );
}
export function usage(s: Service, time: number) {
  const x = Math.floor(time / 30000) + seedFor(s.id);
  const live = runningAt(s, time);
  const cpu = s.limits?.cpu ?? 1;
  const memory = s.limits?.memory ?? 512;
  return {
    CPU: live ? Number((cpu * (0.35 + 0.29 * wave(x))).toFixed(3)) : 0,
    Memory: live
      ? Number((memory * (0.58 + 0.12 * wave(x + 14))).toFixed(1))
      : 0,
  };
}
export function percent(s: Service, name: 'CPU' | 'Memory', time: number) {
  return Math.round(
    (usage(s, time)[name] * 100) /
      (name === 'CPU' ? (s.limits?.cpu ?? 1) : (s.limits?.memory ?? 512)),
  );
}
