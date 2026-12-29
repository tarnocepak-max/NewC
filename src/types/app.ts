import type { LucideIcon } from 'lucide-react';

export type AppRole = 'superadmin' | 'dispatch' | 'leader' | 'installer';

export type MenuGroupId = 'management_vendor' | 'data_system';

export interface MenuItem {
  id: string;
  label: string;
  path: string;
  description: string;
  icon: LucideIcon;
  implementedInStage1?: boolean;
}

export interface MenuGroupDefinition {
  id: MenuGroupId;
  label: string;
  icon: LucideIcon;
  itemIds: string[];
}

export type RoleSidebarEntry =
  | { kind: 'item'; id: string }
  | { kind: 'group'; group: MenuGroupDefinition };

export interface LeaderScopeRecord {
  leaderId: string;
  contractorId: string;
  contractorName?: string;
  area: string;
}

export interface ContractorRecord {
  id: string;
  name: string;
}

export interface UserProfile {
  id: string;
  email: string;
  username?: string | null;
  fullName: string | null;
  role: AppRole;
  active: boolean;
  mustChangePassword: boolean;
  contractorId: string | null;
  contractorName: string | null;
  area?: string | null;
  phone?: string | null;
  altEmail?: string | null;
  quota: number | null;
  leaderScopes?: LeaderScopeRecord[];
}

export interface StaffMember {
  id: string;
  email: string;
  username?: string | null;
  altEmail?: string | null;
  phone?: string | null;
  area?: string | null;
  fullName: string | null;
  role: AppRole;
  active: boolean;
  mustChangePassword: boolean;
  contractorId: string | null;
  contractorName: string | null;
  quota: number | null;
  lastSignInAt: string | null;
  leaderScopes: LeaderScopeRecord[];
}

export interface TemporaryCredential {
  userId: string;
  email: string;
  username?: string | null;
  fullName: string | null;
  role: AppRole;
  temporaryPassword: string;
}

export interface RecoveryTokenOnce {
  userId: string;
  email: string;
  username?: string | null;
  fullName: string | null;
  role: AppRole;
  actionLink: string;
  tokenHash?: string | null;
  setPasswordUrl?: string | null;
  verificationType?: string | null;
  expiresInHours?: number;
  expiresAt?: string;
}

export type ImportMode = 'new_only' | 'update';

export interface ImportWoPayload {
  wo_number: string;
  appointment_date: string;
  slot_time: string;
  customer_id: string;
  customer_name: string;
  phone1: string;
  phone2: string;
  phone3: string;
  contractor: string;
  area: string;
  street: string;
  street_alt: string;
  cluster_name: string;
  fdt_code: string;
  fat_code: string;
  category: string;
}

export interface ImportFailedRow {
  rowNumber: number;
  woNumber: string;
  customerName: string;
  reason: string;
  raw?: Partial<ImportWoPayload>;
}

export type WorkOrderStatus = 'Menunggu' | 'Proses' | 'Overdue' | 'Selesai' | 'Batal' | string;

export interface WorkOrderRow {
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
  contractorId?: string | null;
  contractor: string;
  installer: string;
  installerId?: string | null;
  status: WorkOrderStatus;
  scheduledAt: string | null;
  updatedAt: string | null;
  raw?: Record<string, unknown>;
}

export interface WorkOrderFilter {
  search: string;
  status: string;
  dateFrom: string;
  dateTo: string;
  contractor: string;
  area: string;
  slot: string;
  installer: string;
  sortBy: 'scheduledAt' | 'updatedAt' | 'ticketCode' | 'status';
  sortDir: 'asc' | 'desc';
  page: number;
  pageSize: number;
  overdueOnly?: boolean;
  activeOnly?: boolean;
  /** Cakupan dari kartu dashboard: all = tanpa batal, every = semua status, proses = assigned + on_progress */
  dashboardScope?: 'all' | 'every' | 'proses' | '';
  reportResult?: ReportResultType | '';
  reportDateFrom?: string;
  reportDateTo?: string;
  dispatchOutcome?: 'done' | 'pending' | 'cancelled' | 'reschedule' | '';
  decisionDateFrom?: string;
  decisionDateTo?: string;
}

export interface WorkOrderFilterOptions {
  contractors: string[];
  areas: string[];
  slots: string[];
  installers: string[];
  statuses: string[];
}

export interface WorkOrderQueryResult {
  rows: WorkOrderRow[];
  total: number;
  state: 'ready' | 'unconfigured' | 'schema_pending' | 'error';
  message: string | null;
}

