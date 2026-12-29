import { useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { init, use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import { runningAt, type Service } from './preview';
import { usage, seedFor, wave } from './observe/usage';
use([
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  SVGRenderer,
]);

const ranges = {
  '15m': 15,
  '1h': 60,
  '6h': 360,
  '24h': 1440,
  '7d': 10080,
  '30d': 43200,
};
type Range = keyof typeof ranges;
type Series = { name: string; unit: string; values: number[]; limit?: number };
type WindowRange = { start: number; end: number };
function sample(
  service: Service,
  now: number,
  range: Range,
  custom?: WindowRange,
) {
  const count = 120;
  const step =
    (custom ? custom.end - custom.start : ranges[range] * 60000) / count;
  const times = Array.from({ length: count + 1 }, (_, i) =>
    custom
      ? custom.start + i * step
      : i === count
        ? now
        : Math.floor(now / step) * step - (count - i) * step,
  );
  const seed = seedFor(service.id);
  const cpu = service.limits?.cpu ?? 1;
  const memory = service.limits?.memory ?? 512;
  const live = times.map((t) => runningAt(service, t));
  function metric(
    name: string,
    unit: string,
    base: number,
    spread: number,
    phase: number,
    limit?: number,
  ): Series {
    return {
      name,
      unit,
      limit,
      values: times.map((time, i) => {
        if (!live[i]) return 0;
        const x = Math.floor(time / step) + seed + phase;
        if (name === 'CPU' || name === 'Memory')
          return usage(service, time)[name];
        return Number(Math.max(0, base + spread * wave(x)).toFixed(1));
      }),
    };
  }
  const charts = [
    metric('CPU', 'vCPU', cpu * 0.35, cpu * 0.29, 0, cpu),
    metric('Memory', 'MB', memory * 0.58, memory * 0.12, 14, memory),
    metric('Network in', 'KB/s', 82, 72, 5),
    metric('Network out', 'KB/s', 154, 142, 10),
    metric('Disk reads', 'KB/s', 25, 23, 22),
    metric('Disk writes', 'KB/s', 18, 17, 53),
  ];
  if (service.kind !== 'MySQL' && service.kind !== 'Worker')
    charts.push(
      metric('HTTP requests', 'req/s', 29, 28, 0),
      metric('Response time', 'ms', 95, 90, 18),
      metric('Error rate', '%', 0.2, 0.55, 26, 100),
    );
  const markers = (service.releases ?? [])
    .filter((r) => r.at >= times[0] && r.at <= now)
    .map((r) => ({ xAxis: r.at, name: 'v' + r.version }));
  return {
    charts,
    times,
    markers,
    uptime: (100 * live.filter(Boolean).length) / live.length,
    restarts:
      service.events?.filter(
        (e) => e.action === 'Restart' && e.at >= times[0] && e.at <= now,
      ).length ?? 0,
  };
}
function Chart({
  series,
  model,
  focus,
  toggle,
}: {
  series: Series;
  model: ReturnType<typeof sample>;
  focus: boolean;
  toggle: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof init> | null>(null);
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const element = container.current!;
    const chart = init(element, undefined, { renderer: 'svg' });
    instance.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      chart.dispose();
    };
  }, []);
  useEffect(() => {
    const style = getComputedStyle(container.current!);
    const color = (prop: string) => style.getPropertyValue('--' + prop).trim();
    const muted = color('muted'),
      accent = color('blue');
    const line = { color: color('line'), type: 'dashed' };
    instance.current?.setOption({
      animation: false,
      grid: { top: 14, left: 40, right: 14, bottom: 32 },
      tooltip: {
        trigger: 'axis',
        confine: true,
        renderMode: 'richText',
        backgroundColor: color('surface'),
        borderColor: color('line'),
        textStyle: { color: color('ink'), fontSize: 12 },
      },
      dataZoom: [
        {
          type: 'inside',
          zoomOnMouseWheel: 'ctrl',
          moveOnMouseMove: true,
          filterMode: 'none',
          preventDefaultMouseMove: false,
        },
      ],
      xAxis: {
        type: 'time',
        min: model.times[0],
        max: model.times.at(-1),
        splitNumber: 3,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { fontSize: 10, color: muted, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: series.name === 'Error rate' ? undefined : series.limit,
        splitNumber: 3,
        axisLabel: { color: muted, fontSize: 10, hideOverlap: true },
        splitLine: { lineStyle: line },
      },
      series: [
        {
          name: series.name + ' (' + series.unit + ')',
          type: 'line',
          symbol: 'none',
          lineStyle: { color: accent, width: 1.6 },
          itemStyle: { color: accent },
          areaStyle: { color: accent, opacity: 0.06 },
          data: model.times.map((t, i) => [t, series.values[i]]),
          markLine: {
            silent: true,
            symbol: 'none',
            label: { show: false },
            lineStyle: { color: muted, width: 1, type: 'dashed' },
            data: model.markers,
          },
        },
      ],
    });
  }, [series, model, resolvedTheme]);
  const label = series.name + ' · ' + series.values.at(-1) + ' ' + series.unit;
  return (
    <div className="sv-chart">
      <div className="sd-line">
        <strong>{series.name}</strong>
        <button
          aria-label={(focus ? 'Restore ' : 'Expand ') + series.name}
          onClick={toggle}
        >
          {focus ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <p>
        {series.values.at(-1)} {series.unit}
        {series.limit && series.unit !== '%'
          ? ' / ' + series.limit + ' ' + series.unit
          : ''}
      </p>
      <div role="img" aria-label={label} ref={container} />
    </div>
  );
}
export default function Metrics({ service }: { service: Service }) {
  const [range, setRange] = useState<Range>('1h');
  const [interval, setIntervalSeconds] = useState(15);
  const [now, setNow] = useState(Date.now);
  const [focus, setFocus] = useState('');
  const [custom, setCustom] = useState<WindowRange>();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!interval || custom) return;
    const timer = setInterval(() => setNow(Date.now()), interval * 1000);
    return () => clearInterval(timer);
  }, [interval, custom]);
  const model = useMemo(
    () => sample(service, custom?.end ?? now, range, custom),
    [service, now, range, custom],
  );
  return (
    <>
      <div className="sv-actions sv-time">
        {(Object.keys(ranges) as Range[]).map((r) => (
          <button
            key={r}
            aria-pressed={!custom && r === range}
            onClick={() => {
              setCustom(undefined);
              setEditing(false);
              setError('');
              setRange(r);
              setNow(Date.now());
            }}
          >
            {r}
          </button>
        ))}
        <button
          aria-expanded={editing}
          aria-pressed={!!custom}
          onClick={() => {
            setEditing(!editing);
            setError('');
          }}
        >
          Custom
        </button>
        <select
          disabled={!!custom}
          aria-label="Refresh interval"
          value={interval}
          onChange={(e) => setIntervalSeconds(Number(e.target.value))}
        >
          {[0, 5, 15, 30, 60].map((v) => (
            <option key={v} value={v}>
              {v ? v + 's' : 'Manual'}
            </option>
          ))}
        </select>
        <button
          aria-label="Refresh metrics"
          disabled={!!custom}
          title="Refresh metrics"
          onClick={() => setNow(Date.now())}
        >
          <RefreshCw />
        </button>
      </div>
      {editing && (
        <form
          className="sv-period"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const start = new Date(fields.get('from') as string).getTime(),
              end = new Date(fields.get('to') as string).getTime();
            if (
              !(end > start) ||
              end > Date.now() ||
              end - start > 30 * 86400000
            )
              return setError(
                'Choose past times in order, up to 30 days apart.',
              );
            setCustom({ start, end });
            setError('');
            setEditing(false);
          }}
        >
          <label>
            Start time
            <input type="datetime-local" name="from" required />
          </label>
          <label>
            End time
            <input type="datetime-local" name="to" required />
          </label>
          <button className="sd-border">Apply range</button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
      {custom && (
        <p>
          {new Date(custom.start).toLocaleString('en-GB')} to{' '}
          {new Date(custom.end).toLocaleString('en-GB')} · Choose a preset to
          resume live refresh.
        </p>
      )}
      <p>
        Simulated usage · {model.uptime.toFixed(1)}% sampled uptime ·{' '}
        {model.restarts} {model.restarts === 1 ? 'restart' : 'restarts'}
      </p>
      <div className="sv-charts" data-focus={!!focus}>
        {model.charts
          .filter((c) => !focus || focus === c.name)
          .map((c) => (
            <Chart
              key={c.name}
              series={c}
              model={model}
              focus={!!focus}
              toggle={() => setFocus(focus ? '' : c.name)}
            />
          ))}
      </div>
      <p>
        Vertical lines mark deployments. Hold Ctrl and scroll over a chart to
        zoom.
      </p>
    </>
  );
}
