import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Background,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  LayoutGrid,
  Link2,
  List,
  Map,
  Maximize,
  Minus,
  Network,
  Plus,
  Settings2,
  Unlink,
  X,
} from 'lucide-react';
import {
  arrange,
  arrangeMobile,
  linksFor,
  servicesFor,
  releasesFor,
  releaseState,
  type Project,
  type Service,
} from './preview';
import '@xyflow/react/style.css';
import './canvas.css';
import { ServicePanel } from './ServicePanel';
import {
  isTechnology,
  ServiceIcon,
  technologyName,
  TechnologyPicker,
} from './ServiceTechnology';

const kinds = ['Web app', 'API', 'Worker', 'Static site', 'MySQL'];
const fitOptions = { maxZoom: 1.1, padding: 0.22 };
const grid: [number, number] = [16, 16];
type ServiceNode = Node<Service, 'service'>;

function State({ service }: { service: Service }) {
  const latest = releasesFor(service)[0];
  const [, refresh] = useState(0);
  useEffect(() => {
    if (latest.at + latest.duration <= Date.now()) return;
    const timer = setInterval(() => {
      refresh((n) => n + 1);
      if (Date.now() >= latest.at + latest.duration) clearInterval(timer);
    }, 400);
    return () => clearInterval(timer);
  }, [latest.at, latest.duration]);
  const state = releaseState(latest, Date.now());
  const pending = state === 'Building' || state === 'Deploying';
  return (
    <span className="sd-state" data-live={!pending && !service.stopped}>
      {pending ? state : service.stopped ? 'Stopped' : 'Online'}
    </span>
  );
}
function ServiceCard({
  data,
  sourcePosition,
  targetPosition,
}: NodeProps<ServiceNode>) {
  const technology = technologyName(data.technology);
  return (
    <div className="sc-node">
      <Handle type="target" position={targetPosition ?? Position.Left} />
      <div className="sc-label">
        <span className="sd-service-mark">
          <ServiceIcon kind={data.kind} technology={data.technology} />
        </span>
        <div className="sc-service-title">
          <strong title={data.id}>{data.id}</strong>
          {technology && <span>{technology}</span>}
        </div>
      </div>
      <div className="sd-line">
        <span>
          {data.kind === data.id
            ? data.kind === 'MySQL'
              ? 'Database'
              : data.kind === 'Worker'
                ? 'Background job'
                : 'HTTP service'
            : data.kind}
        </span>
        <State service={data} />
      </div>
      <Handle type="source" position={sourcePosition ?? Position.Right} />
    </div>
  );
}
const nodeTypes = { service: ServiceCard };
function nodeFor(
  service: Service,
  index: number,
  compact: boolean,
): ServiceNode {
  return {
    type: 'service',
    id: service.id,
    data: service,
    position: compact
      ? (service.mobile ?? arrangeMobile(index))
      : { x: service.x, y: service.y },
    sourcePosition: compact ? Position.Bottom : Position.Right,
    targetPosition: compact ? Position.Top : Position.Left,
    ariaLabel: service.id,
  };
}
function Drawer({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="sc-drawer"
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sc-panel">
        <div className="sd-line">
          <h2>{title}</h2>
          <button aria-label="Close service panel" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
type Props = {
  projects: Project[];
  explore: (id: string) => void;
  variables: Map<string, Map<string, string>>;
  project: Project;
  warning: string;
  update: (p: Project) => void;
  back: () => void;
  settings: () => void;
};
export default function ProjectCanvas(props: Props) {
  const [compact, setCompact] = useState(
    () => window.matchMedia('(max-width: 700px)').matches,
  );
  const [list, setList] = useState(compact);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 700px)');
    const resize = () => setCompact(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  return (
    <Architecture
      {...props}
      compact={compact}
      list={list}
      setList={setList}
      key={compact ? 'portrait' : 'landscape'}
    />
  );
}
function Architecture({
  projects,
  explore,
  project,
  variables,
  update,
  back,
  settings,
  warning,
  compact,
  list,
  setList,
}: Props & {
  compact: boolean;
  list: boolean;
  setList: (value: boolean) => void;
}) {
  const [nodes, setNodes] = useState(() =>
    servicesFor(project).map((s, i) => nodeFor(s, i, compact)),
  );
  useEffect(() => {
    setNodes((previous) =>
      servicesFor(project).map((service, index) => {
        const node = previous.find((n) => n.id === service.id);
        return node
          ? { ...node, data: service }
          : nodeFor(service, index, compact);
      }),
    );
  }, [project, compact]);
  const [minimap, setMinimap] = useState(false);
  const [drawer, setDrawer] = useState<'add' | 'detail' | 'remove'>();
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState(kinds[0]);
  const [error, setError] = useState('');
  const flow = useRef<ReactFlowInstance<ServiceNode> | null>(null);
  const services = servicesFor(project);
  const links = linksFor(project);
  const current = services.find((s) => s.id === selected);
  const edges = links.map(({ source, target }) => ({
    id: source + '→' + target,
    source,
    target,
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--muted)' },
    style: { stroke: 'var(--muted)', strokeWidth: 1.4 },
  }));
  const close = () => setDrawer(undefined);
  const open = (id: string) => {
    setSelected(id);
    setDrawer('detail');
  };
  const add = () => {
    setName('');
    setError('');
    setKind(kinds[0]);
    setDrawer('add');
  };
  function fit() {
    void flow.current?.fitView(fitOptions);
  }
  function commit(layout: Service[], message?: string) {
    const names = layout.map((s) => s.id);
    setNodes(layout.map((s, i) => nodeFor(s, i, compact)));
    update({
      ...project,
      layout,
      services: names,
      links: links.filter(
        (e) => names.includes(e.source) && names.includes(e.target),
      ),
      paused: !!layout.length && layout.every((s) => s.stopped),
      history: message ? [message, ...project.history] : project.history,
    });
  }
  function valid(source: string, target: string) {
    return (
      source !== target &&
      !links.some(
        (e) =>
          (e.source === source && e.target === target) ||
          (e.target === source && e.source === target),
      )
    );
  }
  function connect(source: string, target: string) {
    if (valid(source, target))
      update({ ...project, links: [...links, { source, target }] });
  }
  const updateLayout = () => {
    commit(
      services.map((s, i) =>
        compact ? { ...s, mobile: arrangeMobile(i) } : { ...s, ...arrange(i) },
      ),
    );
    requestAnimationFrame(fit);
  };
  const zoom = (direction: number) => {
    if (direction > 0) void flow.current?.zoomIn();
    else void flow.current?.zoomOut();
  };
  return (
    <div className="sc">
      <div className="sc-bar">
        <button aria-label="Back to projects" onClick={back}>
          <ArrowLeft />
        </button>
        <h1 title={project.name}>{project.name}</h1>
        <span className="sc-env">Browser preview</span>
        <div className="sc-tabs">
          <button
            aria-label="Architecture"
            aria-pressed={!list}
            onClick={() => setList(false)}
          >
            <Network />
            <span>Architecture</span>
          </button>
          <button
            aria-label="Service list"
            aria-pressed={list}
            onClick={() => setList(true)}
          >
            <List />
            <span>List</span>
          </button>
        </div>
        <button
          aria-label="Project settings"
          title="Project settings"
          onClick={settings}
        >
          <Settings2 />
        </button>
        <button className="sd-primary" onClick={add}>
          <Plus />
          New service
        </button>
      </div>
      <div className="sc-caption">
        <span>
          {services.length} {services.length === 1 ? 'service' : 'services'} ·{' '}
          {links.length} {links.length === 1 ? 'connection' : 'connections'}
        </span>
        <span>{warning || 'Local preview'}</span>
      </div>
      {nodes.length === 0 ? (
        <div className="sc-blank">
          <Network />
          <h2>Add your first service</h2>
          <p>Start with an app, worker or MySQL database.</p>
          <button className="sd-border" onClick={add}>
            Choose service type
          </button>
        </div>
      ) : list ? (
        <div className="sc-list">
          {services.map((s) => {
            const technology = technologyName(s.technology);
            return (
              <button className="sd-row" key={s.id} onClick={() => open(s.id)}>
                <span className="sd-service-mark">
                  <ServiceIcon kind={s.kind} technology={s.technology} />
                </span>
                <span className="sc-service-title">
                  <strong title={s.id}>{s.id}</strong>
                  {technology && <span>{technology}</span>}
                </span>
                <span>{s.kind}</span>
                <State service={s} />
                <ChevronRight aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="sc-field">
          <ReactFlow<ServiceNode>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            proOptions={{ hideAttribution: true }}
            onInit={(instance) => {
              flow.current = instance;
            }}
            fitView
            fitViewOptions={fitOptions}
            snapToGrid
            snapGrid={grid}
            minZoom={0.15}
            maxZoom={2}
            deleteKeyCode={null}
            onNodesChange={(changes) => {
              const next = changes.applyTo(nodes);
              setNodes(next);
              if (
                nodes.some((n) =>
                  changes
                    .getForNode(n.id)
                    .some(
                      (c) => c.type === 'position' && c.position && !c.dragging,
                    ),
                )
              ) {
                const layout = next.map((n) =>
                  compact
                    ? { ...n.data, mobile: n.position }
                    : { ...n.data, ...n.position },
                );
                update({ ...project, layout });
              }
            }}
            onNodeClick={(_, node) => open(node.id)}
            onNodeContextMenu={(e, node) => {
              e.preventDefault();
              open(node.id);
            }}
            onEdgeClick={(_, edge) => open(edge.source)}
            isValidConnection={({ source, target }) => valid(source, target)}
            onConnect={({ source, target }) => connect(source, target)}
          >
            <Background gap={16} size={1} color="var(--line)" />
            {minimap && (
              <MiniMap
                position="top-right"
                width={150}
                height={98}
                pannable
                zoomable
                bgColor="var(--surface)"
                maskColor="var(--hover)"
                nodeColor="var(--muted)"
                nodeBorderRadius={6}
              />
            )}
          </ReactFlow>
          <div className="sc-tools">
            <button
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() => zoom(-1)}
            >
              <Minus />
            </button>
            <button
              aria-label="Zoom in"
              title="Zoom in"
              onClick={() => zoom(1)}
            >
              <Plus />
            </button>
            <button aria-label="Fit view" title="Fit view" onClick={fit}>
              <Maximize />
            </button>
            <button
              aria-label="Auto arrange"
              title="Auto arrange"
              onClick={updateLayout}
            >
              <LayoutGrid />
            </button>
            <button
              aria-label="Minimap"
              title="Minimap"
              aria-pressed={minimap}
              onClick={() => setMinimap(!minimap)}
            >
              <Map />
            </button>
          </div>
          <p className="sc-hint">
            Drag between ports to connect services. Hold Shift to select a
            group.
          </p>
        </div>
      )}
      {drawer === 'add' && (
        <Drawer title="New service" close={close}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const id = name.trim();
              if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id))
                return setError(
                  'Use letters, numbers, hyphens or underscores. Start with a letter or number.',
                );
              if (services.some((s) => s.id.toLowerCase() === id.toLowerCase()))
                return setError('Choose a different service name.');
              let index = services.length;
              let point = arrange(index);
              while (
                services.some(
                  (s) =>
                    Math.abs(point.x - s.x) < 224 &&
                    Math.abs(point.y - s.y) < 112,
                )
              )
                point = arrange(++index);
              const positioned = services.map((s, i) => ({
                ...s,
                mobile: s.mobile ?? arrangeMobile(i),
              }));
              let slot = 0;
              let mobile = arrangeMobile(slot);
              while (
                positioned.some(
                  (s) =>
                    Math.abs(s.mobile.x - mobile.x) < 224 &&
                    Math.abs(s.mobile.y - mobile.y) < 112,
                )
              )
                mobile = arrangeMobile(++slot);
              const technology = new FormData(event.currentTarget).get(
                'technology',
              );
              commit(
                [
                  ...positioned,
                  {
                    id,
                    kind,
                    technology:
                      kind !== 'MySQL' && isTechnology(technology)
                        ? technology
                        : undefined,
                    ...point,
                    mobile,
                    stopped: false,
                  },
                ],
                'Added ' + id,
              );
              close();
              if (!list) requestAnimationFrame(fit);
            }}
          >
            <label>
              Service name
              <input
                required
                maxLength={32}
                placeholder="orders-api"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <fieldset className="sc-kinds">
              <legend>Service type</legend>
              <div>
                {kinds.map((k) => (
                  <button
                    className="sc-kind"
                    type="button"
                    aria-pressed={kind === k}
                    key={k}
                    onClick={() => setKind(k)}
                  >
                    <ServiceIcon kind={k} />
                    <span>{k}</span>
                    {kind === k && <Check aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </fieldset>
            {kind !== 'MySQL' && <TechnologyPicker />}
            <p>This adds a local preview. No server will start.</p>
            {error && <p role="alert">{error}</p>}
            <button type="submit" className="sd-primary">
              Add service
            </button>
          </form>
        </Drawer>
      )}
      {drawer === 'detail' && current && (
        <ServicePanel
          key={current.id}
          service={current}
          project={project}
          projects={projects}
          update={update}
          variables={variables}
          close={close}
          database={
            services.find(
              (s) =>
                s.kind === 'MySQL' &&
                links.some((l) => l.source === current.id && l.target === s.id),
            )?.id
          }
          save={(next, message) =>
            commit(
              services.map((s) => (s.id === current.id ? next : s)),
              message,
            )
          }
        >
          {current.kind === 'MySQL' && (
            <button className="sd-border" onClick={() => explore(current.id)}>
              Open database explorer
            </button>
          )}
          <h2>Connections</h2>
          <p>
            Choose a dependency to connect it to this service. Changes stay in
            the preview.
          </p>
          {services.length === 1 && (
            <button className="sd-border" onClick={add}>
              Add another service
            </button>
          )}
          {services
            .filter((s) => s !== current)
            .map((s) => {
              const edge = links.find(
                (e) =>
                  (e.source === current.id && e.target === s.id) ||
                  (e.target === current.id && e.source === s.id),
              );
              return (
                <div className="sd-line" key={s.id}>
                  <strong title={s.id}>{s.id}</strong>
                  {edge ? (
                    <button
                      aria-label={'Disconnect ' + s.id}
                      onClick={() =>
                        update({
                          ...project,
                          links: links.filter((e) => e !== edge),
                        })
                      }
                    >
                      <Unlink />
                      Disconnect
                    </button>
                  ) : (
                    <button
                      aria-label={'Connect ' + s.id}
                      onClick={() => connect(current.id, s.id)}
                    >
                      <Link2 />
                      Connect
                    </button>
                  )}
                </div>
              );
            })}
          <button className="sd-danger" onClick={() => setDrawer('remove')}>
            Remove service
          </button>
        </ServicePanel>
      )}
      {drawer === 'remove' && current && (
        <Drawer title="Remove service" close={close}>
          <p>
            Remove {current.id} and all its connections from {project.name}?
          </p>
          <button
            className="sd-danger"
            onClick={() => {
              variables.delete(current.id);
              commit(services.filter((s) => s !== current));
              close();
            }}
          >
            Confirm removal
          </button>
          <button onClick={() => open(current.id)}>Cancel</button>
        </Drawer>
      )}
    </div>
  );
}
