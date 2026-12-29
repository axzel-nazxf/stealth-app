import { servicesFor, type Workspace } from '../preview';
import { loadStorage, total } from '../storage/objects';
import { load } from '../mysql/model';
import type { Usage } from './plans';

export async function measure(scope: string, space: Workspace): Promise<Usage> {
  const [files, sql] = await Promise.all([loadStorage(scope), load(scope)]);
  const services = space.projects.flatMap(servicesFor);
  const standalone = services.filter(
    (s) =>
      s.kind === 'MySQL' && !sql.databases.some((db) => db.id === s.databaseId),
  );
  return {
    Projects: space.projects.length,
    Services: services.length,
    Storage: files.buckets.reduce((n, b) => n + total(b.items), 0) / 1048576,
    MySQL: sql.databases.length + standalone.length,
    Buckets: files.buckets.length,
    Domains: services.reduce((n, s) => n + (s.network?.domains.length ?? 0), 0),
    Members: space.members.length + 1,
  };
}
export function size(mb: number) {
  if (mb >= 1024) return Number((mb / 1024).toFixed(2)) + ' GB';
  if (mb > 0 && mb < 1) return Math.ceil(mb * 1024) + ' KB';
  return Number(mb.toFixed(2)) + ' MB';
}
