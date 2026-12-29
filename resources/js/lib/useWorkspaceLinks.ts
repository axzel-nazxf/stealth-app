import { usePage } from '@inertiajs/react';

export function useWorkspaceLinks() {
  const { auth } = usePage<{ auth?: { role: 'customer' | 'admin' } }>().props;
  const home = auth?.role === 'admin' ? '/admin' : '/dashboard';
  return { signedIn: Boolean(auth), home, support: home + '/support' };
}
