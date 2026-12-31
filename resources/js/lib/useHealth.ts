import { useEffect, useState } from 'react';
export function useHealth() {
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
  function refresh() {
    if (result === 'Checking…') return;
    setResult('Checking…');
    retry((n) => n + 1);
  }
  return { result, checkedAt, refresh };
}
