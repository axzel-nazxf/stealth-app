import { Head, Link } from '@inertiajs/react';
import { ArrowUpRight, Archive, MessagesSquare, Terminal } from 'lucide-react';
import { StealthMark } from '../components/StealthMark';
import { useWorkspaceLinks } from '../lib/useWorkspaceLinks';

const workflows = [
  {
    icon: Archive,
    title: 'Static sites',
    detail:
      'Upload a built site as a ZIP archive. Publish an update or take the site offline from its project.',
  },
  {
    icon: Terminal,
    title: 'Node.js services',
    detail:
      'With a runner connected, deploy an application, inspect its logs and roll back a release.',
  },
  {
    icon: MessagesSquare,
    title: 'Support',
    detail:
      'Keep questions and replies in a private ticket shared with the administrators of this instance.',
  },
];

export default function Welcome({ name }: { name: string }) {
  const { signedIn, home, support } = useWorkspaceLinks();
  return (
    <div className="min-h-screen bg-[#fafaf8] text-neutral-950 dark:bg-neutral-950 dark:text-neutral-100">
      <Head title={name} />
      <div className="mx-auto max-w-6xl px-6 sm:px-12">
        <nav
          aria-label="Main"
          className="flex items-center justify-between border-b border-current/15 py-6 text-sm font-medium"
        >
          <Link href="/" className="flex items-center gap-2">
            <StealthMark />
            {name}
          </Link>
          <Link
            href={signedIn ? support : '/login'}
            className="hover:underline"
          >
            {signedIn ? 'Support' : 'Sign in'}
          </Link>
        </nav>
        <main>
          <section className="py-16 sm:py-24">
            <p className="mb-6 font-mono text-xs tracking-wider text-blue-700 uppercase dark:text-blue-300">
              Self-hosted workspace
            </p>
            <h1 className="max-w-3xl text-5xl leading-[1.02] font-medium tracking-[-0.055em] sm:text-7xl">
              Manage projects and releases in one place.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-neutral-600 dark:text-neutral-400">
              Organize your projects, publish static sites and get help from
              your hosting team. Hosting options depend on this instance’s
              configuration.
            </p>
            <Link
              className="mt-8 inline-flex items-center gap-4 rounded-lg bg-blue-700 px-5 py-3 text-sm font-medium text-white hover:bg-blue-800"
              href={signedIn ? home : '/sign-up'}
            >
              {signedIn ? 'Open dashboard' : 'Create account'}{' '}
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </section>
          <section
            aria-label="Workflows"
            className="grid gap-8 border-y border-current/15 py-9 md:grid-cols-3"
          >
            {workflows.map(({ icon: Icon, title, detail }) => (
              <div key={title}>
                <Icon size={22} strokeWidth={1.6} aria-hidden="true" />
                <h2 className="mt-4 text-base font-semibold">{title}</h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {detail}
                </p>
              </div>
            ))}
          </section>
        </main>
        <footer className="flex justify-between gap-4 py-6 text-sm">
          <span>{name}</span>
          <Link className="hover:underline" href="/status">
            System status
          </Link>
        </footer>
      </div>
    </div>
  );
}
