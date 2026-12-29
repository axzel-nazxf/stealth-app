import { useWorkspaceLinks } from '../lib/useWorkspaceLinks';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';
import { StealthMark } from '../components/StealthMark';
import './information.css';

interface Props {
  error: {
    status: number;
    message: string;
  };
}

export default function Error({ error }: Props) {
  const { signedIn, home } = useWorkspaceLinks();
  const { status, message } = error;
  const title =
    status === 404
      ? 'Page not found'
      : status === 403
        ? 'Access denied'
        : 'Request failed';
  const detail =
    (status === 404 && message === 'Not Found') ||
    (status === 403 && message === 'Forbidden')
      ? ''
      : message;
  return (
    <div className="stealth-info">
      <Head title={title} />
      <header className="si-header">
        <div className="si-wrap">
          <Link className="si-brand" href="/">
            <StealthMark />
            Stealth
          </Link>
        </div>
      </header>
      <main className="si-wrap si-status">
        <div className="si-heading">
          <span className="si-error-code">HTTP {status}</span>
          <h1>{title}</h1>
          <p>
            {detail ||
              (status === 403
                ? 'Your account does not have access to this page.'
                : status === 404
                  ? 'Check the address or return to a page you know.'
                  : 'Please try again in a moment.')}
          </p>
        </div>
        <Link href={signedIn ? home : '/'} className="si-back">
          <ArrowLeft aria-hidden="true" />
          {signedIn ? 'Back to dashboard' : 'Back to home'}
        </Link>
      </main>
    </div>
  );
}
