import {
  linksFor,
  servicesFor,
  type Project,
  type Workspace,
} from '../preview';

export const categories = [
  'Deployments',
  'Services',
  'Monitoring',
  'Networking',
  'Projects',
  'Storage',
  'Databases',
  'Workspace',
  'Billing',
] as const;
export type Category = (typeof categories)[number];
export type Notice =
  'Incidents' | 'Recoveries' | 'Deployments' | 'Changes' | 'Billing';
export type Entry = {
  category: Category;
  message: string;
  project?: string;
  service?: string;
  notice?: Notice;
  at?: number;
};
export type Recorded = Entry & {
  id: string;
  at: number;
  read: boolean;
  archived: boolean;
  inbox: boolean;
};

export function changes(before: Workspace, after: Workspace) {
  const events: Entry[] = [];
  if (before.defaultSource !== after.defaultSource)
    events.push({
      category: 'Workspace',
      message: 'Default project source changed',
      notice: 'Changes',
    });
  if (before.name !== after.name)
    events.push({ category: 'Workspace', message: 'Workspace renamed' });
  if (before.members !== after.members)
    events.push({
      category: 'Workspace',
      message: 'Workspace members updated',
    });
  for (const p of before.projects) {
    if (!after.projects.some((next) => next.name === p.name))
      events.push({
        project: p.name,
        category: 'Projects',
        message: 'Project deleted',
        notice: 'Changes',
      });
  }
  for (const p of after.projects) {
    const prior = before.projects.find((prev) => prev.name === p.name);
    if (!prior)
      events.push({
        project: p.name,
        category: 'Projects',
        message: 'Project added',
        notice: 'Changes',
      });
    else if (prior !== p) events.push(...projectChanges(prior, p));
  }
  return events;
}
function projectChanges(before: Project, after: Project) {
  const events: Entry[] = [];
  const project = after.name;
  const old = servicesFor(before);
  const next = servicesFor(after);
  for (const s of old)
    if (!next.some((n) => n.id === s.id))
      events.push({
        category: 'Services',
        message: 'Service removed',
        project,
        service: s.id,
        notice: 'Changes',
      });
  for (const current of next) {
    const service = current.id;
    const prior = old.find((s) => s.id === service);
    const log = (
      category: Category,
      message: string,
      notice?: Notice,
      at?: number,
    ) => events.push({ category, message, project, service, notice, at });
    if (!prior) {
      log('Services', 'Service added', 'Changes');
      continue;
    }
    const action = current.events?.[0];
    if (action && action !== prior.events?.[0]) {
      if (action.action === 'Stop')
        log('Services', 'Service stopped', 'Incidents');
      else if (action.action === 'Restart')
        log('Services', 'Service restarted', 'Changes');
      else log('Services', 'Service started', 'Recoveries');
    }
    const release = current.releases?.[0];
    if (release && release.version !== prior.releases?.[0]?.version) {
      const label = 'v' + release.version;
      log('Deployments', release.action + ' · ' + label, undefined, release.at);
      log(
        'Deployments',
        release.failed
          ? 'Health check failed · ' + label
          : 'Deployment ready · ' + label,
        release.failed
          ? 'Incidents'
          : prior.releases?.[0]?.failed
            ? 'Recoveries'
            : 'Deployments',
        release.at + release.duration,
      );
    }
    if (current.limits !== prior.limits)
      log('Services', 'Resource limits updated', 'Changes');
    if (current.databaseId !== prior.databaseId)
      log(
        'Databases',
        current.databaseId ? 'Database linked' : 'Database unlinked',
        'Changes',
      );
    if (current.network !== prior.network && current.network) {
      const net = current.network,
        oldNet = prior.network;
      const count = oldNet?.domains.length ?? 0;
      const checked = net.domains.find(
        (d) =>
          d.dns &&
          d.dns !== oldNet?.domains.find((x) => x.host === d.host)?.dns,
      );
      if (checked) log('Networking', 'Local DNS records checked', 'Changes');
      else if (net.domains.length !== count)
        log(
          'Networking',
          net.domains.length > count ? 'Domain added' : 'Domain removed',
          'Changes',
        );
      else if (net.primary !== oldNet?.primary)
        log('Networking', 'Domain redirects updated', 'Changes');
      else log('Networking', 'Target port updated', 'Changes');
    }
  }
  const oldLinks = linksFor(before),
    newLinks = linksFor(after);
  if (oldLinks.length !== newLinks.length)
    events.push({
      project,
      category: 'Networking',
      message:
        newLinks.length > oldLinks.length
          ? 'Private connection added'
          : 'Private connection removed',
      notice: 'Changes',
    });
  return events;
}
