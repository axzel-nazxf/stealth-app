import type { Technology } from './ServiceTechnology';

export const sources = [
  'GitHub repository',
  'Upload files',
  'Docker image',
  'Template',
  'MySQL',
  'Empty project',
] as const;
export type Project = {
  siteId?: string;
  name: string;
  services: string[];
  source: string;
  history: string[];
  paused: boolean;
  layout?: Service[];
  links?: Connection[];
};
export type Service = {
  network?: import('./network/routes').Network;
  databaseId?: string;
  id: string;
  kind: string;
  technology?: Technology;
  x: number;
  y: number;
  mobile?: { x: number; y: number };
  stopped: boolean;
  releases?: Release[];
  events?: RuntimeEvent[];
  limits?: { cpu: number; memory: number; policy: string };
};
export type Release = {
  version: number;
  at: number;
  action: string;
  failed: boolean;
  duration: number;
};
export type RuntimeEvent = { at: number; action: 'Start' | 'Stop' | 'Restart' };
export function recordAction(
  service: Service,
  action: RuntimeEvent['action'],
  at = Date.now(),
): Service {
  return {
    ...service,
    stopped: action === 'Stop',
    events: [{ at, action }, ...(service.events ?? [])].slice(0, 200),
  };
}
export function runningAt(service: Service, at: number) {
  const event = service.events?.find((e) => e.at <= at);
  if (event) return event.action !== 'Stop';
  return service.events?.length
    ? service.events.at(-1)?.action !== 'Start'
    : !service.stopped;
}
export function releasesFor(service: Service): Release[] {
  return (
    service.releases ?? [
      {
        version: 1,
        at: 0,
        action: 'Initial preview',
        failed: false,
        duration: 0,
      },
    ]
  );
}
export function releaseState(release: Release, now: number) {
  const elapsed = now - release.at;
  if (elapsed < release.duration / 2) return 'Building';
  if (elapsed < release.duration) return 'Deploying';
  return release.failed ? 'Failed' : 'Ready';
}
export function deployService(
  service: Service,
  action: string,
  failed = false,
  at = Date.now(),
): Service {
  const previous = releasesFor(service);
  const next = {
    version: previous[0].version + 1,
    at,
    action,
    failed,
    duration: 4000,
  };
  return {
    ...(service.stopped && !failed
      ? recordAction(service, 'Start', at)
      : service),
    releases: [next, ...previous].slice(0, 100),
  };
}
export type Connection = { source: string; target: string };
export type Member = { name: string; role: 'Member' | 'Viewer' };
export type Workspace = {
  defaultSource?: (typeof sources)[number];
  id: string;
  name: string;
  projects: Project[];
  members: Member[];
};
export const startPages = [
  'Overview',
  'Projects',
  'Deployments',
  'Monitoring',
] as const;
export type Preview = {
  active: string;
  spaces: Workspace[];
  nickname?: string;
  startPage?: (typeof startPages)[number];
};
export function personal(projects: Project[] = []): Preview {
  return {
    active: 'personal',
    spaces: [
      { id: 'personal', name: 'Personal workspace', projects, members: [] },
    ],
  };
}

export function arrange(index: number) {
  const column = index % 3;
  return {
    x: column * 304,
    y: Math.floor(index / 3) * 304 + (column === 1 ? 0 : 112),
  };
}
export function arrangeMobile(index: number) {
  return {
    x: Math.floor(index / 3) * 288 + (index % 3 === 1 ? 48 : 0),
    y: (index % 3) * 160,
  };
}
export function servicesFor(project: Project): Service[] {
  return (
    project.layout ??
    project.services.map((id, index) => ({
      id,
      kind:
        id === 'MySQL'
          ? 'MySQL'
          : id === 'Worker'
            ? 'Worker'
            : id === 'Website'
              ? 'Static site'
              : id === 'API'
                ? 'API'
                : 'Web app',
      ...arrange(index),
      stopped: project.paused,
    }))
  );
}
export function linksFor(project: Project): Connection[] {
  return (
    project.links ??
    project.services
      .slice(1)
      .map((target, index) => ({ source: project.services[index], target }))
  );
}
const sampleTechnologies: Record<
  string,
  Partial<Record<string, Technology>>
> = {
  'atlas-store': { Storefront: 'react', API: 'laravel' },
  'relay-api': { API: 'go', Worker: 'python' },
  'field-notes': { Website: 'nextjs' },
};

