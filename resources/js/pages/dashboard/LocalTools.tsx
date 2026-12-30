import { useEffect, useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import Databases from './mysql/Databases';
import Observe from './observe/Observe';
import { ActivityProvider, useJournal } from './observe/journal';
import Storage from './storage/Storage';
import {
  examples,
  loadPreview,
  personal,
  type Preview,
  type Project,
} from './preview';

type Props = {
  page:
    'storage' | 'databases' | 'monitoring' | 'notifications' | 'activity-logs';
  email: string;
};

function readPreview(key: string): Preview {
  try {
    return loadPreview(key);
  } catch {
    return personal();
  }
}

function readSelection() {
  try {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (!hash) return;
    const pair: unknown = JSON.parse(hash);
    if (
      Array.isArray(pair) &&
      pair.length === 2 &&
      pair.every((item) => typeof item === 'string')
    )
      return hash;
  } catch {
    return undefined;
  }
}

export default function LocalTools({ page, email }: Props) {
  const account = email.trim().toLowerCase();
  const scope = `stealth-browser:${account}:personal`;
  const previewKey = `v2:stealth-browser-workspace:${account}`;
  const [preview, setPreview] = useState(() => readPreview(previewKey));
  const space = useMemo(
    () =>
      preview.spaces.find((workspace) => workspace.id === preview.active) ??
      preview.spaces[0] ??
      personal().spaces[0],
    [preview],
  );
  const journal = useJournal(scope, space);
  const [selection, setSelection] = useState(readSelection);
  const [warning, setWarning] = useState('');

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === previewKey || event.key === null)
        setPreview(readPreview(previewKey));
    }
    function syncSelection() {
      setSelection(readSelection());
    }
    window.addEventListener('storage', sync);
    window.addEventListener('hashchange', syncSelection);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('hashchange', syncSelection);
    };
  }, [previewKey]);

  function selectService(id?: string) {
    const url = new URL(window.location.href);
    url.hash = id ? encodeURIComponent(id) : '';
    history.replaceState(history.state, '', url);
    setSelection(id);
  }

  function saveProjects(projects: Project[]) {
    const next = {
      ...preview,
      spaces: preview.spaces.map((workspace) =>
        workspace.id === space.id ? { ...workspace, projects } : workspace,
      ),
    };
    setPreview(next);
    try {
      localStorage.setItem(previewKey, JSON.stringify(next));
      setWarning('');
    } catch {
      setWarning('Sample changes could not be saved in this browser.');
    }
  }

  function loadSamples() {
    saveProjects(structuredClone(examples));
    journal.record([
      {
        category: 'Workspace',
        message: 'Loaded simulated service examples',
        notice: 'Changes',
      },
    ]);
  }

  function clearSamples() {
    selectService();
    saveProjects([]);
    journal.record([
      {
        category: 'Workspace',
        message: 'Cleared simulated service examples',
        notice: 'Changes',
      },
    ]);
  }

  function navigate(destination: string, selection?: string) {
    const path =
      destination === 'Activity Logs'
        ? '/dashboard/activity-logs'
        : destination === 'Monitoring'
          ? '/dashboard/monitoring'
          : '/dashboard';
    router.visit(selection ? path + '#' + encodeURIComponent(selection) : path);
  }

  return (
    <ActivityProvider value={journal.record}>
      {warning && <p role="alert">{warning}</p>}
      {page === 'storage' ? (
        <Storage scope={scope} />
      ) : page === 'databases' ? (
        <Databases
          scope={scope}
          workspace="personal"
          localOnly
          link={() => {}}
          unlink={() => {}}
        />
      ) : (
        <Observe
          selection={selection}
          selectService={selectService}
          page={
            page === 'monitoring'
              ? 'Monitoring'
              : page === 'notifications'
                ? 'Notifications'
                : 'Activity Logs'
          }
          journal={journal}
          projects={space.projects}
          navigate={navigate}
          loadSamples={loadSamples}
          clearSamples={clearSamples}
        />
      )}
    </ActivityProvider>
  );
}
