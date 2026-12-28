export type ArchLayerId = 'ui' | 'logic' | 'api' | 'data';

export interface ArchLayer {
  id: ArchLayerId;
  label: string;
  description: string;
}

export interface ArchNode {
  id: string;
  viewTransitionName: string;
  layer: ArchLayerId;
  label: string;
  refPath: string;
  roleScope: string;
  summary: string;
}

export interface ArchFlowStep {
  nodeId: string;
  note: string;
}

export interface ArchFlow {
  id: string;
  label: string;
  description: string;
  steps: ArchFlowStep[];
}

export const ARCH_LAYERS: ArchLayer[] = [
  {
    id: 'ui',
    label: 'Halaman & UI',
    description: 'Komponen React 19 yang berinteraksi langsung dengan pengguna.',
  },
  {
    id: 'logic',
    label: 'Context & Adapter',
    description: 'Pengelola state, validasi, antrean offline, dan pemetaan skema.',
  },
  {
    id: 'api',
    label: 'Server API',
    description: 'Endpoint Express / Serverless dengan validasi token JWT & RBAC.',
  },
  {
    id: 'data',
    label: 'Supabase (DB & Storage)',
    description: 'Tabel PostgreSQL ber-RLS, RPC, Realtime, dan bucket privat.',
  },
];

/**
 * Seluruh node & relasi di bawah ini diverifikasi langsung terhadap kode sumber MoraJaws.
 */
