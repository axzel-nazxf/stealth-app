import { router } from '@inertiajs/react';
import {
  Background,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type FitViewOptions,
  type Node,
  type NodeChangeset,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import {
  ArrowRight,
  Boxes,
  Check,
  Code,
  Database,
  Globe,
  LayoutGrid,
  Link2,
  List,
  Maximize,
  Minus,
  Network,
  Plus,
  Server,
  Trash2,
  Unlink,
  Workflow,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Service } from './WorkspaceProjects';

import '@xyflow/react/style.css';
import './project-architecture.css';

type ServicePosition = { service: number; x: number; y: number };
type ServiceLink = { source: number; target: number };
type Layout = { positions: ServicePosition[]; links: ServiceLink[] };
export type ArchitectureLayout = {
  positions: ServicePosition[] | null;
  links: ServiceLink[] | null;
};
type Draft = Layout & { revision: number };
type ServiceNode = Node<Service, 'service'>;

export const serviceIcons: Record<string, typeof Server> = {
  'Web app': Globe,
  'Static site': Globe,
  API: Code,
  Worker: Workflow,
  MySQL: Database,
};

const arrangement = Object.keys(serviceIcons);
const compactQuery = '(max-width: 700px)';
const fitOptions: FitViewOptions<ServiceNode> = {
  padding: '28px',
  maxZoom: 1.05,
};
const nodeSize = { width: 204, height: 66 };
const linkKey = ({ source, target }: ServiceLink) => `${source}-${target}`;

function subscribeCompact(change: () => void) {
  const media = window.matchMedia(compactQuery);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

function arrange(services: Service[], saved: ServicePosition[] = []) {
  const positions = new Map(
    saved.map((position) => [position.service, position]),
  );
  const ordered = [...services].sort(
    (a, b) => arrangement.indexOf(a.kind) - arrangement.indexOf(b.kind),
  );
  const columns = Math.min(3, ordered.length);
  let slot = 0;
  return ordered.map(({ id }) => {
    const savedPosition = positions.get(id);
    if (savedPosition) return savedPosition;

    let candidate: ServicePosition;
    do {
      candidate = {
        service: id,
        x: (slot % columns) * 292,
        y: Math.floor(slot / columns) * 136,
      };
      slot++;
    } while (
      saved.some(
        ({ x, y }) =>
          Math.abs(candidate.x - x) < 226 && Math.abs(candidate.y - y) < 90,
      )
    );
    return candidate;
  });
}

function ServiceIdentity({ service }: { service: Service }) {
  const Icon = serviceIcons[service.kind] ?? Server;
  return (
    <>
      <span className="sp-arch-service-icon" data-kind={service.kind}>
        <Icon aria-hidden="true" />
      </span>
      <span className="sp-arch-service-label">
        <strong>{service.name}</strong>
        <small>{service.kind}</small>
      </span>
    </>
  );
}

function ServiceCard({ data }: NodeProps<ServiceNode>) {
  return (
    <div className="sp-arch-node">
      <Handle id="input" type="target" position={Position.Left} />
      <ServiceIdentity service={data} />
      <Handle id="output" type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { service: ServiceCard };

export function ProjectArchitecture({
  path,
  revision,
  services,
  layout,
  addService,
  removeService,
}: {
  path: string;
  revision: number;
  services: Service[];
  layout?: ArchitectureLayout;
  addService: () => void;
  removeService: (service: Service) => void;
}) {
  const compact = useSyncExternalStore(
    subscribeCompact,
    () => window.matchMedia(compactQuery).matches,
    () => false,
  );
  const [view, setView] = useState<'canvas' | 'list'>();
  const [draft, setDraft] = useState<Draft>();
  const [selected, setSelected] = useState<string>();
  const [measurements, setMeasurements] = useState<
    Partial<Record<string, { width: number; height: number }>>
  >({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const flow = useRef<ReactFlowInstance<ServiceNode, Edge> | null>(null);

  const canvas = (view ?? (compact ? 'list' : 'canvas')) === 'canvas';
  const servicesByID = new Map(
    services.map((service) => [service.id, service]),
  );
  const positions = arrange(
    services,
    (draft?.positions ?? layout?.positions ?? []).filter(({ service }) =>
      servicesByID.has(service),
    ),
  );
  const links = (draft?.links ?? layout?.links ?? []).filter(
    (link) => servicesByID.has(link.source) && servicesByID.has(link.target),
  );
  const outdated = draft !== undefined && draft.revision !== revision;
  const locked = saving || outdated;
  const nodes = positions.map<ServiceNode>(({ service, x, y }) => {
    const data = servicesByID.get(service)!;
    return {
      id: String(service),
      type: 'service',
      data,
      position: { x, y },
      ...nodeSize,
      measured: measurements[String(service)],
      selected: selected === String(service),
      ariaLabel: `${data.name}, ${data.kind}`,
    };
  });
  const edges = links.map<Edge>((link) => ({
    id: linkKey(link),
    source: String(link.source),
    target: String(link.target),
    sourceHandle: 'output',
    targetHandle: 'input',
    type: 'smoothstep',
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
  }));

  useEffect(() => {
    if (canvas) void flow.current?.fitView(fitOptions);
  }, [canvas, services.length]);

  function edit(patch: Partial<Layout>) {
    if (locked) return;
    setError('');
    setDraft({ revision, positions, links, ...patch });
  }

  function move(changes: NodeChangeset<ServiceNode>) {
    const dimensions = changes
      .getByType('dimensions')
      .flatMap(({ id, dimensions }) =>
        dimensions ? [[id, dimensions] as const] : [],
      );
    if (dimensions.length) {
      setMeasurements((current) => ({
        ...current,
        ...Object.fromEntries(dimensions),
      }));
    }
    const selection = changes.getByType('select');
    if (selection.length) {
      setSelected(
        (current) =>
          selection.find((change) => change.selected)?.id ??
          (selection.some((change) => change.id === current)
            ? undefined
            : current),
      );
    }
    const moves = new Map(
      changes
        .getByType('position')
        .flatMap((change) =>
          change.position
            ? [[Number(change.id), change.position] as const]
            : [],
        ),
    );
    if (!moves.size || locked) return;
    const bound = (value: number) =>
      Math.round(Math.min(10_000, Math.max(-10_000, value)));
    edit({
      positions: positions.map((position) => {
        const next = moves.get(position.service);
        return next
          ? { service: position.service, x: bound(next.x), y: bound(next.y) }
          : position;
      }),
    });
  }

  function canConnect(connection: { source: string; target: string }) {
    const link = {
      source: Number(connection.source),
      target: Number(connection.target),
    };
    return (
      !locked &&
      servicesByID.has(link.source) &&
      servicesByID.has(link.target) &&
      link.source !== link.target &&
      !links.some((item) => linkKey(item) === linkKey(link))
    );
  }

  function connect(connection: Pick<Connection, 'source' | 'target'>) {
    if (!canConnect(connection)) return;
    edit({
      links: [
        ...links,
        {
          source: Number(connection.source),
          target: Number(connection.target),
        },
      ],
    });
    setSource('');
    setTarget('');
  }

  function save() {
    if (!draft || locked) return;
    setError('');
    setSaving(true);
    router.patch(
      path + '/architecture',
      { revision: draft.revision, positions, links },
      {
        errorBag: 'architecture',
        preserveScroll: true,
        onSuccess: () => setDraft(undefined),
        onError: (errors) => setError(Object.values(errors).join(' ')),
        onFinish: () => setSaving(false),
      },
    );
  }

  function reload() {
    setSaving(true);
    router.reload({
      only: ['workspace'],
      onSuccess: () => {
        setDraft(undefined);
        setError('');
      },
      onFinish: () => setSaving(false),
    });
  }

  return (
    <section
      className="sd-panel sp-architecture"
      aria-labelledby="sp-architecture-title"
    >
      <header className="sp-arch-heading">
        <div className="sp-arch-heading-label">
          <span className="sp-arch-symbol">
            <Network aria-hidden="true" />
          </span>
          <div>
            <h2 id="sp-architecture-title">Architecture</h2>
            <p>Map the services in this project and how they fit together.</p>
          </div>
        </div>
        <button type="button" className="sd-primary" onClick={addService}>
          <Plus aria-hidden="true" /> Add service
        </button>
      </header>

      <div className="sp-arch-toolbar">
        <div
          className="sp-arch-view"
          role="group"
          aria-label="Architecture view"
        >
          <button
            type="button"
            aria-pressed={canvas}
            onClick={() => setView('canvas')}
          >
            <LayoutGrid aria-hidden="true" /> Canvas
          </button>
          <button
            type="button"
            aria-pressed={!canvas}
            onClick={() => setView('list')}
          >
            <List aria-hidden="true" /> List
          </button>
        </div>
        {canvas && services.length > 1 && (
          <button
            type="button"
            className="sd-border sp-arch-arrange"
            disabled={locked}
            onClick={() => {
              edit({ positions: arrange(services) });
              requestAnimationFrame(
                () => void flow.current?.fitView(fitOptions),
              );
            }}
          >
            <LayoutGrid aria-hidden="true" /> Auto-arrange
          </button>
        )}
      </div>

      <div className="sp-arch-workspace" data-canvas={canvas}>
        {canvas && (
          <div className="sp-arch-canvas">
            {services.length ? (
              <>
                <ReactFlow<ServiceNode, Edge>
                  aria-label="Service architecture canvas"
                  ariaLabelConfig={{
                    'node.a11yDescription.default':
                      'Press Enter to select a service, then use the arrow keys to move it. Press Escape to clear the selection.',
                  }}
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  onInit={(instance) => {
                    flow.current = instance;
                  }}
                  onNodesChange={move}
                  onConnect={connect}
                  isValidConnection={canConnect}
                  nodesDraggable={!locked}
                  nodesConnectable={!locked}
                  edgesFocusable={false}
                  edgesReconnectable={false}
                  deleteKeyCode={null}
                  selectionKeyCode={null}
                  multiSelectionKeyCode={null}
                  zoomOnScroll={false}
                  zoomOnDoubleClick={false}
                  defaultMarkerColor={null}
                  minZoom={0.18}
                  maxZoom={1.7}
                  fitView
                  fitViewOptions={fitOptions}
                  proOptions={{ hideAttribution: true }}
                >
                  <Background gap={20} size={1.2} />
                </ReactFlow>
                <div
                  className="sp-arch-zoom"
                  role="group"
                  aria-label="Canvas zoom"
                >
                  <button
                    type="button"
                    aria-label="Zoom out"
                    title="Zoom out"
                    onClick={() => void flow.current?.zoomOut()}
                  >
                    <Minus aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    title="Zoom in"
                    onClick={() => void flow.current?.zoomIn()}
                  >
                    <Plus aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Fit all services"
                    title="Fit all services"
                    onClick={() => void flow.current?.fitView(fitOptions)}
                  >
                    <Maximize aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <div className="sp-arch-empty">
                <span>
                  <Boxes aria-hidden="true" />
                </span>
                <strong>Start with a service</strong>
                <p>
                  Add an app, API, worker, static site or MySQL definition to
                  begin mapping this project.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="sp-arch-inspector">
          <div className="sp-arch-inspector-section">
            <h3>
              Services <span className="sd-count">{services.length}</span>
            </h3>
            {services.length ? (
              <ul className="sp-arch-services">
                {services.map((service) => (
                  <li key={service.id}>
                    <ServiceIdentity service={service} />
                    <button
                      type="button"
                      title={`Remove ${service.name}`}
                      aria-label={`Remove ${service.name}`}
                      onClick={() => removeService(service)}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                Service definitions describe your project. Deployments are
                managed below.
              </p>
            )}
          </div>

          <div className="sp-arch-inspector-section">
            <h3>
              Connections <span className="sd-count">{links.length}</span>
            </h3>
            {links.length > 0 && (
              <ul className="sp-arch-links">
                {links.map((link) => {
                  const from = servicesByID.get(link.source)!.name;
                  const to = servicesByID.get(link.target)!.name;
                  return (
                    <li key={linkKey(link)}>
                      <span title={from}>{from}</span>
                      <ArrowRight aria-hidden="true" />
                      <span title={to}>{to}</span>
                      <button
                        type="button"
                        disabled={locked}
                        title={`Remove connection from ${from} to ${to}`}
                        aria-label={`Remove connection from ${from} to ${to}`}
                        onClick={() =>
                          edit({ links: links.filter((item) => item !== link) })
                        }
                      >
                        <Unlink aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {services.length > 1 ? (
              <div className="sp-arch-connect">
                <label>
                  From
                  <select
                    value={servicesByID.has(Number(source)) ? source : ''}
                    disabled={locked}
                    onChange={(event) => setSource(event.target.value)}
                  >
                    <option value="">Choose a service</option>
                    {services.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  To
                  <select
                    value={servicesByID.has(Number(target)) ? target : ''}
                    disabled={locked}
                    onChange={(event) => setTarget(event.target.value)}
                  >
                    <option value="">Choose a service</option>
                    {services.map((service) => (
                      <option
                        key={service.id}
                        value={service.id}
                        disabled={String(service.id) === source}
                      >
                        {service.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="sd-border"
                  disabled={!canConnect({ source, target })}
                  onClick={() => connect({ source, target })}
                >
                  <Link2 aria-hidden="true" /> Add connection
                </button>
              </div>
            ) : (
              <p>Add two services to draw a connection.</p>
            )}
          </div>
        </div>
      </div>
      {(error || outdated) && (
        <div className="sp-arch-error" role="alert">
          <span>
            {error || 'The project changed while you edited this layout.'}
          </span>
          <button
            type="button"
            className="sd-border"
            onClick={reload}
            disabled={saving}
          >
            Discard edits and reload
          </button>
        </div>
      )}
      <footer className="sp-arch-footer">
        <p>
          <Link2 aria-hidden="true" /> Connections describe dependencies.
          Networking is configured separately.
        </p>
        <div>
          {draft && <span role="status">Unsaved changes</span>}
          <button
            type="button"
            className="sd-border"
            disabled={!draft || locked}
            onClick={save}
          >
            <Check aria-hidden="true" /> {saving ? 'Saving…' : 'Save layout'}
          </button>
        </div>
      </footer>
    </section>
  );
}