export interface DashboardMetrics {
  total: number | null;
  proses: number | null;
  overdue: number | null;
  selesai: number | null;
  menunggu: number | null;
}

export interface WoPhotoRecord {
  id: string;
  url: string;
  caption: string;
  category: string;
  uploadedBy: string;
  createdAt: string | null;
}

export interface WoReportRecord {
  id: string;
  title: string;
  summary: string;
  status: string;
  author: string;
  createdAt: string | null;
  raw?: Record<string, unknown>;
}

export interface WoMessageRecord {
  id: string;
  senderName: string;
  senderRole: string;
  senderId: string | null;
  body: string;
  createdAt: string | null;
}

export interface WoEventRecord {
  id: string;
  eventType: string;
  actorName: string;
  actorRole: string;
  description: string;
  metadata: Record<string, unknown> | null;
  createdAt: string | null;
}

export interface DetailFetchResult<T> {
  items: T[];
  state: 'ready' | 'unconfigured' | 'table_missing' | 'error';
  message: string | null;
}

export interface SamedayWoInput {
  wo_number: string;
  appointment_date: string;
  slot_time: string;
  customer_id: string;
  customer_name: string;
  phone1: string;
  phone2: string;
  phone3: string;
  contractor_id?: string | null;
  contractor: string;
  area: string;
  street: string;
  street_alt: string;
  cluster_name: string;
  fdt_code: string;
  fat_code: string;
  category: string;
}

export interface RescheduleResultRow {
  woId: string;
  woNumber: string;
  oldDate: string | null;
  newDate: string;
  ok: boolean;
  error: string | null;
}

export type ReschedulePreviewStatus =
  | 'ready'
  | 'missing_wo'
  | 'invalid_date'
  | 'duplicate'
  | 'not_found'
  | 'final_status';

export interface RescheduleExcelPreviewRow {
  rowNumber: number;
  woNumber: string;
  newDate: string;
  rawDate: string;
  previewStatus: ReschedulePreviewStatus;
  message: string;
  matchedOrder: WorkOrderRow | null;
}

export interface WaTemplateItem {
  id?: string;
  name?: string;
  label?: string;
  body?: string;
  template?: string;
  text?: string;
}

export interface AppSettings {
  defaultQuota: number;
  slaHours: number;
  waTemplates: Array<string | WaTemplateItem>;
}

export interface InstallerDirectoryItem {
  id: string;
  email: string;
  username?: string | null;
  fullName: string | null;
  phone: string | null;
  active: boolean;
  mustChangePassword?: boolean;
  contractorId: string | null;
  contractorName: string | null;
  area?: string | null;
  dailyQuota: number | null;
  lastSignInAt?: string | null;
}

export interface AttendanceRecord {
  staffId: string;
  workDate: string;
  inAt: string | null;
  outAt: string | null;
  lat: number | null;
  lng: number | null;
  selfiePath: string | null;
  accuracyM?: number | null;
  inAddress?: string | null;
  outLat?: number | null;
  outLng?: number | null;
  outSelfiePath?: string | null;
  outAccuracyM?: number | null;
  outAddress?: string | null;
}

export type LeaveStatus = 'requested' | 'approved' | 'rejected' | string;

export interface LeaveRecord {
  id: string;
  staffId: string;
  dateFrom: string;
  dateTo: string;
  kind: string;
  note: string;
  status: LeaveStatus;
  decidedBy: string | null;
}

export type AssignMode = 'assign' | 'reassign';

export type AssignPreviewStatus =
  | 'ready'
  | 'leave_warning'
  | 'quota_override'
  | 'quota_full'
  | 'missing_wo'
  | 'missing_email'
  | 'duplicate'
  | 'not_found'
  | 'locked_status'
  | 'installer_not_found'
  | 'installer_inactive'
  | 'contractor_mismatch'
  | 'out_of_scope'
  | 'same_installer';

export interface AssignExcelPreviewRow {
  rowNumber: number;
  woNumber: string;
  installerEmail: string;
  previewStatus: AssignPreviewStatus;
  message: string;
  matchedOrder: WorkOrderRow | null;
  matchedInstaller: InstallerDirectoryItem | null;
  appointmentDate: string;
  currentLoad: number;
  projectedLoad: number;
  effectiveQuota: number;
  leaveRecord: LeaveRecord | null;
}

export interface AssignResultRow {
  woId: string;
  woNumber: string;
  installerId: string;
  installerName: string;
  installerEmail: string;
  previousInstaller: string;
  appointmentDate: string;
  ok: boolean;
  error: string | null;
}

