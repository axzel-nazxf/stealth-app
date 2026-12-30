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
  path,
  published,
  running,
  backendEnabled,
}: {
  address: Subdomain;
  projectName: string;
  path: string;
  published: boolean;
  running: boolean;
  backendEnabled: boolean;
}) {
  const [dialog, setDialog] = useState<'edit' | 'remove'>();
  const [message, setMessage] = useState('');
  const [label, setLabel] = useState('');
  const endpoint = path + '/subdomain';
  const hasAddress = Boolean(address.label);
  const live = address.target === 'site' ? published : running;
  const hostname = address.label + address.suffix;
  const labelChanged =
    hasAddress && label.trim().toLowerCase() !== address.label;

  function edit() {
    setLabel(address.label || projectName);
    setMessage('');
    setDialog('edit');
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
                  setDialog('remove');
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

      {dialog === 'edit' && (
        <Modal
          title={hasAddress ? 'Edit project address' : 'Choose subdomain'}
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
                      address.target ||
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
                  <p>Changing the name permanently retires {hostname}.</p>
                )}
                <button
                  className="sd-primary"
                  disabled={processing || !label.trim()}
                >
                  {processing ? 'Saving…' : 'Save address'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}

      {dialog === 'remove' && (
        <Modal
          title="Remove project address"
          close={() => setDialog(undefined)}
        >
          <p>
            {hostname} will stop serving this project. The name cannot be
            claimed again.
          </p>
          <Form
            method="delete"
            action={endpoint}
            onSuccess={() => setDialog(undefined)}
            disableWhileProcessing
          >
            {({ processing }) => (
              <>
                <button
                  type="button"
                  data-initial-focus
                  onClick={() => setDialog(undefined)}
                >
                  Cancel
                </button>
                <button className="sd-border sd-danger" disabled={processing}>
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
