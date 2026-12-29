import { parse } from 'tldts';
import { servicesFor, type Project, type Service } from '../preview';

export type Domain = {
  host: string;
  generated: boolean;
  dns?: { address: string; ownership: string };
};
export type Network = {
  port: number;
  domains: Domain[];
  primary?: string;
};

export function isHttp(service: Service) {
  return service.kind !== 'Worker' && service.kind !== 'MySQL';
}
export function network(service: Service): Network {
  return (
    service.network ?? {
      port:
        service.kind === 'MySQL'
          ? 3306
          : service.kind === 'Static site'
            ? 80
            : 3000,
      domains: [],
    }
  );
}
export function occupied(projects: Project[]) {
  return new Set(
    projects.flatMap((p) =>
      servicesFor(p).flatMap((s) => network(s).domains.map((d) => d.host)),
    ),
  );
}
export function normalize(input: string) {
  const value = input.trim().toLowerCase().replace(/\.$/, '');
  if (!/^[\p{L}\p{N}.-]+$/u.test(value)) return '';
  try {
    const host = new URL('https://' + value).hostname;
    const info = parse(host);
    if (
      !info.domain ||
      info.isIp ||
      host.length > 244 ||
      !host
        .split('.')
        .every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) ||
      /(^|\.)(localhost|local|internal|invalid|stealth\.test)$/.test(host)
    )
      return '';
    return host;
  } catch {
    return '';
  }
}
export function records(host: string) {
  const apex = parse(host).domain === host;
  return [
    {
      name: host,
      type: apex ? 'A' : 'CNAME',
      value: apex ? '192.0.2.1' : 'edge.stealth.test',
    },
    { name: '_stealth.' + host, type: 'TXT', value: 'stealth-preview=' + host },
  ];
}
export function verified(domain: Domain) {
  if (domain.generated) return true;
  const [target, ownership] = records(domain.host);
  return (
    domain.dns?.address === target.value &&
    domain.dns?.ownership === ownership.value
  );
}
export function state(domain: Domain) {
  return verified(domain)
    ? 'Ready'
    : domain.dns
      ? 'DNS mismatch'
      : 'Awaiting DNS';
}
export function generate(project: string, service: string, used: Set<string>) {
  const label =
    (project + '-' + service)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 52)
      .replace(/^-+|-+$/g, '') || 'app';
  let n = 1,
    host = label + '.stealth.test';
  while (used.has(host)) host = label + '-' + ++n + '.stealth.test';
  return host;
}
export function privateHost(service: Service) {
  const name = service.id
    .toLowerCase()
    .replaceAll('-', '-h')
    .replaceAll('_', '-u');
  return name + '.internal';
}
export function diagnose(
  service: Service,
  domain: Domain,
  protocol: string,
  path: string,
) {
  if (!verified(domain)) return 'Blocked · DNS records do not match yet.';
  const net = network(service);
  const primary = net.primary ?? domain.host;
  if (primary !== domain.host || protocol === 'http')
    return '308 · Redirect to https://' + primary + path;
  if (service.stopped) return '503 · ' + service.id + ' is stopped.';
  return 'Forward to ' + privateHost(service) + ':' + net.port + path;
}