export interface InstallerProgressRow {
  installer: InstallerDirectoryItem;
  effectiveQuota: number;
  loadToday: number;
  remainingQuota: number;
  totalWo: number;
  menunggu: number;
  proses: number;
  waitingVerification: number;
  selesai: number;
  overdue: number;
  batal: number;
  attendance: AttendanceRecord | null;
  activeLeave: LeaveRecord | null;
  workOrders: WorkOrderRow[];
}

export interface ContractorRecapRow {
  contractor: string;
  totalWo: number;
  unassigned: number;
  menunggu: number;
  proses: number;
  waitingVerification: number;
  selesai: number;
  overdue: number;
  batal: number;
  activeInstallers: number;
  totalDailyQuota: number;
  areas: Array<{
    area: string;
    totalWo: number;
    unassigned: number;
    proses: number;
    waitingVerification: number;
    selesai: number;
    overdue: number;
    batal: number;
  }>;
}
export type ReportResultType = 'done' | 'pending' | 'reschedule' | 'cancel';

export type EvidenceKind = 'checkin' | 'evidence';

export type EvidenceSlot =
  | 'customer_house'
  | 'fat_pole'
  | 'fat_attenuation'
  | 'fat_port'
  | 'customer_install'
  | 'barcode_sn'
  | 'opm'
  | 'speedtest'
  | 'kendala';

export interface SpeedtestMeta {
  download_mbps: number | null;
  upload_mbps: number | null;
  ping_ms: number | null;
}

export interface EvidenceMeta {
  captured_at_iso: string;
  captured_at_wib: string;
  wo_number: string;
  installer_name: string;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  offline_captured: boolean;
  speedtest?: SpeedtestMeta;
}

export interface EvidenceRecord {
  id: string;
  woId: string;
  kind: EvidenceKind;
  slot: EvidenceSlot | string;
  storagePath: string;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  meta: Record<string, unknown> | null;
  createdAt: string | null;
}

export type CheckinWorkflowStatus =
  | 'NOT_CHECKED_IN'
  | 'CHECKIN_PENDING'
  | 'CHECKIN_CONFIRMED'
  | 'CHECKIN_FAILED';

export interface DroplistItem {
  id: string;
  result: ReportResultType | string;
  reason: string;
  remark: string;
  active: boolean;
}

export interface GeoFix {
  lat: number;
  lng: number;
  accuracyM: number | null;
  capturedAtIso: string;
}

export type InstallerStepId =
  | 'detail'
  | 'checkin'
  | 'evidence'
  | 'technical'
  | 'result'
  | 'summary';

export interface InstallerWoDraft {
  woId: string;
  userId?: string;
  step: InstallerStepId;
  snOnt: string;
  opmDbm: string;
  actionTaken: string;
  materials: string;
  result: ReportResultType | '';
  reasonId: string;
  rescheduleDate: string;
  note: string;
  speedtestDownload: string;
  speedtestUpload: string;
  speedtestPing: string;
  signatureBlob: Blob | null;
  signatureUpdatedAt: string | null;
  updatedAt: string;
}

export type QueueItemStatus = 'pending' | 'uploading' | 'error';

