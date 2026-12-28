import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemePreferenceProvider } from './context/ThemePreferenceContext';
import { SettingsProvider } from './context/SettingsContext';
import { InstallerRuntimeProvider } from './context/InstallerRuntimeContext';
import { OfflineSyncFeedbackProvider } from './context/OfflineSyncFeedbackContext';
import { PresenceProvider } from './context/PresenceContext';
import { ToastProvider, useToast } from './context/ToastContext';
import {
  ROLE_MENUS,
  canRoleAccessPath,
  matchMenuByPath,
  normalizePathname,
} from './config/navigation';
import { AppShell } from './components/AppShell';
import { AttendanceGate } from './components/AttendanceGate';
import { MoraJawsLoadingScreen } from './components/MoraJawsLoadingScreen';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { LOADING_TIMEOUT_MS, resolveSessionStageText } from './lib/loadingState';
import { LoginPage } from './pages/LoginPage';
import { SetPasswordPage } from './pages/SetPasswordPage';
import { PendingActivationPage } from './pages/PendingActivationPage';
import { ForcePasswordChangePage } from './pages/ForcePasswordChangePage';
import { DashboardPage } from './pages/DashboardPage';
import { WorkOrdersPage } from './pages/WorkOrdersPage';
import { ProfilePage } from './pages/ProfilePage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import { ImportWoPage } from './pages/ImportWoPage';
import { OverduePage } from './pages/OverduePage';
import { FormSamedayPage } from './pages/FormSamedayPage';
import { AssignPage } from './pages/AssignPage';
import { ReassignPage } from './pages/ReassignPage';
import { InstallersPage } from './pages/InstallersPage';
import { QuotaPage } from './pages/QuotaPage';
import { ProgressPage } from './pages/ProgressPage';
import { InstallerTasksPage } from './pages/InstallerTasksPage';
import { VerificationPage } from './pages/VerificationPage';
import { ReportsPage } from './pages/ReportsPage';
import { SlaPage } from './pages/SlaPage';
import { LiveChatPage } from './pages/LiveChatPage';
import { WhatsAppPage } from './pages/WhatsAppPage';
import { SchedulePage } from './pages/SchedulePage';
import { ContractorsBasecampsPage } from './pages/ContractorsBasecampsPage';
import { MapPage } from './pages/MapPage';
import { SettingsPage } from './pages/SettingsPage';
import { DatabasePage } from './pages/DatabasePage';
import { AuditLogPage } from './pages/AuditLogPage';
import { LoginLogPage } from './pages/LoginLogPage';
import { SyncStatusPage } from './pages/SyncStatusPage';
import { ArchitectureMorphPage } from './pages/ArchitectureMorphPage';
import { ModulePlaceholderPage } from './pages/ModulePlaceholderPage';
import type { WorkOrderRow } from './types/app';