export const ARCH_NODES: ArchNode[] = [
  // Layer: UI
  {
    id: 'login-page',
    viewTransitionName: 'mj-arch-login-page',
    layer: 'ui',
    label: 'LoginPage',
    refPath: 'src/pages/LoginPage.tsx',
    roleScope: 'Publik',
    summary: 'Form masuk dengan email atau username dan tautan atur kata sandi.',
  },
  {
    id: 'attendance-gate',
    viewTransitionName: 'mj-arch-attendance-gate',
    layer: 'ui',
    label: 'AttendanceGate',
    refPath: 'src/components/AttendanceGate.tsx',
    roleScope: 'Staf aktif',
    summary: 'Gerbang absensi wajib harian sebelum akses penuh halaman operasional.',
  },
  {
    id: 'import-wo-page',
    viewTransitionName: 'mj-arch-import-wo-page',
    layer: 'ui',
    label: 'ImportWoPage',
    refPath: 'src/pages/ImportWoPage.tsx',
    roleScope: 'Superadmin',
    summary: 'Unggah Excel atau tempel tabel untuk impor batch Work Order ke database.',
  },
  {
    id: 'assign-page',
    viewTransitionName: 'mj-arch-assign-page',
    layer: 'ui',
    label: 'AssignPage',
    refPath: 'src/pages/AssignPage.tsx',
    roleScope: 'Superadmin, Leader',
    summary: 'Penugasan Work Order kepada kontraktor dan teknisi lapangan.',
  },
  {
    id: 'installer-tasks-page',
    viewTransitionName: 'mj-arch-installer-tasks-page',
    layer: 'ui',
    label: 'InstallerTasksPage',
    refPath: 'src/pages/InstallerTasksPage.tsx',
    roleScope: 'Installer',
    summary: 'Daftar tugas harian teknisi, check-in, foto bukti, dan pengiriman laporan.',
  },
  {
    id: 'verification-page',
    viewTransitionName: 'mj-arch-verification-page',
    layer: 'ui',
    label: 'VerificationPage',
    refPath: 'src/pages/VerificationPage.tsx',
    roleScope: 'Superadmin, Dispatch',
    summary: 'Pemeriksaan laporan lapangan, foto bukti, peta koordinat, dan checklist QC.',
  },
  {
    id: 'livechat-page',
    viewTransitionName: 'mj-arch-livechat-page',
    layer: 'ui',
    label: 'LiveChatPage',
    refPath: 'src/pages/LiveChatPage.tsx',
    roleScope: 'Semua peran',
    summary: 'Thread komunikasi per Work Order dengan lampiran foto dan status baca.',
  },
  {
    id: 'profile-page',
    viewTransitionName: 'mj-arch-profile-page',
    layer: 'ui',
    label: 'ProfilePage',
    refPath: 'src/pages/ProfilePage.tsx',
    roleScope: 'Semua peran',
    summary: 'Informasi akun, ganti kata sandi, tema tampilan, dan foto profil privat.',
  },

  // Layer: Logic / Context & Adapter
  {
    id: 'auth-context',
    viewTransitionName: 'mj-arch-auth-context',
    layer: 'logic',
    label: 'AuthContext',
    refPath: 'src/context/AuthContext.tsx',
    roleScope: 'Global',
    summary: 'Mengelola sesi Supabase, verifikasi profil via /api/me, ping berkala, dan logout.',
  },
  {
    id: 'theme-context',
    viewTransitionName: 'mj-arch-theme-context',
    layer: 'logic',
    label: 'ThemePreferenceContext',
    refPath: 'src/context/ThemePreferenceContext.tsx',
    roleScope: 'Global',
    summary: 'Sinkronisasi tema terang/gelap per user dengan cache terisolasi & write guard.',
  },
  {
    id: 'profile-avatar-lib',
    viewTransitionName: 'mj-arch-profile-avatar-lib',
    layer: 'logic',
    label: 'profileAvatar.ts',
    refPath: 'src/lib/profileAvatar.ts',
    roleScope: 'Pemilik akun',
    summary: 'Validasi JPG/PNG/WebP ≤ 2 MB, query avatar_path terpisah, upload, signed URL, dan hapus foto lama.',
  },
  {
    id: 'leader-ops',
    viewTransitionName: 'mj-arch-leader-ops',
    layer: 'logic',
    label: 'leaderOps.ts',
    refPath: 'src/lib/leaderOps.ts',
    roleScope: 'Superadmin, Leader',
    summary: 'Menjalankan penugasan WO lewat RPC assign_wo serta pengelolaan kuota installer.',
  },
  {
    id: 'installer-ops',
    viewTransitionName: 'mj-arch-installer-ops',
    layer: 'logic',
    label: 'installerOps.ts',
    refPath: 'src/lib/installerOps.ts',
    roleScope: 'Installer',
    summary: 'Unggah selfie absensi, unggah foto evidence, dan kirim laporan via RPC submit_report.',
  },
  {
    id: 'verification-ops',
    viewTransitionName: 'mj-arch-verification-ops',
    layer: 'logic',
    label: 'verificationOps.ts',
    refPath: 'src/lib/verificationOps.ts',
    roleScope: 'Superadmin, Dispatch',
    summary: 'Ringkasan verifikasi via get_verification_summary dan keputusan QC via verify_report.',
  },
  {
    id: 'kpi-lib',
    viewTransitionName: 'mj-arch-kpi-lib',
    layer: 'logic',
    label: 'reportResultKpi.ts',
    refPath: 'src/lib/reportResultKpi.ts',
    roleScope: 'Superadmin, Dispatch, Leader',
    summary: 'Menghitung KPI hasil laporan terbaru lewat RPC get_latest_report_kpi_counts.',
  },
  {
    id: 'chat-send-api',
    viewTransitionName: 'mj-arch-chat-send-api',
    layer: 'logic',
    label: 'chatSendApi & chatAttachments',
    refPath: 'src/lib/chatSendApi.ts',
    roleScope: 'Semua peran',
    summary: 'Unggah lampiran ke chat-attachments lalu kirim pesan tervalidasi ke /api/chat-messages.',
  },

  // Layer: Server API
  {
    id: 'api-login',
    viewTransitionName: 'mj-arch-api-login',
    layer: 'api',
    label: 'POST /api/login',
    refPath: 'api/login.ts',
    roleScope: 'Publik',
    summary: 'Login berbasis username dengan lookup profil dan rate limit di sisi server.',
  },
  {
    id: 'api-me',
    viewTransitionName: 'mj-arch-api-me',
    layer: 'api',
    label: 'GET /api/me',
    refPath: 'api/me.ts',
    roleScope: 'Authenticated',
    summary: 'Memverifikasi token JWT, status aktif, peran, force logout, dan leader_scopes.',
  },
  {
    id: 'api-chat-messages',
    viewTransitionName: 'mj-arch-api-chat-messages',
    layer: 'api',
    label: 'POST /api/chat-messages',
    refPath: 'api/chat-messages.ts',
    roleScope: 'Superadmin, Dispatch, Installer',
    summary: 'Menulis pesan LiveChat di server dengan validasi cakupan WO, kategori, dan lampiran.',
  },
  {
    id: 'api-wo-admin',
    viewTransitionName: 'mj-arch-api-wo-admin',
    layer: 'api',
    label: '/api/wo-admin',
    refPath: 'api/wo-admin.ts',
    roleScope: 'Superadmin, Dispatch',
    summary: 'Operasi administratif Work Order terlindungi authGuard dan service role.',
  },

  // Layer: Supabase Data & Storage
  {
    id: 'db-profiles',
    viewTransitionName: 'mj-arch-db-profiles',
    layer: 'data',
    label: 'profiles',
    refPath: 'src/lib/schema.ts',
    roleScope: 'RLS',
    summary: 'Data akun, peran operasional, status aktif, kontraktor, area, dan kolom avatar_path.',
  },
  {
    id: 'db-user-preferences',
    viewTransitionName: 'mj-arch-db-user-preferences',
    layer: 'data',
    label: 'user_preferences',
    refPath: 'supabase/migrations/20261227_user_preferences_theme.sql',
    roleScope: 'Owner-only RLS',
    summary: 'Preferensi tema terang/gelap satu baris per auth.users.id dengan RLS auth.uid() = user_id.',
  },
  {
    id: 'bucket-avatars',
    viewTransitionName: 'mj-arch-bucket-avatars',
    layer: 'data',
    label: 'bucket: avatars',
    refPath: 'supabase/migrations/20261228120000_profile_avatars_bucket.sql',
    roleScope: 'Owner-only privat',
    summary: 'Bucket privat JPG/PNG/WebP maks 2 MB; path <uid>/<uuid>.<ext> via RPC set_own_avatar_path.',
  },
  {
    id: 'db-work-orders',
    viewTransitionName: 'mj-arch-db-work-orders',
    layer: 'data',
    label: 'work_orders',
    refPath: 'src/lib/schema.ts',
    roleScope: 'RLS & RPC',
    summary: 'Sumber utama tiket instalasi FTTH (import_wos, assign_wo, reschedule_wo).',
  },
  {
    id: 'bucket-attendance-evidence',
    viewTransitionName: 'mj-arch-bucket-attendance-evidence',
    layer: 'data',
    label: 'attendance & evidence',
    refPath: 'src/lib/schema.ts',
    roleScope: 'Privat RLS',
    summary: 'Bucket privat untuk selfie absensi harian dan foto bukti progress instalasi.',
  },
  {
    id: 'db-reports-verifications',
    viewTransitionName: 'mj-arch-db-reports-verifications',
    layer: 'data',
    label: 'reports & verifications',
    refPath: 'src/lib/schema.ts',
    roleScope: 'RLS & RPC',
    summary: 'Riwayat laporan installer (submit_report) dan keputusan QC (verify_report).',
  },
  {
    id: 'db-messages-bucket',
    viewTransitionName: 'mj-arch-db-messages-bucket',
    layer: 'data',
    label: 'messages & chat-attachments',
    refPath: 'supabase/migrations/20261222_livechat_stage4_storage_insert_policy.sql',
    roleScope: 'WO-scope RLS',
    summary: 'Pesan LiveChat Realtime dan bucket lampiran privat dengan policy per cakupan WO.',
  },
];

