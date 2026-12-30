import { Link } from '@inertiajs/react';
import { ArrowUpRight, Search, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { StealthMark } from '@/components/StealthMark';
import type { Section } from './DashboardSection';

export function PageSearch({
  sections,
  close,
}: {
  sections: Section[];
  close: () => void;
}) {
  const [query, setQuery] = useState('');
  const results = sections.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div
      onKeyDown={(event) => {
        if (
          !['ArrowDown', 'ArrowUp'].includes(event.key) ||
          event.nativeEvent.isComposing
        )
          return;
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>('input, a'),
        );
        const index = items.indexOf(event.target as HTMLElement);
        if (index < 0 || items.length === 1) return;
        event.preventDefault();
        items[
          (index + items.length + (event.key === 'ArrowDown' ? 1 : -1)) %
            items.length
        ]?.focus();
      }}
    >
      <label className="sd-filter">
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label="Find a page"
          placeholder="Find a page"
          value={query}
          data-initial-focus
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing)
              document
                .querySelector<HTMLAnchorElement>('.sd-results a')
                ?.click();
          }}
        />
      </label>
      <div className="sd-results">
        {results.map((item) => (
          <Link
            key={item.key}
            href={item.url}
            onClick={close}
            onSuccess={() =>
              document
                .getElementById('sd-content')
                ?.focus({ preventScroll: true })
            }
          >
            {item.title}
            <ArrowUpRight aria-hidden="true" />
          </Link>
        ))}
        {!results.length && <p role="status">No matching pages</p>}
      </div>
    </div>
  );
}

export function Filter({
  query,
  change,
  label,
}: {
  query: string;
  change: (q: string) => void;
  label: string;
}) {
  return (
    <label className="sd-filter">
      <Search aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={query}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}

export function ProjectGraphic() {
  return (
    <div className="sp-graphic" aria-hidden="true">
      <svg
        viewBox="0 0 360 216"
        fill="none"
        strokeLinejoin="round"
        strokeWidth="1.2"
      >
        <g stroke="var(--line)" strokeDasharray="3 4">
          {[-2, -1, 0, 1, 2].map((n) => (
            <path
              key={n}
              transform={'translate(' + n * 68 + ' 0)'}
              d="M20 27 340 211M20 211 340 27"
            />
          ))}
        </g>
        <path
          d="m7 58 103 60-58 34v24m301-118-103 60 58 34v24M110 118h140"
          stroke="var(--blue)"
        />
        {[
          [52, 84],
          [308, 84],
          [52, 176],
          [308, 176],
        ].map(([x, y]) => (
          <g
            key={x + '-' + y}
            transform={'translate(' + x + ' ' + y + ')'}
            stroke="var(--blue)"
          >
            <path fill="var(--surface)" d="m0-7 12 7-12 7-12-7z" />
            <path fill="var(--blue)" d="m0-2 4 2-4 2-4-2z" />
          </g>
        ))}
        {[147, 124, 101].map((y, index) => (
          <g
            key={y}
            transform={'translate(180 ' + y + ')'}
            stroke="var(--blue)"
          >
            <path
              fill="var(--blue-wash)"
              d="m-72 0 72 41 72-41v12L0 53l-72-41z"
            />
            <path fill="var(--blue)" opacity=".24" d="M0 41 72 0v12L0 53z" />
            <path
              fill={index === 2 ? 'var(--blue)' : 'var(--surface)'}
              d="M0-41 72 0 0 41-72 0z"
            />
            <path d="M0 41v12m12-13 19-11" />
            <path d="m-60 13 5 3m4 2 5 3" strokeWidth="2" />
          </g>
        ))}
      </svg>
      <StealthMark />
    </div>
  );
}

export function ResourceStart({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="sd-start">
      <span className="sd-resource-icon">
        <Icon aria-hidden="true" />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
