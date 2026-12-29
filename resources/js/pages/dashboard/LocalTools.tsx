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

  useEffect(() => {
    try {
      localStorage.setItem(previewKey, JSON.stringify(preview));
    } catch {
      // Resource data is stored separately in IndexedDB.
    }
  }, [preview, previewKey]);

  function saveProjects(projects: Project[]) {
    setPreview((current) => ({
      ...current,
      spaces: current.spaces.map((workspace) =>
        workspace.id === space.id ? { ...workspace, projects } : workspace,
      ),
    }));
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
    router.visit(path, {
      preserveScroll: true,
      onSuccess: () => {
        if (selection) window.location.hash = encodeURIComponent(selection);
      },
    });
  }

  return (
    <ActivityProvider value={journal.record}>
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
