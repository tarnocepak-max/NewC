import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  MoraJawsLoadingScreen,
  type MoraJawsLoadingVariant,
} from './components/MoraJawsLoadingScreen';
import { resolveAttendanceStageText, resolveSessionStageText } from './lib/loadingState';
import './index.css';

function Harness() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode') || 'session';
  const variant: MoraJawsLoadingVariant = mode.startsWith('attendance') ? 'attendance' : 'session';
  const isOffline = mode === 'offline' || mode === 'attendance-offline';
  const isTimeout = mode === 'timeout' || mode === 'attendance-timeout';
  const dual = mode === 'dual';
  const unmountTest = mode === 'unmount';

  const [mounted, setMounted] = useState(true);
  const [retries, setRetries] = useState(0);
  const [retrying, setRetrying] = useState(false);

  if (unmountTest) {
    if (!mounted) {
      return <div id="unmounted-ok">unmounted</div>;
    }
    queueMicrotask(() => setMounted(false));
  }

  if (dual) {
    return (
      <div className="flex flex-col">
        <MoraJawsLoadingScreen variant="session" statusText="Memeriksa sesi pengguna..." />
        <MoraJawsLoadingScreen variant="attendance" statusText="Memeriksa absensi..." />
      </div>
    );
  }

  const statusText =
    variant === 'session'
      ? resolveSessionStageText(mode === 'session-profile' ? 'verifying_profile' : 'checking_session', !isOffline)
      : resolveAttendanceStageText(!isOffline);

  return (
    <div data-retry-count={retries}>
      <MoraJawsLoadingScreen
        variant={variant}
        statusText={statusText}
        isOffline={isOffline}
        isTimeout={isTimeout}
        retrying={retrying}
        onRetry={() => {
          setRetries((c) => c + 1);
          setRetrying(true);
          window.setTimeout(() => setRetrying(false), 600);
        }}
        secondaryActionLabel={variant === 'attendance' ? 'Keluar' : undefined}
        onSecondaryAction={variant === 'attendance' ? () => undefined : undefined}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);
