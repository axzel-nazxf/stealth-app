import { resources, tiers, type Usage, type Plan } from './plans';
import { size } from './usage';

export default function UsageView({
  usage,
  plan,
}: {
  usage: Usage;
  plan: Plan;
}) {
  const tier = tiers[plan];
  return (
    <section className="bl-usage">
      <h2>Workspace usage</h2>
      <p>
        Counts include stopped services and the workspace owner. Linked MySQL
        databases count once. Storage includes file copies.
      </p>
      {resources.map((key) => {
        const limit = tier.limits[key],
          current = usage[key];
        const ratio = limit ? current / limit : current ? 1 : 0;
        const format = (n: number) => (key === 'Storage' ? size(n) : String(n));
        const warning =
          current > limit
            ? 'Over limit'
            : ratio >= 1
              ? 'At limit'
              : ratio >= 0.8
                ? Math.floor(ratio * 100) + '% used'
                : '';
        return (
          <div
            className="bl-meter"
            key={key}
            data-warning={!!warning}
            data-critical={ratio >= 0.9}
          >
            <span>{key}</span>
            <progress
              max={1}
              value={Math.min(1, ratio)}
              aria-label={key + ' usage'}
            />
            <span>
              {format(current)} / {format(limit)}
            </span>
            <b>{warning}</b>
          </div>
        );
      })}
      <h2>Included resources</h2>
      <dl className="bl-facts">
        {[
          ['Pooled CPU', tier.cpu + ' vCPU'],
          ['Pooled memory', size(tier.memory)],
          ['Monthly transfer', tier.transfer + ' GB'],
          ['Log retention', tier.logs + (tier.logs === 1 ? ' day' : ' days')],
        ].map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        CPU, memory and transfer are plan allowances. Simulated monitoring
        samples are excluded from billing. Overages do not incur charges.
      </p>
    </section>
  );
}
