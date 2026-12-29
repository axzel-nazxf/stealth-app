import { useState } from 'react';
import { Check, ChevronDown, Copy, Plus } from 'lucide-react';
import { linksFor, servicesFor, type Project, type Service } from '../preview';
import {
  network,
  generate,
  normalize,
  occupied,
  privateHost,
  diagnose,
  records,
  verified,
  state,
  isHttp,
  type Domain,
  type Network,
} from './routes';
import './network.css';

type Props = {
  service: Service;
  project: Project;
  projects: Project[];
  update: (p: Project) => void;
};
type CopyValue = (label: string, value: string) => void;

function Dns({
  domain,
  copy,
  check,
}: {
  domain: Domain;
  copy: CopyValue;
  check: (dns: Domain['dns']) => void;
}) {
  const expected = records(domain.host);
  const [values, setValues] = useState([
    domain.dns?.address ?? '',
    domain.dns?.ownership ?? '',
  ]);
  return (
    <form
      className="net-dns"
      onSubmit={(e) => {
        e.preventDefault();
        check({
          address: values[0].trim().toLowerCase().replace(/\.$/, ''),
          ownership: values[1].trim(),
        });
      }}
    >
      <p>
        Simulated DNS zone. Compare the local values with the expected records.
        Never publish these test values.
      </p>
      {expected.map((record, i) => (
        <div className="net-record" key={record.type}>
          <div>
            <b>{record.type}</b> <code>{record.name}</code>
          </div>
          <div className="net-line">
            <span>Expected</span>
            <code>{record.value}</code>
            <button
              type="button"
              aria-label={'Copy ' + record.type + ' value'}
              onClick={() => copy(record.type, record.value)}
            >
              <Copy />
            </button>
          </div>
          <label>
            Local {record.type} value
            <input
              spellCheck={false}
              maxLength={300}
              value={values[i]}
              onChange={(e) =>
                setValues(values.map((v, j) => (i === j ? e.target.value : v)))
              }
            />
          </label>
        </div>
      ))}
      <div className="net-line">
        <button
          type="button"
          className="sd-border"
          onClick={() => setValues(expected.map((r) => r.value))}
        >
          Use expected values
        </button>
        <button className="sd-primary">Check records</button>
      </div>
    </form>
  );
}
function TestRoute({ domain, service }: { domain: Domain; service: Service }) {
  const [protocol, setProtocol] = useState('https');
  const [path, setPath] = useState('/');
  const [result, setResult] = useState('');
  return (
    <form
      className="net-test"
      onSubmit={(e) => {
        e.preventDefault();
        setResult(
          !/^\/(?!\/)/.test(path) || /[\s\\#]/.test(path)
            ? 'Use a path starting with a single slash, without spaces or fragments.'
            : diagnose(service, domain, protocol, path),
        );
      }}
    >
      <label>
        Protocol
        <select
          value={protocol}
          onChange={(e) => {
            setProtocol(e.target.value);
            setResult('');
          }}
        >
          <option value="https">HTTPS</option>
          <option value="http">HTTP</option>
        </select>
      </label>
      <label>
        Request path
        <input
          value={path}
          maxLength={512}
          onChange={(e) => {
            setPath(e.target.value);
            setResult('');
          }}
        />
      </label>
      <button className="sd-border">Test route</button>
      {result && <output>{result}</output>}
    </form>
  );
}

export default function Networking({
  service,
  project,
  projects,
  update,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [input, setInput] = useState('');
  const [expanded, setExpanded] = useState('');
  const [remove, setRemove] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const net = network(service);
  const [port, setPort] = useState(String(net.port));
  const services = servicesFor(project);
  const links = linksFor(project);
  const used = occupied(projects);
  const http = isHttp(service);
  const worker = service.kind === 'Worker';
  function feedback(message = '', problem = '') {
    setStatus(message);
    setError(problem);
  }
  function save(next: Network, message: string) {
    const layout = services.map((s) =>
      s.id === service.id ? { ...s, network: next } : s,
    );
    update({ ...project, layout });
    feedback(message);
  }
  const copy: CopyValue = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      feedback(label + ' copied.');
    } catch {
      feedback('', 'Copy unavailable. Select the value to copy it manually.');
    }
  };
  function add(generated: boolean) {
    const host = generated
      ? generate(project.name, service.id, used)
      : normalize(input);
    if (!host)
      return feedback(
        '',
        'Enter a domain such as shop.example.com without a scheme, port, path or wildcard.',
      );
    if (used.has(host))
      return feedback('', 'This domain is already assigned in this workspace.');
    save(
      { ...net, domains: [...net.domains, { host, generated }] },
      generated
        ? 'Preview domain generated.'
        : 'Domain added. Check the simulated DNS records below.',
    );
    setInput('');
    setAdding(false);
    setExpanded(host);
    setRemove('');
  }
  return (
    <div className="net">
      <p>Local simulation. No public traffic, DNS changes or certificates.</p>
      {http && (
        <>
          <div className="net-line">
            <h3>Public domains</h3>
            {!net.domains.some((d) => d.generated) && (
              <button className="sd-border" onClick={() => add(true)}>
                Generate domain
              </button>
            )}
            <button
              className="sd-primary"
              onClick={() => {
                setAdding(true);
                feedback();
              }}
            >
              <Plus />
              Custom domain
            </button>
          </div>
          {adding && (
            <form
              className="net-add"
              onSubmit={(e) => {
                e.preventDefault();
                add(false);
              }}
            >
              <label>
                Domain name
                <input
                  required
                  maxLength={253}
                  autoComplete="off"
                  placeholder="shop.example.com"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
              </label>
              <button className="sd-primary">Add domain</button>
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setInput('');
                  feedback();
                }}
              >
                Cancel
              </button>
            </form>
          )}
          {!net.domains.length && (
            <p>No domain assigned. This service is private.</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {http && (
        <>
          {net.domains.map((domain) => {
            const { host } = domain;
            const open = expanded === host;
            const primary = net.primary === host;
            const ready = verified(domain);
            return (
              <section key={host} className="net-domain">
                <div className="net-line">
                  <button
                    className="net-toggle"
                    aria-expanded={open}
                    onClick={() => {
                      setExpanded(open ? '' : host);
                      setRemove('');
                      feedback();
                    }}
                  >
                    <ChevronDown />
                    <code>{host}</code>
                  </button>
                  <span data-route={state(domain)}>{state(domain)}</span>
                  <button
                    aria-label={'Copy URL for ' + host}
                    onClick={() => copy('URL', 'https://' + host)}
                  >
                    <Copy />
                  </button>
                </div>
                <p>
                  {domain.generated ? 'Generated' : 'Custom'} ·{' '}
                  {ready
                    ? primary
                      ? 'Primary'
                      : net.primary
                        ? '308 to ' + net.primary
                        : 'Port ' + net.port
                    : 'Pending verification'}
                </p>
                {open && (
                  <div className="net-detail">
                    {!domain.generated && (
                      <Dns
                        domain={domain}
                        copy={copy}
                        check={(dns) => {
                          const next = { ...domain, dns };
                          const valid = verified(next);
                          save(
                            {
                              ...net,
                              primary:
                                !valid && primary ? undefined : net.primary,
                              domains: net.domains.map((d) =>
                                d === domain ? next : d,
                              ),
                            },
                            valid
                              ? 'Records match in this preview.'
                              : 'DNS mismatch. Check both local values.' +
                                  (primary
                                    ? ' Redirects have been cleared.'
                                    : ''),
                          );
                        }}
                      />
                    )}
                    <p>
                      {ready
                        ? 'HTTPS preview · HTTP redirects with 308.'
                        : 'HTTPS preview waits for matching records.'}
                    </p>
                    <TestRoute
                      key={JSON.stringify([
                        domain,
                        net.port,
                        net.primary,
                        service.stopped,
                      ])}
                      domain={domain}
                      service={service}
                    />
                    {ready && (primary || net.domains.length > 1) && (
                      <div>
                        <button
                          className="sd-border"
                          onClick={() =>
                            save(
                              { ...net, primary: primary ? undefined : host },
                              primary
                                ? 'Redirects cleared.'
                                : 'Other ready domains now redirect to ' +
                                    host +
                                    '.',
                            )
                          }
                        >
                          {primary ? 'Clear primary' : 'Set as primary'}
                        </button>
                        <p>
                          Other ready domains redirect to the primary domain and
                          keep the request path.
                        </p>
                      </div>
                    )}
                    {remove === host ? (
                      <div className="net-confirm">
                        <p>
                          Remove {host} from {service.id}?{' '}
                          {primary && 'This also clears redirects.'}
                        </p>
                        <div className="net-line">
                          <button
                            className="sd-danger"
                            onClick={() => {
                              save(
                                {
                                  ...net,
                                  domains: net.domains.filter(
                                    (d) => d !== domain,
                                  ),
                                  primary: primary ? undefined : net.primary,
                                },
                                'Domain removed.',
                              );
                              setExpanded('');
                              setRemove('');
                            }}
                          >
                            Confirm removal
                          </button>
                          <button onClick={() => setRemove('')}>
                            Keep domain
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        className="sd-danger"
                        onClick={() => setRemove(host)}
                      >
                        Remove domain
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
          <form
            className="net-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                !/^\d+$/.test(port) ||
                Number(port) < 1 ||
                Number(port) > 65535
              )
                return feedback('', 'Use an integer port from 1 to 65535.');
              save({ ...net, port: Number(port) }, 'Target port saved.');
              setPort(String(Number(port)));
            }}
          >
            <label>
              Target port
              <input
                inputMode="numeric"
                maxLength={5}
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            </label>
            <button disabled={String(net.port) === port} className="sd-border">
              Save port
            </button>
          </form>
          <p>All domains and private connections use this port.</p>
        </>
      )}
      <h3>Private network</h3>
      {worker ? (
        <p>Workers can call other services. They have no inbound route.</p>
      ) : (
        <>
          <div className="net-line">
            <code>
              {privateHost(service)}:{net.port}
            </code>
            <button
              className="sd-border"
              onClick={() =>
                copy('Private address', privateHost(service) + ':' + net.port)
              }
            >
              Copy address
            </button>
          </div>
          <p>
            {service.kind === 'MySQL'
              ? 'MySQL stays private. Public TCP access is disabled.'
              : 'This address is scoped to the project.'}
          </p>
        </>
      )}
      <p>Connections follow the arrows on the project canvas.</p>
      {services.length === 1 && <p>Add another service to connect it here.</p>}
      {services
        .filter((s) => s.id !== service.id)
        .map((s) => {
          const edge = links.find(
            (l) =>
              (l.source === service.id && l.target === s.id) ||
              (l.source === s.id && l.target === service.id),
          );
          const outgoing = edge?.source === service.id;
          const reverse =
            s.kind === 'Worker' ||
            (service.kind === 'MySQL' && s.kind !== 'MySQL');
          const source = reverse ? s.id : service.id,
            target = reverse ? service.id : s.id;
          return (
            <div className="net-peer" key={s.id}>
              <div>
                <b>{s.id}</b>
                <p>
                  {edge
                    ? ((outgoing ? s.kind === 'Worker' : worker)
                        ? 'Dependency only'
                        : outgoing
                          ? 'Outbound'
                          : 'Inbound') +
                      ' · ' +
                      (s.stopped ? 'Stopped' : 'Online')
                    : source + ' → ' + target}
                </p>
                {s.kind !== 'Worker' && (
                  <code>
                    {privateHost(s)}:{network(s).port}
                  </code>
                )}
              </div>
              {edge ? (
                <button
                  aria-label={'Disconnect ' + s.id}
                  onClick={() => {
                    update({
                      ...project,
                      links: links.filter((l) => l !== edge),
                    });
                    feedback('Connection removed.');
                  }}
                >
                  Disconnect
                </button>
              ) : (
                !(worker && s.kind === 'Worker') && (
                  <button
                    className="sd-border"
                    aria-label={'Connect ' + s.id}
                    onClick={() => {
                      update({
                        ...project,
                        links: [...links, { source, target }],
                      });
                      feedback('Connection added.');
                    }}
                  >
                    <Check />
                    Connect
                  </button>
                )
              )}
            </div>
          );
        })}
    </div>
  );
}
