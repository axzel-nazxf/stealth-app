import { Form, Link } from '@inertiajs/react';
import { ExternalLink, Upload, Server } from 'lucide-react';
import { useState } from 'react';
import { Modal } from './Modal';
import { DeploymentArchive } from './DeploymentArchive';

export type ApplicationHosting = {
  enabled: boolean;
  unavailable: boolean;
  url: string;
  revision: number;
  current: number;
  previous: number;
  running: boolean;
  failure: string;
  buildLog: string;
  logs: string;
};

export function ApplicationDeployment({
  application,
  projectPath,
}: {
  application: ApplicationHosting;
  projectPath: string;
}) {
  const [dialog, setDialog] = useState<'deploy' | 'rollback'>();
  const close = () => setDialog(undefined);
  const action = projectPath + '/application';
  const available = application.enabled && !application.unavailable;

  return (
    <section className="sd-panel sp-hosting" aria-labelledby="sp-application">
      <div className="sd-panel-head">
        <h2 id="sp-application">
          <Server aria-hidden="true" />
          Backend hosting
        </h2>
        {available && (
          <button
            className="sd-border"
            type="button"
            onClick={() => setDialog('deploy')}
          >
            <Upload aria-hidden="true" />{' '}
            {application.current ? 'Deploy backend update' : 'Deploy backend'}
          </button>
        )}
      </div>
      <div className="sp-site-details">
        {application.unavailable ? (
          <p>The application runner is currently unavailable.</p>
        ) : !application.enabled ? (
          <p>
            Backend deployments are unavailable until an isolated runner is
            configured.
          </p>
        ) : application.current ? (
          <p className="sp-deployment-state" data-running={application.running}>
            {application.running ? 'Running' : 'Stopped'} · Node.js · Release{' '}
            {application.current}
          </p>
        ) : (
          <p>
            Deploy an HTTP application that uses the Node.js standard library.
          </p>
        )}
        {application.failure && <p role="status">{application.failure}</p>}
        {available &&
          (application.url ||
            application.previous > 0 ||
            application.revision > 0) && (
            <div className="sp-site-actions">
              {application.url && (
                <a
                  className="sd-border"
                  href={application.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open application <ExternalLink aria-hidden="true" />
                </a>
              )}
              {application.previous > 0 && (
                <button type="button" onClick={() => setDialog('rollback')}>
                  Roll back backend
                </button>
              )}
              {application.revision > 0 && (
                <Link href={projectPath} preserveScroll>
                  Refresh status and logs
                </Link>
              )}
            </div>
          )}
        {application.url && <p className="sp-site-url">{application.url}</p>}
        {application.buildLog && (
          <details>
            <summary>Failed deployment log</summary>
            <pre className="sp-application-log">{application.buildLog}</pre>
          </details>
        )}
        {application.logs && (
          <details>
            <summary>Runtime logs</summary>
            <pre className="sp-application-log">{application.logs}</pre>
          </details>
        )}
      </div>
      {dialog === 'deploy' && (
        <Modal title="Deploy backend" close={close}>
          <Form
            action={action}
            method="post"
            encType="multipart/form-data"
            disableWhileProcessing
            onSuccess={close}
          >
            {({ errors, clearErrors, setError, processing }) => (
              <>
                <input
                  name="revision"
                  type="hidden"
                  value={application.revision}
                />
                <DeploymentArchive
                  kind="backend"
                  error={errors.archive}
                  setError={setError}
                  clearErrors={clearErrors}
                />
                {errors.revision && <p role="alert">{errors.revision}</p>}
                <button
                  className="sd-primary"
                  type="submit"
                  disabled={processing || Boolean(errors.revision)}
                >
                  {processing ? 'Checking and starting…' : 'Publish backend'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
      {dialog === 'rollback' && (
        <Modal title="Roll back backend" close={close}>
          <p>
            Start release {application.previous} and switch traffic after its
            health check passes.
          </p>
          <Form
            action={action + '/rollback'}
            method="post"
            disableWhileProcessing
            onSuccess={close}
          >
            {({ errors, processing }) => (
              <>
                <input
                  name="revision"
                  type="hidden"
                  value={application.revision}
                />
                {errors.revision && <p role="alert">{errors.revision}</p>}
                <button type="button" data-initial-focus onClick={close}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="sd-primary"
                  disabled={processing || Boolean(errors.revision)}
                >
                  {processing
                    ? 'Checking release…'
                    : 'Confirm backend rollback'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
    </section>
  );
}
