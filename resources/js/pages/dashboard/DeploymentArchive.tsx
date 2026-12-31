import { useState } from 'react';
const limits = {
  site: { bytes: 8 * 1024 * 1024, label: '8 MiB' },
  backend: { bytes: 256 * 1024, label: '256 KiB' },
};

export function DeploymentArchive({
  kind,
  error,
  clearErrors,
  setError,
}: {
  kind: keyof typeof limits;
  error?: string;
  clearErrors: (field: 'archive') => void;
  setError: (field: 'archive', message: string) => void;
}) {
  const limit = limits[kind];
  const [github, setGitHub] = useState(false);
  return (
    <>
      <label>
        Deployment source
        <select
          value={github ? 'github' : 'zip'}
          onChange={(event) => {
            clearErrors('archive');
            setGitHub(event.target.value === 'github');
          }}
        >
          <option value="zip">ZIP archive</option>
          <option value="github">Public GitHub repository</option>
        </select>
      </label>
      {github ? (
        <>
          <label>
            Public repository
            <input
              name="repository"
              placeholder="owner/repository"
              maxLength={160}
              required
              aria-describedby="archive-help"
            />
          </label>
          <label>
            Branch
            <input name="branch" defaultValue="main" required maxLength={120} />
          </label>
          <label>
            Folder (optional)
            <input
              name="folder"
              placeholder={kind === 'site' ? 'dist' : 'api'}
              maxLength={180}
            />
          </label>
          <p id="archive-help">
            {kind === 'site'
              ? 'Publish supported web files in this folder, including JSON and text. Include index.html.'
              : 'Deploy only server.cjs up to 96 KiB. Listen on 0.0.0.0:8080 and return HTTP 2xx at /healthz.'}{' '}
            The public branch ZIP must be under 8 MiB. No build step or
            automatic updates.
          </p>
        </>
      ) : (
        <>
          <label>
            {kind === 'site' ? 'Site ZIP archive' : 'Backend ZIP archive'}
            <input
              name="archive"
              type="file"
              accept=".zip,application/zip"
              data-initial-focus
              aria-invalid={Boolean(error)}
              aria-describedby={
                error ? 'archive-help archive-error' : 'archive-help'
              }
              required
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                if (file && (file.size === 0 || file.size > limit.bytes)) {
                  input.value = '';
                  setError(
                    'archive',
                    file.size
                      ? `Choose a ZIP up to ${limit.label}. This file is too large.`
                      : 'The selected file is empty. Choose a ZIP archive.',
                  );
                } else {
                  clearErrors('archive');
                }
              }}
            />
          </label>
          <p id="archive-help">
            {kind === 'site'
              ? `Select a ZIP up to ${limit.label} with index.html at its root and any assets it uses. The site will be public on the hosting origin.`
              : `Choose a ZIP up to ${limit.label} containing only server.cjs up to 96 KiB. Listen on 0.0.0.0:8080 and return HTTP 2xx at /healthz. Network access and package installation are disabled.`}
          </p>
        </>
      )}
      {error && (
        <p role="alert" id="archive-error" className="wrap-anywhere">
          {error}
        </p>
      )}
    </>
  );
}