export const examples: Project[] = [
  {
    name: 'atlas-store',
    services: ['Storefront', 'API', 'MySQL'],
    source: 'GitHub repository',
    history: ['Update checkout totals', 'Add product search'],
    paused: false,
  },
  {
    name: 'relay-api',
    services: ['API', 'Worker'],
    source: 'Docker image',
    history: ['Publish worker image'],
    paused: false,
  },
  {
    name: 'field-notes',
    services: ['Website'],
    source: 'Upload files',
    history: ['Replace cover images'],
    paused: true,
  },
].map((project) => ({
  ...project,
  layout: servicesFor(project).map((service) => ({
    ...service,
    technology: sampleTechnologies[project.name]?.[service.id],
  })),
}));
export function createPreview(name: string, source: string): Project {
  const services =
    source === 'Empty project'
      ? []
      : [
          source === 'MySQL'
            ? 'MySQL'
            : source === 'Upload files'
              ? 'Website'
              : 'App',
        ];
  return {
    name,
    source,
    services,
    history: services.length ? ['Initial deployment'] : [],
    paused: false,
  };
}
function validateProjects(value: unknown) {
  if (
    !Array.isArray(value) ||
    !value.every(
      (item) =>
        item &&
        typeof item.name === 'string' &&
        typeof item.source === 'string' &&
        typeof item.paused === 'boolean' &&
        (item.layout === undefined ||
          (Array.isArray(item.layout) &&
            item.layout.every(
              (s: Service) =>
                typeof s.id === 'string' &&
                typeof s.kind === 'string' &&
                (s.network === undefined ||
                  (Number.isInteger(s.network.port) &&
                    s.network.port > 0 &&
                    s.network.port <= 65535 &&
                    Array.isArray(s.network.domains) &&
                    s.network.domains.every(
                      (d) =>
                        typeof d.host === 'string' &&
                        typeof d.generated === 'boolean' &&
                        (!d.dns ||
                          (typeof d.dns.address === 'string' &&
                            typeof d.dns.ownership === 'string')),
                    ) &&
                    (!s.network.primary ||
                      s.network.domains.some(
                        (d) => d.host === s.network?.primary,
                      )))) &&
                (s.releases === undefined ||
                  (Array.isArray(s.releases) &&
                    s.releases.length > 0 &&
                    s.releases.every(
                      (r) =>
                        typeof r.action === 'string' &&
                        Number.isFinite(r.version) &&
                        Number.isFinite(r.at) &&
                        Number.isFinite(r.duration) &&
                        typeof r.failed === 'boolean',
                    ))) &&
                (s.events === undefined ||
                  (Array.isArray(s.events) &&
                    s.events.every(
                      (e) =>
                        Number.isFinite(e.at) &&
                        ['Start', 'Stop', 'Restart'].includes(e.action),
                    ))) &&
                (s.limits === undefined ||
                  (Number.isFinite(s.limits.cpu) &&
                    Number.isFinite(s.limits.memory) &&
                    typeof s.limits.policy === 'string')) &&
                Number.isFinite(s.x) &&
                Number.isFinite(s.y) &&
                (s.mobile === undefined ||
                  (Number.isFinite(s.mobile.x) &&
                    Number.isFinite(s.mobile.y))) &&
                typeof s.stopped === 'boolean',
            ))) &&
        (item.links === undefined ||
          (Array.isArray(item.links) &&
            item.links.every(
              (e: Connection) =>
                typeof e.source === 'string' && typeof e.target === 'string',
            ))) &&
        [item.services, item.history].every(
          (list) =>
            Array.isArray(list) && list.every((x) => typeof x === 'string'),
        ),
    )
  )
    throw new Error('Invalid preview');
  return value as Project[];
}
export function loadPreview(key: string): Preview {
  const stored = localStorage.getItem(key);
  if (stored === null)
    return personal(
      validateProjects(
        JSON.parse(localStorage.getItem(key.replace('v2:', 'v1:')) ?? '[]'),
      ),
    );
  const data: Preview = JSON.parse(stored);
  if (typeof data.nickname !== 'string') delete data.nickname;
  if (data.startPage && !startPages.includes(data.startPage))
    delete data.startPage;
  if (
    !Array.isArray(data.spaces) ||
    !data.spaces.some((w) => w.id === data.active) ||
    !data.spaces.some((w) => w.id === 'personal')
  )
    throw new Error('Invalid workspace');
  for (const space of data.spaces) {
    if (space.defaultSource && !sources.includes(space.defaultSource))
      delete space.defaultSource;
    if (
      typeof space.id !== 'string' ||
      typeof space.name !== 'string' ||
      !Array.isArray(space.members) ||
      !space.members.every(
        (m) =>
          typeof m.name === 'string' && ['Member', 'Viewer'].includes(m.role),
      )
    )
      throw new Error('Invalid team');
    validateProjects(space.projects);
  }
  return data;
}
