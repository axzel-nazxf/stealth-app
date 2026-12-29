import { useEffect, useRef, useState } from 'react';
import { Copy, Download, Pause, Play, WrapText } from 'lucide-react';
import { releasesFor, runningAt, type Service, type Release } from './preview';

export type Stream = 'Build' | 'Deploy' | 'Runtime';
type Entry = {
  time: number;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
};
const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
function entries(
  service: Service,
  release: Release,
  stream: Stream,
  now: number,
  opened: number,
) {
  const rows: Entry[] = [];
  function log(time: number, message: string, level: Entry['level'] = 'INFO') {
    if (time <= now) rows.push({ time, message, level });
  }
  const start = release.at || opened - 60000;
  const duration = release.duration || 4000;
  if (stream === 'Build') {
    log(start, 'Preparing ' + service.kind + ' preview for ' + service.id);
    log(start + duration * 0.15, 'Checking configuration');
    log(start + duration * 0.32, 'Packaging release v' + release.version);
    log(start + duration * 0.5, 'Build complete');
  } else if (stream === 'Deploy') {
    log(start + duration * 0.5, 'Starting candidate v' + release.version);
    log(start + duration * 0.75, 'Checking service readiness');
    if (release.failed) {
      log(start + duration, 'Health check failed', 'ERROR');
      log(start + duration, 'Keeping previous release', 'WARN');
    } else log(start + duration, 'Release v' + release.version + ' ready');
  } else {
    for (const event of service.events ?? [])
      log(
        event.at,
        event.action + ' requested',
        event.action === 'Stop' ? 'WARN' : 'INFO',
      );
    for (const r of releasesFor(service))
      if (r.at)
        log(
          r.at + r.duration,
          r.failed ? 'Candidate rejected' : 'Activated v' + r.version,
          r.failed ? 'WARN' : 'INFO',
        );
    const end = Math.floor(now / 5000) * 5000;
    for (let i = 0; i < 120; i++) {
      const time = end - i * 5000;
      if (runningAt(service, time))
        log(
          time,
          service.kind === 'MySQL'
            ? 'Database accepting connections'
            : service.kind === 'Worker'
              ? 'Polling job queue'
              : 'GET /health 200 · ' + (8 + ((time / 5000) % 19)) + ' ms',
        );
    }
    if (!rows.length) log(opened, 'Service stopped', 'WARN');
  }
  return rows.sort((a, b) => a.time - b.time);
}
export function ServiceLogs({
  service,
  initial,
  version,
  select,
}: {
  service: Service;
  initial: Stream;
  version: number;
  select: (v: number) => void;
}) {
  const [opened] = useState(Date.now);
  const [now, setNow] = useState(opened);
  const [stream, setStream] = useState(initial);
  const [paused, setPaused] = useState(false);
  const [follow, setFollow] = useState(true);
  const [wrap, setWrap] = useState(true);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('All');
  const [notice, setNotice] = useState('');
  const view = useRef<HTMLDivElement>(null);
  const releases = releasesFor(service);
  const release = releases.find((r) => r.version === version) ?? releases[0];
  const rows = entries(service, release, stream, now, opened).filter(
    (row) =>
      (level === 'All' || level === row.level) &&
      row.message.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const text = rows
    .map((row) => [clock.format(row.time), row.level, row.message].join('  '))
    .join('\n');
  useEffect(() => {
    if (paused) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [paused]);
  useEffect(() => {
    if (follow && view.current)
      view.current.scrollTop = view.current.scrollHeight;
  }, [text, follow, stream]);
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = service.id + '-' + stream.toLowerCase() + '.log';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <div className="sv-actions">
        {(['Build', 'Deploy', 'Runtime'] as const).map((s) => (
          <button
            key={s}
            aria-pressed={stream === s}
            onClick={() => {
              setStream(s);
              setQuery('');
              setLevel('All');
              setNotice('');
            }}
          >
            {s}
          </button>
        ))}
        {stream !== 'Runtime' && (
          <select
            aria-label="Log release"
            value={release.version}
            onChange={(e) => {
              setLevel('All');
              setQuery('');
              setNotice('');
              select(Number(e.target.value));
            }}
          >
            {releases.map((r) => (
              <option key={r.version} value={r.version}>
                v{r.version}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="sv-filters">
        <input
          type="search"
          aria-label="Search logs"
          placeholder="Search logs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Log level"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          <option value="All">All levels</option>
          <option>INFO</option>
          <option>WARN</option>
          <option>ERROR</option>
        </select>
      </div>
      <div
        className="sv-console"
        data-wrap={wrap}
        aria-label="Simulated logs"
        role="region"
        tabIndex={0}
        ref={view}
      >
        {rows.length ? (
          rows.map((row, index) => (
            <div key={row.time + ':' + index}>
              <time>{clock.format(row.time)}</time>
              <b data-level={row.level}>{row.level}</b>
              <span>{row.message}</span>
            </div>
          ))
        ) : (
          <p>
            {query || level !== 'All'
              ? 'No matching entries.'
              : 'Waiting for log entries…'}
          </p>
        )}
      </div>
      <div className="sv-actions">
        <button
          aria-label={paused ? 'Resume logs' : 'Pause logs'}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play /> : <Pause />}
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button aria-pressed={follow} onClick={() => setFollow(!follow)}>
          Follow
        </button>
        <button
          disabled={!text}
          aria-label="Copy logs"
          title="Copy logs"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setNotice('Filtered logs copied.');
            } catch {
              setNotice('Clipboard unavailable. Download the logs instead.');
            }
          }}
        >
          <Copy />
        </button>
        <button
          aria-pressed={wrap}
          aria-label="Wrap lines"
          title="Wrap lines"
          onClick={() => setWrap(!wrap)}
        >
          <WrapText />
        </button>
        <button
          disabled={!text}
          aria-label="Download logs"
          title="Download logs"
          onClick={download}
        >
          <Download />
        </button>
      </div>
      <p role="status">
        {notice ||
          'Simulated ' +
            stream.toLowerCase() +
            ' logs · ' +
            rows.length +
            ' entries · Local time'}
      </p>
    </>
  );
}
