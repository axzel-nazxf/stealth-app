import { Form } from '@inertiajs/react';
import { ArrowUpRight, Copy, Globe } from 'lucide-react';
import { useState } from 'react';
import { Modal } from './Modal';

export type Subdomain = {
  label: string;
  target: string;
  url: string;
  suffix: string;
};

export function ProjectAddress({
  address,
  projectName,
  revision,
  path,
  published,
  running,
  backendEnabled,
}: {
  address: Subdomain;
  projectName: string;
  revision: number;
  path: string;
  published: boolean;
  running: boolean;
  backendEnabled: boolean;
}) {
  const [dialog, setDialog] = useState<{
    kind: 'edit' | 'remove';
    revision: number;
    address: Subdomain;
  }>();
  const [message, setMessage] = useState('');
  const [label, setLabel] = useState('');
  const endpoint = path + '/subdomain';
  const hasAddress = Boolean(address.label);
  const live = address.target === 'site' ? published : running;
  const hostname = address.label + address.suffix;
  const labelChanged =
    Boolean(dialog?.address.label) &&
    label.trim().toLowerCase() !== dialog?.address.label;

  function edit() {
    setLabel(address.label || projectName);
    setMessage('');
    setDialog({ kind: 'edit', revision, address });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address.url);
      setMessage('Link copied.');
    } catch {
      setMessage('Select the address to copy it.');
    }
  }

  return (
    <section className="sd-panel sp-address" aria-labelledby="sp-address-title">
      <div className="sd-panel-head">
        <h2 id="sp-address-title">
          <Globe aria-hidden="true" /> Project address
        </h2>
        <button
          className={hasAddress ? 'sd-border' : 'sd-primary'}
          onClick={edit}
        >
          {hasAddress ? 'Edit address' : 'Choose subdomain'}
        </button>
      </div>
      <div className="sp-address-content">
        {hasAddress ? (
          <>
            <div>
              {live ? (
                <a href={address.url} target="_blank" rel="noreferrer">
                  {hostname}
                  <ArrowUpRight aria-hidden="true" />
                </a>
              ) : (
                <strong>{hostname}</strong>
              )}
              <p>
                {live
                  ? address.target === 'site'
                    ? 'Static site · HTTPS'
                    : 'Backend · HTTPS'
                  : address.target === 'site'
                    ? 'Publish the static site to activate this address.'
                    : 'Deploy the backend to activate this address.'}
              </p>
              {message && <p role="status">{message}</p>}
            </div>
            <div className="sp-address-actions">
              {live && (
                <button className="sd-border" onClick={() => void copy()}>
                  <Copy aria-hidden="true" /> Copy link
                </button>
              )}
              <button
                className="sd-border sd-danger"
                onClick={() => {
                  setMessage('');
                  setDialog({ kind: 'remove', revision, address });
                }}
              >
                Remove address
              </button>
            </div>
          </>
        ) : (
          <p>
            Pick a name under <strong>{address.suffix.slice(1)}</strong> for
            your site or backend. HTTPS is included.
          </p>
        )}
      </div>

      {dialog?.kind === 'edit' && (
        <Modal
          title={
            dialog.address.label ? 'Edit project address' : 'Choose subdomain'
          }
          close={() => setDialog(undefined)}
        >
          <Form
            method="post"
            action={endpoint}
            onSuccess={() => setDialog(undefined)}
            disableWhileProcessing
          >
            {({ errors, processing }) => (
              <>
                <input type="hidden" name="revision" value={dialog.revision} />
                {errors.revision && <p role="alert">{errors.revision}</p>}
                <label>
                  Subdomain
                  <input
                    name="label"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                    maxLength={63}
                    data-initial-focus
                    required
                    aria-invalid={Boolean(errors.label)}
                  />
                </label>
                <p className="sp-address-preview">
                  {(label.trim().toLowerCase() || 'your-name') + address.suffix}
                </p>
                {errors.label && <p role="alert">{errors.label}</p>}
                <label>
                  Destination
                  <select
                    name="target"
                    defaultValue={
                      dialog.address.target ||
                      (!published && running ? 'backend' : 'site')
                    }
                  >
                    <option value="site">Static site</option>
                    {(backendEnabled || address.target === 'backend') && (
                      <option value="backend">Backend</option>
                    )}
                  </select>
                </label>
                {errors.target && <p role="alert">{errors.target}</p>}
                {labelChanged && (
                  <p>
                    Changing the name permanently retires{' '}
                    {dialog.address.label + dialog.address.suffix}.
                  </p>
                )}
                <button
                  className="sd-primary"
                  disabled={
                    processing || !label.trim() || Boolean(errors.revision)
                  }
                >
                  {processing ? 'Saving…' : 'Save address'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}

      {dialog?.kind === 'remove' && (
        <Modal
          title="Remove project address"
          close={() => setDialog(undefined)}
        >
          <p>
            {dialog.address.label + dialog.address.suffix} will stop serving
            this project. The name cannot be claimed again.
          </p>
          <Form
            method="delete"
            action={endpoint}
            onSuccess={() => setDialog(undefined)}
            disableWhileProcessing
          >
            {({ processing, errors }) => (
              <>
                <input type="hidden" name="revision" value={dialog.revision} />
                {errors.revision && <p role="alert">{errors.revision}</p>}
                <button
                  type="button"
                  data-initial-focus
                  onClick={() => setDialog(undefined)}
                >
                  Cancel
                </button>
                <button
                  className="sd-border sd-danger"
                  disabled={processing || Boolean(errors.revision)}
                >
                  Retire address
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
    </section>
  );
}
