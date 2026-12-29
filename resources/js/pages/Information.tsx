import { useWorkspaceLinks } from '../lib/useWorkspaceLinks';
import { Head, Link } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, RotateCw } from 'lucide-react';
import { StealthMark } from '../components/StealthMark';
import './information.css';

function Status() {
  const [result, setResult] = useState('Checking…');
  const [checkedAt, setCheckedAt] = useState<Date>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    async function check() {
      try {
        const res = await fetch('/up', {
          signal: controller.signal,
          cache: 'no-store',
          redirect: 'error',
        });
        if (active) setResult(res.ok ? 'Available' : 'Unavailable');
      } catch {
        if (active) setResult('Check failed');
      } finally {
        clearTimeout(timer);
        if (active) setCheckedAt(new Date());
      }
    }
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  return (
    <>
      <div className="si-heading">
        <h1>System status</h1>
        <p>Check whether the Stealth application is responding.</p>
      </div>
      <section className="si-health" aria-labelledby="si-health-heading">
        <div className="si-result">
          <span className="si-health-icon">
            <Activity aria-hidden="true" />
          </span>
          <div>
            <h2 id="si-health-heading">Stealth application</h2>
            <span className="si-endpoint">GET /up</span>
          </div>
          <span className="si-state" data-status={result} role="status">
            {result}
          </span>
        </div>
        <div className="si-check">
          <p>
            {checkedAt ? (
              <>
                Last checked at{' '}
                <time dateTime={checkedAt.toISOString()}>
                  {checkedAt.toLocaleTimeString('en-GB')}
                </time>
              </>
            ) : (
              'Waiting for a response'
            )}
          </p>
          <button
            type="button"
            disabled={result === 'Checking…'}
            onClick={() => {
              if (result === 'Checking…') return;
              setResult('Checking…');
              retry((n) => n + 1);
            }}
          >
            <RotateCw aria-hidden="true" />
            Check again
          </button>
        </div>
      </section>
    </>
  );
}
export default function Information() {
  const { signedIn, home } = useWorkspaceLinks();
  return (
    <div className="stealth-info">
      <Head title="Status" />
      <header className="si-header">
        <div className="si-wrap">
          <Link className="si-brand" href="/">
            <StealthMark />
            Stealth
          </Link>

          <Link className="si-sign-in" href={signedIn ? home : '/login'}>
            {signedIn ? 'Dashboard' : 'Sign in'}{' '}
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </header>
      <main className="si-wrap si-status">
        <Status />
      </main>
    </div>
  );
}