export interface QueuedUploadItem {
  id: string;
  woId: string;
  userId?: string;
  woNumber: string;
  itemType: 'evidence' | 'signature' | 'attendance_selfie';
  kind: EvidenceKind | null;
  slot: EvidenceSlot | null;
  storagePath: string;
  contentType: string;
  blob: Blob;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  meta: Record<string, unknown> | null;
  status: QueueItemStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface SubmitReportExtra {
  reason_id: string | null;
  action_taken?: string | null;
  materials: string | null;
  opm_dbm: number | null;
  sn_ont: string | null;
  signature_path: string | null;
}

export interface QueuedReportItem {
  id: string;
  woId: string;
  userId?: string;
  woNumber: string;
  pWo: string;
  pResult: ReportResultType;
  pNote: string;
  pDate: string | null;
  pExtra: SubmitReportExtra;
  dependsOnUploadIds: string[];
  signatureQueueId: string | null;
  capturedAtIso: string;
  status: QueueItemStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface SyncQueueSnapshot {
  uploads: QueuedUploadItem[];
  reports: QueuedReportItem[];
  syncing: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
}

// ---------- Prompt 5: Verifikasi, Laporan Dispatch, LiveChat & WhatsApp ----------

export type VerificationDecision = 'approve' | 'revision';

export interface QcChecklistState {
  housePhotoOk: boolean;
  fatPhotoOk: boolean;
  attenuationPhotoOk: boolean;
  locationMatchOk: boolean;
  technicalDataOk: boolean;
}

export interface EvidenceGeoPoint {
  slot: 'customer_house' | 'fat_pole' | 'fat_attenuation';
  label: 'Rumah' | 'FAT' | 'Redaman';
  evidenceId: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  capturedAt: string | null;
  signedUrl: string | null;
  googleMapsUrl: string;
}

export interface EvidenceDistancePair {
  id: string;
  fromLabel: string;
  toLabel: string;
  meters: number;
}

export interface VerificationRecord {
  id: string;
  woId: string;
  reportId: string | null;
  decision: VerificationDecision;
  resultStatus: string;
  note: string;
  checklist: Partial<QcChecklistState> | null;
  verifiedBy: string | null;
  verifiedByName: string;
  createdAt: string | null;
  raw?: Record<string, unknown>;
}

export interface DispatchOutcomeRecord {
  id: string;
  woId: string;
  outcome: 'done' | 'pending' | 'cancelled' | 'reschedule';
  decidedBy: string;
  decidedByName?: string;
  decidedAt: string;
  previousOutcome: 'done' | 'pending' | 'cancelled' | 'reschedule' | null;
  verificationId: string | null;
  createdAt: string;
}

export interface DispatchReportRow {
  verificationId: string;
  verifiedAt: string | null;
  woId: string;
  woNumber: string;
  customerName: string;
  contractor: string;
  area: string;
  installer: string;
  reportId: string | null;
  reportResult: string;
  reportNote: string;
  decision: VerificationDecision;
  note: string;
  dispatchId: string | null;
  dispatchName: string;
  checklist: Partial<QcChecklistState> | null;
  workOrder: WorkOrderRow | null;
  report: WoReportRecord | null;
}

export interface DispatchReportFilter {
  dateFrom: string;
  dateTo: string;
  contractor: string;
  area: string;
  installer: string;
  dispatch: string;
  decision: 'all' | VerificationDecision;
  search: string;
}

export interface ManagedWaTemplate {
  id: string;
  name: string;
  body: string;
  active: boolean;
}

export type ChatDeliveryState = 'sending' | 'sent' | 'read' | 'failed';

export interface ChatMessageAttachment {
  path: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

export interface DraftChatAttachment {
  id: string;
  file: File;
  previewUrl: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
  status: 'pending' | 'uploading' | 'uploaded' | 'error';
  uploadedPath?: string | null;
  errorMessage?: string | null;
}

export interface ChatMessageItem {
  id: string;
  clientTempId?: string;
  woId: string;
  senderId: string | null;
  senderName: string;
  senderRole: string;
  body: string;
  attachments?: ChatMessageAttachment[];
  category?: string | null;
  createdAt: string | null;
  deliveryState: ChatDeliveryState;
  readByIds: string[];
  errorMessage?: string | null;
}

export interface ConversationSummary {
  woId: string;
  woNumber: string;
  customerName: string;
  status: string;
  contractor: string;
  area: string;
  installerName: string;
  lastMessageId: string;
  lastMessageBody: string;
  lastMessageAt: string | null;
  lastSenderName: string;
  lastSenderId: string | null;
  unreadCount: number;
  workOrder: WorkOrderRow | null;
}

export interface NotificationItem {
  id: string;
  userId: string | null;
  title: string;
  body: string;
  type: string;
  woId: string | null;
  woNumber: string | null;
  isRead: boolean;
  createdAt: string | null;
}

// ---------- Prompt 6: Jadwal, Absensi, Staff Online, Basecamp & Peta ----------

export interface OnlinePresenceUser {
  userId: string;
  fullName: string;
  email: string;
  role: AppRole;
  onlineAt: string;
}

export interface StaffDirectoryRecord {
  id: string;
  email: string;
  fullName: string | null;
  role: AppRole;
  active: boolean;
  contractorId: string | null;
  contractorName: string | null;
  dailyQuota: number | null;
}

export interface InstallerLastLocation {
  staffId: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  recordedAt: string;
}

export interface AttendanceStaffRow {
  staff: StaffDirectoryRecord;
  attendance: AttendanceRecord | null;
  activeLeave: LeaveRecord | null;
  lastLocation: InstallerLastLocation | null;
  presenceOnline: boolean;
  locationOnline: boolean;
  isOnline: boolean;
}

export type RosterShiftCode = 'K' | 'L';

export interface RosterSettings {
  version: number;
  cycleWorkDays: number;
  cycleOffDays: number;
  baseDate: string;
  staffOffsets: Record<string, number>;
  manualOverrides: Record<string, Record<string, RosterShiftCode>>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface BasecampRecord {
  id: string;
  name: string;
  contractorId: string | null;
  contractorName: string | null;
  area: string;
  address: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  notes: string;
  active: boolean;
  createdAt: string | null;
}

export interface MapEvidencePoint {
  id: string;
  woId: string;
  woNumber: string;
  customerName: string;
  contractor: string;
  area: string;
  installerName: string;
  installerId: string | null;
  kind: EvidenceKind;
  slot: string;
  storagePath: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  createdAt: string | null;
}

// ---------- Prompt 8: Pengaturan, Database, Kualitas Data, Audit & Notifikasi ----------

export interface MenuPreferenceItem {
  id: string;
  visible: boolean;
  groupId?: MenuGroupId | 'top' | 'bottom' | null;
}

export type RoleMenuConfigMap = Record<AppRole, MenuPreferenceItem[]>;

export interface VersionedRoleMenuConfig {
  version: 2;
  roles: RoleMenuConfigMap;
}

export type WorkOrderColumnKey =
  | 'ticketCode'
  | 'customerName'
  | 'phone1'
  | 'address'
  | 'area'
  | 'slotTime'
  | 'source'
  | 'serviceType'
  | 'contractor'
  | 'installer'
  | 'status'
  | 'scheduledAt'
  | 'overdueDays'
  | 'updatedAt';

export interface ColumnPreferenceItem {
  key: WorkOrderColumnKey;
  visible: boolean;
}

export type RoleColumnConfigMap = Record<AppRole, ColumnPreferenceItem[]>;

export interface EmailNotifySettings {
  enabled: boolean;
  onAssign: boolean;
  onRevision: boolean;
  replyTo: string;
}

export type SoundPreset = 'ringkas' | 'jelas' | 'lembut';

export interface NotificationSoundSettings {
  enabled: boolean;
  preset: SoundPreset;
  volume: number; // 0..100
}

export interface FullAppSettings {
  defaultQuota: number;
  slaHours: number;
  waTemplates: ManagedWaTemplate[];
  menuConfig: RoleMenuConfigMap;
  columnConfig: RoleColumnConfigMap;
  emailNotify: EmailNotifySettings;
  notificationSound: NotificationSoundSettings;
}

export interface TableSummaryItem {
  table: string;
  label: string;
  count: number | null;
  status: 'ready' | 'missing' | 'restricted' | 'error';
  message: string | null;
}

export interface ManagedWorkOrderRow extends WorkOrderRow {
  deletedAt: string | null;
}

export interface DuplicateCustomerIssue {
  key: string;
  reason: 'customer_id' | 'nama_telepon';
  customerId: string;
  customerName: string;
  phone: string;
  count: number;
  woIds: string[];
  woNumbers: string[];
}

export interface InvalidPhoneIssue {
  woId: string;
  woNumber: string;
  customerName: string;
  field: 'phone1' | 'phone2' | 'phone3';
  value: string;
  reason: string;
}

export interface ContractorWithoutLeaderIssue {
  contractorId: string;
  contractorName: string;
  activeInstallers: number;
  totalWo: number;
}

export interface DataQualityReport {
  scannedAt: string;
  totalWoScanned: number;
  totalContractorsScanned: number;
  duplicateCustomers: DuplicateCustomerIssue[];
  invalidPhones: InvalidPhoneIssue[];
  contractorsWithoutLeader: ContractorWithoutLeaderIssue[];
}

export interface AuditLogEntry {
  id: string;
  userId: string | null;
  userName: string;
  userEmail: string;
  userRole: string;
  action: string;
  metadata: Record<string, unknown> | null;
  createdAt: string | null;
}

export interface SystemHealthSnapshot {
  checkedAt: string;
  apiOk: boolean;
  apiLatencyMs: number | null;
  supabaseUrlConfigured: boolean;
  serviceRoleConfigured: boolean;
  schemaConfigured: boolean;
  resendConfigured: boolean;
  resendFromConfigured: boolean;
  dbOk: boolean;
  dbLatencyMs: number | null;
  dbError: string | null;
  browserOnline: boolean;
  buckets: Array<{ name: string; ok: boolean; detail: string }>;
  tables: TableSummaryItem[];
}

