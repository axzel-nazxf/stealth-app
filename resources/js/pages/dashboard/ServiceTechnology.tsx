import { Box, Database, Globe, Server, Tag } from 'lucide-react';
import type { Service } from './preview';
import './service-technology.css';

const technologies = {
  laravel: 'Laravel',
  python: 'Python',
  react: 'React',
  nodejs: 'Node.js',
  go: 'Go',
  nextjs: 'Next.js',
} as const;

export type Technology = keyof typeof technologies;

export function isTechnology(value: unknown): value is Technology {
  return typeof value === 'string' && Object.hasOwn(technologies, value);
}

export function technologyName(value: unknown) {
  return isTechnology(value) ? technologies[value] : undefined;
}

function TechnologyLogo({ technology }: { technology: Technology }) {
  return (
    <span className="sd-tech-logo" aria-hidden="true">
      {technologies[technology].slice(0, 2)}
    </span>
  );
}

export function ServiceIcon({
  kind,
  technology,
}: Pick<Service, 'kind' | 'technology'>) {
  if (kind !== 'MySQL' && isTechnology(technology)) {
    return <TechnologyLogo technology={technology} />;
  }
  const Icon =
    kind === 'MySQL'
      ? Database
      : kind === 'Worker'
        ? Box
        : kind === 'API'
          ? Server
          : Globe;
  return <Icon aria-hidden="true" />;
}

export function TechnologyPicker({ value }: { value?: Technology }) {
  return (
    <fieldset className="sd-tech-picker">
      <legend>Technology</legend>
      <p>Optional label for the project diagram and service list</p>
      <div className="sd-tech-choices">
        {(Object.keys(technologies) as Technology[]).map((id) => (
          <label key={id}>
            <input
              type="radio"
              name="technology"
              value={id}
              defaultChecked={value === id}
            />
            <span>
              <TechnologyLogo technology={id} />
              {technologies[id]}
            </span>
          </label>
        ))}
        <label className="sd-tech-none">
          <input
            type="radio"
            name="technology"
            value=""
            defaultChecked={!isTechnology(value)}
          />
          <span>
            <Tag aria-hidden="true" />
            No label
          </span>
        </label>
      </div>
    </fieldset>
  );
}
