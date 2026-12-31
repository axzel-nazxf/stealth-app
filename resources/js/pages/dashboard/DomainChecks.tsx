import { DomainRoute } from './DomainRoute';
import type { ProjectSummary } from './WorkspaceProjects';
import { Form } from '@inertiajs/react';
import { useRef, useState } from 'react';
import { Copy, Globe, Plus } from 'lucide-react';
import { Modal } from './Modal';

export type DomainCheck = {
  hostname: string;
  challenge: string;
  verified: number;
  projectId: number;
  target: string;
  url: string;
};

export function DomainChecks({
  items,
  targets,
}: {
  items: DomainCheck[];
  targets: ProjectSummary[];
}) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<DomainCheck>();
  const path = '/dashboard/domains';
  return (
    <section className="sd-panel sd-runtime sd-dns">
      <div className="sd-panel-head">
        <h2>
          <Globe aria-hidden="true" />
          Custom domain ownership
        </h2>
        <button
          className="sd-border"
          onClick={() => setAdding(true)}
          disabled={items.length >= 5}
        >
          <Plus aria-hidden="true" />
          Add hostname
        </button>
      </div>
      <p>
        Verify ownership with a TXT record, then connect a project and configure
        HTTPS for the hostname.
      </p>
      {items.map((item) => (
        <div className="sd-fact" key={item.challenge}>
          <div>
            <strong>{item.hostname}</strong>
            <p>
              {item.verified
                ? 'TXT verified on ' +
                  new Date(item.verified * 1000)
                    .toISOString()
                    .slice(0, 19)
                    .replace('T', ' ') +
                  ' UTC'
                : 'Awaiting verification'}
            </p>
            <RecordField label="TXT name" value={'_stealth.' + item.hostname} />
            <RecordField
              label="TXT value"
              value={'stealth-verification=' + item.challenge}
            />
            <Form
              method="post"
              action={path + '/' + item.challenge + '/verification'}
              options={{ preserveScroll: true }}
            >
              {({ processing, errors }) => (
                <>
                  <button disabled={processing} className="sd-primary">
                    {processing ? 'Checking…' : 'Check TXT record'}
                  </button>
                  <button
                    type="button"
                    className="sd-danger"
                    onClick={() => setRemoving(item)}
                  >
                    Remove
                  </button>
                  {errors.verification && (
                    <p role="alert">{errors.verification}</p>
                  )}
                </>
              )}
            </Form>
            <DomainRoute
              key={item.projectId + item.target}
              item={item}
              targets={targets}
            />
          </div>
        </div>
      ))}
      {adding && (
        <Modal title="Add hostname" close={() => setAdding(false)}>
          <Form method="post" action={path} onSuccess={() => setAdding(false)}>
            {({ processing, errors }) => (
              <>
                <label>
                  Hostname
                  <input
                    name="hostname"
                    maxLength={240}
                    placeholder="app.example.com"
                    data-initial-focus
                    required
                  />
                </label>
                {errors.hostname && <p role="alert">{errors.hostname}</p>}
                <button className="sd-primary" disabled={processing}>
                  Create TXT record instructions
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
      {removing && (
        <Modal
          title="Remove ownership check"
          close={() => setRemoving(undefined)}
        >
          <p>
            Remove {removing.hostname} from this list? You can remove the TXT
            record at your DNS provider separately.
          </p>
          <Form
            method="delete"
            action={path + '/' + removing.challenge}
            onSuccess={() => setRemoving(undefined)}
          >
            {({ processing }) => (
              <button disabled={processing} className="sd-danger sd-border">
                Remove check
              </button>
            )}
          </Form>
        </Modal>
      )}
    </section>
  );
}

function RecordField({ label, value }: { label: string; value: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Copied');
    } catch {
      input.current?.focus();
      input.current?.select();
      setMessage('Selected. Use your device’s copy command.');
    }
  }
  return (
    <div className="wi-record">
      <label>
        {label}
        <input
          readOnly
          ref={input}
          onFocus={(event) => event.target.select()}
          value={value}
        />
      </label>
      <button
        type="button"
        className="sd-border"
        aria-label={'Copy ' + label}
        onClick={copy}
      >
        <Copy />
        Copy
      </button>
      {message && <small role="status">{message}</small>}
    </div>
  );
}
