import { Form } from '@inertiajs/react';
import { ExternalLink, Upload, Globe } from 'lucide-react';
import { useState } from 'react';
import { Modal } from './Modal';
import { DeploymentArchive } from './DeploymentArchive';

export type Hosting = {
  enabled: boolean;
  url: string;
  site: {
    revision: number;
    fileCount: number;
    sizeBytes: number;
    spa: boolean;
    publishedAt: string | null;
  };
};

export function SiteDeployment({
  projectPath,
  hosting,
}: {
  projectPath: string;
  hosting: Hosting;
}) {
  const [dialog, setDialog] = useState<'deploy' | 'unpublish'>();
  const close = () => setDialog(undefined);
  const { enabled, site, url } = hosting;
  const live = site.publishedAt !== null;
  const action = projectPath + '/deployment';

  return (
    <section className="sd-panel sp-hosting" aria-labelledby="sp-hosting">
      <div className="sd-panel-head">
        <h2 id="sp-hosting">
          <Globe aria-hidden="true" />
          Static hosting
        </h2>
        {enabled && (
          <button
            className="sd-border"
            type="button"
            onClick={() => setDialog('deploy')}
          >
            <Upload aria-hidden="true" />{' '}
            {live ? 'Deploy update' : 'Deploy site'}
          </button>
        )}
      </div>
      <div className="sp-site-details">
        {live ? (
          <>
            <p className="sp-deployment-state">
              Published · Deployment {site.revision}
            </p>
            <p>
              {site.fileCount} {site.fileCount === 1 ? 'file' : 'files'} ·{' '}
              {site.sizeBytes < 1024
                ? site.sizeBytes + ' B'
                : (site.sizeBytes / 1024).toFixed(1) + ' KiB'}
            </p>
            <div className="sp-site-actions">
              {url && (
                <a
                  className="sd-border"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open site <ExternalLink aria-hidden="true" />
                </a>
              )}
              <button type="button" onClick={() => setDialog('unpublish')}>
                Unpublish site
              </button>
            </div>
            {url && <p className="sp-site-url">{url}</p>}
          </>
        ) : (
          <p>
            {enabled
              ? 'Publish the output of a static web build or a folder with HTML, CSS and JavaScript.'
              : 'A hosting origin must be configured before publishing.'}
          </p>
        )}
      </div>
      {dialog === 'deploy' && (
        <Modal title={live ? 'Deploy update' : 'Deploy site'} close={close}>
          <Form
            action={action}
            method="post"
            encType="multipart/form-data"
            disableWhileProcessing
            onSuccess={close}
          >
            {({ errors, clearErrors, setError, processing, progress }) => (
              <>
                <input name="revision" type="hidden" value={site.revision} />
                <DeploymentArchive
                  kind="site"
                  error={errors.archive}
                  setError={setError}
                  clearErrors={clearErrors}
                />
                <label className="sp-site-option">
                  <input
                    name="spa"
                    type="checkbox"
                    value="true"
                    defaultChecked={site.spa}
                  />
                  Use index.html for single-page app routes
                </label>
                {progress?.percentage !== undefined && (
                  <progress
                    aria-label="Upload progress"
                    max={100}
                    value={progress.percentage}
                  />
                )}
                {errors.revision && <p role="alert">{errors.revision}</p>}
                <button
                  className="sd-primary"
                  type="submit"
                  disabled={processing || Boolean(errors.revision)}
                >
                  {processing ? 'Publishing…' : 'Publish deployment'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
      {dialog === 'unpublish' && (
        <Modal title="Unpublish site" close={close}>
          <p>
            Take the site offline? You can publish again at the same address.
          </p>
          <Form
            action={action}
            method="delete"
            disableWhileProcessing
            onSuccess={close}
          >
            {({ errors, processing }) => (
              <>
                <input name="revision" type="hidden" value={site.revision} />
                {errors.revision && <p role="alert">{errors.revision}</p>}
                <button type="button" data-initial-focus onClick={close}>
                  Cancel
                </button>
                <button
                  className="sd-danger"
                  type="submit"
                  disabled={processing || Boolean(errors.revision)}
                >
                  Confirm unpublish
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
    </section>
  );
}
