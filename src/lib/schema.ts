/**
 * Kontrak skema Supabase tunggal MoraJaws.
 * Disesuaikan dengan tabel, kolom, dan RPC yang telah dikonfirmasi pengguna.
 * Adapter detail WO (foto, laporan, chat, events) memakai nama default dan dapat
 * diubah di satu tempat ini apabila struktur database berbeda.
 */
export interface SchemaMapping {
  profilesTable: string;
  profileIdColumn: string;
  profileRoleColumn: string;
  profileNameColumn: string;
  profileUsernameColumn: string;
  profileEmailColumn: string;
  profileAreaColumn: string;
  profilePhoneColumn: string;
  profileActiveColumn: string;
  profileContractorIdColumn: string;
  profileQuotaColumn: string;
  contractorsTable: string;
  basecampsTable: string;
  leaderScopesTable: string;
  auditLogsTable: string;
  settingsTable: string;
  attendanceTable: string;
  leavesTable: string;
  evidenceTable: string;
  droplistsTable: string;
  installerLocationsTable: string;
  workOrdersTable: string;
  reportsTable: string;
  verificationsTable: string;
  messageReadsTable: string;
  notificationsTable: string;
  storageBuckets: {
    evidence: string;
    attendance: string;
    chatAttachments: string;
  };
  detailTables: {
    photos: string;
    reports: string;
    messages: string;
    events: string;
  };
  woColumns: {
    id: string;
    ticketCode: string;
    customerId: string;
    customerName: string;
    phone1: string;
    phone2: string;
    phone3: string;
    address: string;
    streetAlt: string;
    clusterName: string;
    area: string;
    fdtCode: string;
    fatCode: string;
    slotTime: string;
    source: string;
    serviceType: string;
    contractorId: string;
    installerId: string;
    status: string;
    scheduledAt: string;
    updatedAt: string;
  };
  rpcs: {
    dashboardMetrics: string | null;
    ping: string;
    importWos: string;
    rescheduleWo: string;
    assignWo: string;
    submitReport: string;
    verifyReport: string;
    endSessions: string;
    latestReportKpiCounts: string;
    wosByLatestReport: string;
    unreadCount: string;
    todayWaitingVerificationCount: string;
    verificationSummary: string;
    verificationQueue: string;
  };
}

const quotaColOverride = (import.meta.env.VITE_SUPABASE_QUOTA_COLUMN as string | undefined)?.trim();

export const SCHEMA_MAPPING: SchemaMapping = {
  profilesTable: 'profiles',
  profileIdColumn: 'id',
  profileRoleColumn: 'role',
  profileNameColumn: 'full_name',
  profileUsernameColumn: 'username',
  profileEmailColumn: 'email',
  profileAreaColumn: 'area',
  profilePhoneColumn: 'phone',
  profileActiveColumn: 'active',
  profileContractorIdColumn: 'contractor_id',
  profileQuotaColumn: quotaColOverride || 'daily_quota',
  contractorsTable: 'contractors',
  basecampsTable: 'basecamps',
  leaderScopesTable: 'leader_scopes',
  auditLogsTable: 'audit_logs',
  settingsTable: 'settings',
  attendanceTable: 'attendance',
  leavesTable: 'leaves',
  evidenceTable: 'evidence',
  droplistsTable: 'droplists',
  installerLocationsTable: 'installer_locations',
  workOrdersTable: 'work_orders',
  reportsTable: 'reports',
  verificationsTable: 'verifications',
  messageReadsTable: 'message_reads',
  notificationsTable: 'notifications',
  storageBuckets: {
    evidence: 'evidence',
    attendance: 'attendance',
    chatAttachments: 'chat-attachments',
  },
  detailTables: {
    photos: 'wo_photos',
    reports: 'wo_reports',
    messages: 'messages',
    events: 'wo_events',
  },
  woColumns: {
    id: 'id',
    ticketCode: 'wo_number',
    customerId: 'customer_id',
    customerName: 'customer_name',
    phone1: 'phone1',
    phone2: 'phone2',
    phone3: 'phone3',
    address: 'street',
    streetAlt: 'street_alt',
    clusterName: 'cluster_name',
    area: 'area',
    fdtCode: 'fdt_code',
    fatCode: 'fat_code',
    slotTime: 'slot_time',
    source: 'source',
    serviceType: 'category',
    contractorId: 'contractor_id',
    installerId: 'installer_id',
    status: 'status',
    scheduledAt: 'appointment_date',
    updatedAt: 'updated_at',
  },
  rpcs: {
    dashboardMetrics: null,
    ping: 'ping',
    importWos: 'import_wos',
    rescheduleWo: 'reschedule_wo',
    assignWo: 'assign_wo',
    submitReport: 'submit_report',
    verifyReport: 'verify_report',
    endSessions: 'end_sessions',
    latestReportKpiCounts: 'get_latest_report_kpi_counts',
    wosByLatestReport: 'get_wos_by_latest_report',
    unreadCount: 'get_unread_count',
    todayWaitingVerificationCount: 'get_today_waiting_verification_count',
    verificationSummary: 'get_verification_summary',
    verificationQueue: 'get_verification_queue',
  },
};

export const isProfileSchemaReady = Boolean(SCHEMA_MAPPING.profilesTable);
export const isWorkOrderSchemaReady = Boolean(SCHEMA_MAPPING.workOrdersTable);