export const ARCH_FLOWS: ArchFlow[] = [
  {
    id: 'auth',
    label: 'Login & Sesi',
    description: 'Alur masuk akun, verifikasi peran server, dan gerbang absensi harian.',
    steps: [
      { nodeId: 'login-page', note: 'Pengguna mengisi email/username dan kata sandi.' },
      { nodeId: 'auth-context', note: 'Email masuk langsung via Supabase Auth; username diteruskan ke server.' },
      { nodeId: 'api-login', note: 'Lookup username, rate limit, dan pengembalian session token.' },
      { nodeId: 'api-me', note: 'Validasi JWT, cek force_logout_at, peran aktif, dan leader_scopes.' },
      { nodeId: 'db-profiles', note: 'Sumber otoritatif role, active, contractor_id, dan area.' },
      { nodeId: 'attendance-gate', note: 'Menjaga akses modul operasional sampai status absensi terpenuhi.' },
    ],
  },
  {
    id: 'wo-lifecycle',
    label: 'Impor & Assign WO',
    description: 'Pembuatan batch Work Order sampai penugasan ke teknisi.',
    steps: [
      { nodeId: 'import-wo-page', note: 'Superadmin mengunggah Excel / menempel tabel dan memanggil RPC import_wos.' },
      { nodeId: 'db-work-orders', note: 'Baris Work Order disimpan pada tabel work_orders.' },
      { nodeId: 'assign-page', note: 'Superadmin atau Leader memilih WO dan installer tujuan.' },
      { nodeId: 'leader-ops', note: 'Menjalankan assign_wo dengan pemeriksaan kuota dan cakupan area.' },
      { nodeId: 'api-wo-admin', note: 'Operasi administratif WO tambahan dijalankan via server terlindungi.' },
    ],
  },
  {
    id: 'field-verify',
    label: 'Laporan & Verifikasi',
    description: 'Pengiriman bukti lapangan installer hingga verifikasi QC & KPI.',
    steps: [
      { nodeId: 'installer-tasks-page', note: 'Teknisi membuka WO harian, check-in, dan melengkapi foto wajib.' },
      { nodeId: 'installer-ops', note: 'Mengunggah file dan memanggil RPC submit_report.' },
      { nodeId: 'bucket-attendance-evidence', note: 'Menyimpan selfie absen & foto progress secara privat.' },
      { nodeId: 'verification-page', note: 'Dispatch/Superadmin meninjau foto bukti dan checklist QC.' },
      { nodeId: 'verification-ops', note: 'Menyimpan hasil QC lewat RPC verify_report.' },
      { nodeId: 'db-reports-verifications', note: 'Menjadi sumber tunggal laporan terbaru dan riwayat verifikasi.' },
      { nodeId: 'kpi-lib', note: 'KPI dashboard dihitung via get_latest_report_kpi_counts.' },
    ],
  },
  {
    id: 'livechat',
    label: 'LiveChat Realtime',
    description: 'Pengiriman pesan dan lampiran foto terisolasi per cakupan WO.',
    steps: [
      { nodeId: 'livechat-page', note: 'Pengguna memilih thread WO dan menulis pesan atau memilih foto.' },
      { nodeId: 'chat-send-api', note: 'Foto diunggah ke bucket chat-attachments lalu dikirim ke endpoint server.' },
      { nodeId: 'api-chat-messages', note: 'Validasi JWT, cakupan WO, kategori teknisi, dan metadata lampiran.' },
      { nodeId: 'db-messages-bucket', note: 'Pesan tersimpan di messages dan foto dibaca lewat signed URL.' },
    ],
  },
  {
    id: 'profile',
    label: 'Profil, Tema & Avatar',
    description: 'Preferensi tampilan per user dan penyimpanan foto profil privat.',
    steps: [
      { nodeId: 'profile-page', note: 'Menampilkan data akun, toggle tema, dan kontrol unggah/hapus foto.' },
      { nodeId: 'theme-context', note: 'Upsert tema per user_id dan menampilkan error jika gagal sinkron.' },
      { nodeId: 'db-user-preferences', note: '1 baris per user dengan policy RLS select/insert/update owner-only.' },
      { nodeId: 'profile-avatar-lib', note: 'Validasi JPG/PNG/WebP ≤ 2 MB, unggah baru, panggil RPC, lalu hapus lama.' },
      { nodeId: 'bucket-avatars', note: 'Bucket privat owner-only & signed URL sementara.' },
      { nodeId: 'db-profiles', note: 'Kolom avatar_path diperbarui hanya lewat RPC set_own_avatar_path.' },
    ],
  },
];

export const ARCH_NODE_MAP: Record<string, ArchNode> = Object.fromEntries(
  ARCH_NODES.map((node) => [node.id, node]),
);