function MoraJawsWorkspace() {
  const { user, loading, sessionStage, refreshProfile } = useAuth();
  const isOnline = useOnlineStatus();
  const { showToast } = useToast();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');
  const [pendingChatWoId, setPendingChatWoId] = useState<string | null>(null);
  const [pendingVerifyWoId, setPendingVerifyWoId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('wo');
  });
  const [pendingWaOrder, setPendingWaOrder] = useState<WorkOrderRow | null>(null);
  const [searchKey, setSearchKey] = useState<string>(() => window.location.search || '');
  const [sessionTimedOut, setSessionTimedOut] = useState(false);
  const [sessionRetrying, setSessionRetrying] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const sessionRetryRef = useRef(false);
  const lastForbiddenKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setSessionTimedOut(false);
      return;
    }
    setSessionTimedOut(false);
    const timer = window.setTimeout(() => {
      setSessionTimedOut(true);
    }, LOADING_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [loading, sessionAttempt]);

  const handleRetrySession = useCallback(async () => {
    if (sessionRetryRef.current) return;
    sessionRetryRef.current = true;
    setSessionRetrying(true);
    setSessionTimedOut(false);
    setSessionAttempt((n) => n + 1);
    try {
      await refreshProfile();
    } finally {
      sessionRetryRef.current = false;
      setSessionRetrying(false);
    }
  }, [refreshProfile]);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname || '/');
      setSearchKey(window.location.search || '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    const [pathOnly, queryOnly] = nextPath.split('?');
    setPathname(pathOnly || '/');
    setSearchKey(queryOnly ? `?${queryOnly}` : '');
  }, []);

  const openWoChat = useCallback(
    (woId: string) => {
      setPendingChatWoId(woId);
      navigate('/livechat');
    },
    [navigate],
  );

  const openVerification = useCallback(
    (woId: string) => {
      setPendingVerifyWoId(woId);
      navigate(`/verifikasi?wo=${encodeURIComponent(woId)}`);
    },
    [navigate],
  );

  const openWoWhatsApp = useCallback(
    (order: WorkOrderRow) => {
      setPendingWaOrder(order);
      navigate('/whatsapp');
    },
    [navigate],
  );

  const isLegacyAttendanceRoute = pathname === '/absensi' || pathname === '/attendance';
  const isLegacyRecapRoute = pathname === '/rekap-kontraktor';

  const legacyAttendanceRedirect = (() => {
    if (!user || !user.active || user.mustChangePassword) return null;
    if (isLegacyRecapRoute) {
      return canRoleAccessPath(user.role, '/laporan') ? '/laporan?tab=rekap' : null;
    }
    if (!isLegacyAttendanceRoute) return null;
    const params = new URLSearchParams(searchKey);
    const statusParam = params.get('status');
    if (statusParam && canRoleAccessPath(user.role, '/progress')) {
      return `/progress?tab=recap&subtab=staff&status=${encodeURIComponent(statusParam)}`;
    }
    if (canRoleAccessPath(user.role, '/jadwal')) {
      return '/jadwal';
    }
    return null;
  })();

  useEffect(() => {
    if (!user || !legacyAttendanceRedirect) return;
    window.history.replaceState({}, '', legacyAttendanceRedirect);
    const [pathOnly, queryOnly] = legacyAttendanceRedirect.split('?');
    setPathname(pathOnly || '/');
    setSearchKey(queryOnly ? `?${queryOnly}` : '');
  }, [legacyAttendanceRedirect, user]);

  const isRecoveryRoute =
    pathname === '/atur-password' ||
    searchKey.includes('type=recovery') ||
    (typeof window !== 'undefined' && window.location.hash.includes('type=recovery'));

  const canEvaluateGuard = Boolean(
    !loading && user && user.active && !user.mustChangePassword && !isRecoveryRoute,
  );
  const effectivePath = legacyAttendanceRedirect
    ? legacyAttendanceRedirect.split('?')[0]
    : pathname;
  const matchedMenu = canEvaluateGuard && user ? matchMenuByPath(user.role, effectivePath) : null;
  const isForbiddenRoute = Boolean(
    canEvaluateGuard && user && !legacyAttendanceRedirect && matchedMenu === null,
  );

  useEffect(() => {
    if (!isForbiddenRoute || !user) {
      lastForbiddenKeyRef.current = null;
      return;
    }
    const guardKey = `${user.role}:${normalizePathname(pathname)}${searchKey}`;
    if (lastForbiddenKeyRef.current === guardKey) return;
    lastForbiddenKeyRef.current = guardKey;
    window.history.replaceState({}, '', '/');
    setPathname('/');
    setSearchKey('');
    showToast({
      type: 'warning',
      title: 'Anda tidak memiliki akses ke halaman ini',
    });
  }, [isForbiddenRoute, pathname, searchKey, showToast, user]);

  if (isRecoveryRoute) {
    return <SetPasswordPage onBackToLogin={() => navigate('/')} />;
  }

  if (loading) {
    return (
      <MoraJawsLoadingScreen
        variant="session"
        statusText={resolveSessionStageText(sessionStage, isOnline)}
        isOffline={!isOnline}
        isTimeout={sessionTimedOut}
        retrying={sessionRetrying}
        onRetry={() => void handleRetrySession()}
      />
    );
  }

  if (!user) {
    return <LoginPage onNavigateSetPassword={() => navigate('/atur-password')} />;
  }

  if (!user.active) {
    return <PendingActivationPage />;
  }

  if (user.mustChangePassword) {
    return <ForcePasswordChangePage />;
  }

  if (isForbiddenRoute) {
    return <div className="min-h-[100dvh] mj-auth-wallpaper" />;
  }

  const activeMenu = matchedMenu ?? ROLE_MENUS[user.role][0];

  const renderContent = () => {
    if (activeMenu.id === 'dashboard') {
      return <DashboardPage onNavigate={navigate} onOpenVerification={openVerification} />;
    }
    if (activeMenu.id === 'tiket_wo') {
      return <WorkOrdersPage key={`wo-${searchKey}`} title="Tiket WO" />;
    }
    if (activeMenu.id === 'overdue' && user.role !== 'installer') {
      return <OverduePage onNavigate={navigate} />;
    }
    if (activeMenu.id === 'form_sameday' && user.role === 'dispatch') {
      return <FormSamedayPage onNavigate={navigate} />;
    }
    if (activeMenu.id === 'tugas_saya') {
      return user.role === 'installer' ? (
        <InstallerTasksPage />
      ) : (
        <WorkOrdersPage title="Tugas Saya" forceCardLayout />
      );
    }
    if (activeMenu.id === 'profil') {
      return <ProfilePage />;
    }
    if (activeMenu.id === 'kelola_staff' && user.role === 'superadmin') {
      return <StaffManagementPage onNavigateInstallers={() => navigate('/installer')} />;
    }
    if (activeMenu.id === 'import' && user.role === 'superadmin') {
      return <ImportWoPage />;
    }
    if (
      activeMenu.id === 'assign' &&
      (user.role === 'leader' || user.role === 'superadmin')
    ) {
      return <AssignPage />;
    }
    if (
      activeMenu.id === 'reassign' &&
      (user.role === 'leader' || user.role === 'superadmin')
    ) {
      return <ReassignPage />;
    }
    if (
      activeMenu.id === 'installer' &&
      (user.role === 'leader' || user.role === 'superadmin')
    ) {
      return <InstallersPage />;
    }
    if (
      activeMenu.id === 'kuota' &&
      (user.role === 'leader' || user.role === 'superadmin')
    ) {
      return <QuotaPage />;
    }
    if (
      activeMenu.id === 'progress' &&
      (user.role === 'leader' || user.role === 'superadmin' || user.role === 'dispatch')
    ) {
      return <ProgressPage />;
    }
    if (
      activeMenu.id === 'verifikasi' &&
      (user.role === 'superadmin' || user.role === 'dispatch')
    ) {
      return (
        <VerificationPage
          initialWoId={pendingVerifyWoId}
          onOpenChat={(order) => openWoChat(order.id)}
          onOpenWhatsApp={openWoWhatsApp}
          onNavigate={navigate}
        />
      );
    }
    if (
      activeMenu.id === 'laporan' &&
      (user.role === 'superadmin' || user.role === 'dispatch' || user.role === 'leader')
    ) {
      return <ReportsPage key={`rep-${user.role}-${searchKey}`} onNavigate={navigate} />;
    }
    if (
      activeMenu.id === 'sla' &&
      (user.role === 'superadmin' || user.role === 'dispatch' || user.role === 'leader')
    ) {
      return <SlaPage key={`sla-${user.role}`} />;
    }
    if (activeMenu.id === 'livechat') {
      return (
        <LiveChatPage
          initialWoId={pendingChatWoId}
          onOpenWhatsApp={openWoWhatsApp}
        />
      );
    }
    if (activeMenu.id === 'whatsapp') {
      return <WhatsAppPage initialOrder={pendingWaOrder} />;
    }
    if (activeMenu.id === 'jadwal') {
      return <SchedulePage />;
    }
    if (
      activeMenu.id === 'kontraktor_basecamp' &&
      (user.role === 'superadmin' || user.role === 'dispatch')
    ) {
      return <ContractorsBasecampsPage onNavigateMap={() => navigate('/peta')} />;
    }
    if (activeMenu.id === 'basecamp' && user.role === 'leader') {
      return <ContractorsBasecampsPage basecampOnly onNavigateMap={() => navigate('/peta')} />;
    }
    if (
      activeMenu.id === 'peta' &&
      (user.role === 'superadmin' || user.role === 'dispatch' || user.role === 'leader')
    ) {
      return <MapPage />;
    }
    if (activeMenu.id === 'pengaturan' && (user.role === 'superadmin' || user.role === 'dispatch')) {
      return <SettingsPage />;
    }
    if (activeMenu.id === 'database' && (user.role === 'superadmin' || user.role === 'dispatch')) {
      return <DatabasePage initialTab="summary" />;
    }
    if (activeMenu.id === 'hapus_data' && (user.role === 'superadmin' || user.role === 'dispatch')) {
      return <DatabasePage initialTab="wo_delete" deleteOnlyMode pageTitle="Hapus Data" />;
    }
    if (activeMenu.id === 'audit_data_backup' && user.role === 'superadmin') {
      return <DatabasePage initialTab="quality" pageTitle="Audit Data & Backup" />;
    }
    if (activeMenu.id === 'sinkronisasi' && user.role === 'superadmin') {
      return <SyncStatusPage />;
    }
    if (activeMenu.id === 'audit_log' && user.role === 'superadmin') {
      return <AuditLogPage />;
    }
    if (activeMenu.id === 'login_log' && user.role === 'superadmin') {
      return <LoginLogPage />;
    }
    if (activeMenu.id === 'arsitektur' && user.role === 'superadmin') {
      return <ArchitectureMorphPage />;
    }
    return <ModulePlaceholderPage menu={activeMenu} />;
  };

  return (
    <SettingsProvider>
      <PresenceProvider>
        <InstallerRuntimeProvider>
          <OfflineSyncFeedbackProvider>
            <AttendanceGate>
              <AppShell activeMenu={activeMenu} onNavigate={navigate} onOpenWoChat={openWoChat}>
                <div key={activeMenu.id} className="page-fade-in">
                  {renderContent()}
                </div>
              </AppShell>
            </AttendanceGate>
          </OfflineSyncFeedbackProvider>
        </InstallerRuntimeProvider>
      </PresenceProvider>
    </SettingsProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ThemePreferenceProvider>
          <MoraJawsWorkspace />
        </ThemePreferenceProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
