// <define:import.meta.env>
var define_import_meta_env_default = {};

// src/lib/installerMonitoring.ts
import * as XLSX2 from "xlsx";

// src/lib/date.ts
var TIMEZONE_WIB = "Asia/Jakarta";
var dateFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIMEZONE_WIB,
  day: "2-digit",
  month: "short",
  year: "numeric"
});
var dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIMEZONE_WIB,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});
var isoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE_WIB,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
var timeOnlyFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIMEZONE_WIB,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});
var PURE_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
function extractIsoDateWIB(value) {
  if (!value) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (PURE_DATE_REGEX.test(trimmed)) return trimmed;
    const date = new Date(trimmed);
    if (Number.isNaN(date.getTime())) {
      const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
      return match ? match[1] : "";
    }
    return isoDateFormatter.format(date);
  }
  if (Number.isNaN(value.getTime())) return "";
  return isoDateFormatter.format(value);
}
function formatDateWIB(value) {
  if (!value) return "\u2014";
  if (typeof value === "string" && PURE_DATE_REGEX.test(value.trim())) {
    const [y, m, d] = value.trim().split("-").map(Number);
    const utcDate = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
    return dateFormatter.format(utcDate);
  }
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "\u2014";
  return dateFormatter.format(date);
}
function formatDateTimeWIB(value) {
  if (!value) return "\u2014";
  if (typeof value === "string" && PURE_DATE_REGEX.test(value.trim())) {
    return formatDateWIB(value);
  }
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "\u2014";
  return `${dateTimeFormatter.format(date)} WIB`;
}
function getTodayIsoWIB() {
  return isoDateFormatter.format(/* @__PURE__ */ new Date());
}

// src/lib/geo.ts
function formatWorkDuration(startIso, nowMs = Date.now()) {
  if (!startIso) return "Belum check-in";
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return "\u2014";
  const diffSec = Math.max(0, Math.floor((nowMs - startMs) / 1e3));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor(diffSec % 3600 / 60);
  const secs = diffSec % 60;
  if (hours > 0) {
    return `${hours}j ${String(mins).padStart(2, "0")}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, "0")}d`;
  }
  return `${secs}d`;
}

// src/lib/supabase.ts
import { createClient } from "@supabase/supabase-js";
var supabaseUrl = define_import_meta_env_default.VITE_SUPABASE_URL?.trim() || "";
var supabaseAnonKey = define_import_meta_env_default.VITE_SUPABASE_ANON_KEY?.trim() || "";
var isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// src/lib/schema.ts
var quotaColOverride = define_import_meta_env_default.VITE_SUPABASE_QUOTA_COLUMN?.trim();
var SCHEMA_MAPPING = {
  profilesTable: "profiles",
  profileIdColumn: "id",
  profileRoleColumn: "role",
  profileNameColumn: "full_name",
  profileUsernameColumn: "username",
  profileEmailColumn: "email",
  profileAreaColumn: "area",
  profilePhoneColumn: "phone",
  profileActiveColumn: "active",
  profileContractorIdColumn: "contractor_id",
  profileQuotaColumn: quotaColOverride || "daily_quota",
  profileAvatarPathColumn: "avatar_path",
  contractorsTable: "contractors",
  basecampsTable: "basecamps",
  leaderScopesTable: "leader_scopes",
  auditLogsTable: "audit_logs",
  settingsTable: "settings",
  userPreferencesTable: "user_preferences",
  attendanceTable: "attendance",
  leavesTable: "leaves",
  evidenceTable: "evidence",
  droplistsTable: "droplists",
  installerLocationsTable: "installer_locations",
  workOrdersTable: "work_orders",
  reportsTable: "reports",
  verificationsTable: "verifications",
  woDispatchOutcomesTable: "wo_dispatch_outcomes",
  latestDispatchOutcomeView: "v_wo_latest_dispatch_outcome",
  pendingVerificationWosView: "v_pending_verification_wos",
  messageReadsTable: "message_reads",
  notificationsTable: "notifications",
  storageBuckets: {
    evidence: "evidence",
    attendance: "attendance",
    chatAttachments: "chat-attachments",
    avatars: "avatars"
  },
  detailTables: {
    photos: "wo_photos",
    reports: "wo_reports",
    messages: "messages",
    events: "wo_events"
  },
  woColumns: {
    id: "id",
    ticketCode: "wo_number",
    customerId: "customer_id",
    customerName: "customer_name",
    phone1: "phone1",
    phone2: "phone2",
    phone3: "phone3",
    address: "street",
    streetAlt: "street_alt",
    clusterName: "cluster_name",
    area: "area",
    fdtCode: "fdt_code",
    fatCode: "fat_code",
    slotTime: "slot_time",
    source: "source",
    serviceType: "category",
    contractorId: "contractor_id",
    installerId: "installer_id",
    status: "status",
    scheduledAt: "appointment_date",
    updatedAt: "updated_at"
  },
  rpcs: {
    dashboardMetrics: null,
    ping: "ping",
    importWos: "import_wos",
    rescheduleWo: "reschedule_wo",
    assignWo: "assign_wo",
    submitReport: "submit_report",
    verifyReport: "verify_report",
    endSessions: "end_sessions",
    latestReportKpiCounts: "get_latest_report_kpi_counts",
    wosByLatestReport: "get_wos_by_latest_report",
    dispatchOutcomeKpiCounts: "get_dispatch_outcome_kpi_counts",
    wosByDispatchOutcome: "get_wos_by_dispatch_outcome",
    unreadCount: "get_unread_count",
    verificationSummary: "get_verification_summary",
    setOwnAvatarPath: "set_own_avatar_path"
  }
};
var isProfileSchemaReady = Boolean(SCHEMA_MAPPING.profilesTable);
var isWorkOrderSchemaReady = Boolean(SCHEMA_MAPPING.workOrdersTable);

// src/lib/importWo.ts
import * as XLSX from "xlsx";
function normalizePhone62(raw) {
  const trimmed = raw.trim().replace(/^'+/, "");
  if (!trimmed) return "";
  let source = trimmed;
  if (/^\d+(\.\d+)?e\+\d+$/i.test(source)) {
    const asNum = Number(source);
    if (Number.isFinite(asNum)) {
      source = Math.round(asNum).toFixed(0);
    }
  }
  const digits = source.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0062")) return `62${digits.slice(4)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return `62${digits}`;
}

// src/lib/woStatus.ts
var WO_STATUS_VALUES = [
  "unassigned",
  "assigned",
  "on_progress",
  "waiting_verification",
  "revision",
  "done",
  "pending",
  "cancelled",
  "reschedule"
];
var WO_STATUS_SET = new Set(WO_STATUS_VALUES);
var DISPATCH_OUTCOME_VALUES = [
  "done",
  "pending",
  "cancelled",
  "reschedule"
];
var DISPATCH_OUTCOME_SET = new Set(DISPATCH_OUTCOME_VALUES);
var WO_STATUS_LABELS = {
  unassigned: "Unassigned",
  assigned: "Assigned",
  on_progress: "Proses",
  waiting_verification: "Verifikasi",
  revision: "Revisi",
  done: "Done",
  pending: "Pending",
  cancelled: "Cancelled",
  reschedule: "Reschedule"
};
var RESCHEDULE_BLOCKED_STATUSES = [
  "done",
  "cancelled",
  "waiting_verification"
];
var RESCHEDULE_BLOCKED_SET = new Set(RESCHEDULE_BLOCKED_STATUSES);

// src/lib/reportResultKpi.ts
var REPORT_RESULT_VALUES = [
  "done",
  "pending",
  "cancel",
  "reschedule"
];
var REPORT_RESULT_SET = new Set(REPORT_RESULT_VALUES);

// src/lib/leaderOps.ts
var DEFAULT_QUOTA_FALLBACK = 6;
function isWoCancelled(status) {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "cancelled" || normalized === "canceled" || normalized === "batal";
}
function isWoCompleted(status) {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "done" || normalized === "approved" || normalized === "selesai" || normalized === "verified";
}
function isWoWaitingVerification(status) {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "waiting_verification" || normalized === "menunggu verifikasi";
}
function isWoInProgress(status) {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "proses" || normalized === "progress" || normalized === "on progress" || normalized === "on_progress" || normalized === "assigned" || normalized === "ditugaskan" || normalized === "jalan";
}
function getEffectiveQuota(installer, defaultQuota) {
  if (installer && typeof installer.dailyQuota === "number" && Number.isFinite(installer.dailyQuota) && installer.dailyQuota >= 0) {
    return installer.dailyQuota;
  }
  return Number.isFinite(defaultQuota) && defaultQuota >= 0 ? defaultQuota : DEFAULT_QUOTA_FALLBACK;
}
function isOrderMatchingInstaller(order, installer) {
  const orderInstallerId = order.installerId?.trim() ?? "";
  if (orderInstallerId) {
    return Boolean(installer.id && orderInstallerId.toLowerCase() === installer.id.toLowerCase());
  }
  const orderInstaller = order.installer.trim().toLowerCase();
  if (!orderInstaller) return false;
  if (orderInstaller === installer.id.toLowerCase()) return true;
  if (installer.email && orderInstaller === installer.email.trim().toLowerCase()) return true;
  if (installer.fullName && orderInstaller === installer.fullName.trim().toLowerCase()) return true;
  return false;
}
function findApprovedLeaveForDate(staffId, dateIso, leaves) {
  if (!staffId || !dateIso) return null;
  return leaves.find(
    (leave) => leave.staffId === staffId && leave.status.trim().toLowerCase() === "approved" && leave.dateFrom <= dateIso && dateIso <= leave.dateTo
  ) ?? null;
}

// src/lib/installerOps.ts
function isRevisionWorkOrder(order) {
  const statusLow = (order.status ?? "").trim().toLowerCase();
  const raw = order.raw ?? {};
  const revFlag = raw.is_revision === true || raw.revision === true || typeof raw.revision_count === "number" && raw.revision_count > 0;
  if (revFlag) return true;
  return statusLow.includes("revis") || statusLow === "rejected" || statusLow === "need_revision" || statusLow === "returned";
}

// src/lib/opsPrompt6.ts
var LOCATION_ONLINE_WINDOW_MS = 5 * 60 * 1e3;
function isLocationFresh(location, nowMs = Date.now()) {
  if (!location?.recordedAt) return false;
  const ts = new Date(location.recordedAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= LOCATION_ONLINE_WINDOW_MS && ts <= nowMs + 6e4;
}

// src/lib/installerMonitoring.ts
var wibHourMinFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});
function getMinutesOfDayWIB(isoTimestamp) {
  if (!isoTimestamp) return null;
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;
  const formatted = wibHourMinFormatter.format(date);
  const match = formatted.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]) % 24;
  const minute = Number(match[2]);
  return hour * 60 + minute;
}
function formatMinutesAsClockWIB(minutes) {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0) return "\u2014";
  const rounded = Math.round(minutes) % (24 * 60);
  const hh = String(Math.floor(rounded / 60)).padStart(2, "0");
  const mm = String(rounded % 60).padStart(2, "0");
  return `${hh}:${mm} WIB`;
}
function formatMinutesAsDuration(minutes) {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) return "\u2014";
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}j ${m}m`;
  if (h > 0) return `${h}j`;
  return `${m}m`;
}
function computeAvgClockInMinutesWIB(records) {
  let sum = 0;
  let count = 0;
  for (const rec of records) {
    const mins = getMinutesOfDayWIB(rec.inAt);
    if (mins !== null) {
      sum += mins;
      count += 1;
    }
  }
  if (count === 0) return null;
  return Math.round(sum / count);
}
function computeTotalWorkMinutes(records, todayIso, nowMs = Date.now()) {
  let totalMinutes = 0;
  for (const rec of records) {
    if (!rec.inAt) continue;
    const startMs = new Date(rec.inAt).getTime();
    if (!Number.isFinite(startMs)) continue;
    let endMs = null;
    if (rec.outAt) {
      const parsedOut = new Date(rec.outAt).getTime();
      if (Number.isFinite(parsedOut) && parsedOut >= startMs) {
        endMs = parsedOut;
      }
    } else if (rec.workDate === todayIso && nowMs >= startMs) {
      endMs = nowMs;
    }
    if (endMs !== null && endMs >= startMs) {
      totalMinutes += Math.floor((endMs - startMs) / 6e4);
    }
  }
  return totalMinutes;
}
function countLeaveDaysInRange(staffId, leaves, rangeFrom, rangeTo) {
  if (!staffId || !rangeFrom || !rangeTo || rangeFrom > rangeTo) return 0;
  const covered = /* @__PURE__ */ new Set();
  for (const leave of leaves) {
    if (leave.staffId !== staffId) continue;
    if (leave.status.trim().toLowerCase() !== "approved") continue;
    const start = leave.dateFrom > rangeFrom ? leave.dateFrom : rangeFrom;
    const end = leave.dateTo < rangeTo ? leave.dateTo : rangeTo;
    if (start > end) continue;
    const [sy, sm, sd] = start.split("-").map(Number);
    const [ey, em, ed] = end.split("-").map(Number);
    const startUtc = Date.UTC(sy, sm - 1, sd);
    const endUtc = Date.UTC(ey, em - 1, ed);
    const maxDays = 366;
    let steps = 0;
    for (let ts = startUtc; ts <= endUtc && steps < maxDays; ts += 864e5) {
      covered.add(new Date(ts).toISOString().slice(0, 10));
      steps += 1;
    }
  }
  return covered.size;
}
function buildInstallerMonitoringRows(params) {
  const todayIso = params.todayIso ?? getTodayIsoWIB();
  const nowMs = params.nowMs ?? Date.now();
  const targetDate = params.dateTo || todayIso;
  const attendanceByStaff = /* @__PURE__ */ new Map();
  const targetAttendanceMap = /* @__PURE__ */ new Map();
  for (const att of params.attendanceRecords) {
    const list = attendanceByStaff.get(att.staffId);
    if (list) list.push(att);
    else attendanceByStaff.set(att.staffId, [att]);
    if (att.workDate === targetDate) {
      targetAttendanceMap.set(att.staffId, att);
    }
  }
  return params.installers.map((installer) => {
    const matched = params.workOrders.filter((wo) => isOrderMatchingInstaller(wo, installer));
    let menunggu = 0;
    let proses = 0;
    let revisi = 0;
    let waitingVerification = 0;
    let selesai = 0;
    let overdue = 0;
    let batal = 0;
    let loadToday = 0;
    for (const wo of matched) {
      const woDate = extractIsoDateWIB(wo.scheduledAt);
      const cancelled = isWoCancelled(wo.status);
      const completed = isWoCompleted(wo.status);
      const waiting = isWoWaitingVerification(wo.status);
      const revision = !cancelled && !completed && isRevisionWorkOrder(wo);
      if (!cancelled && woDate === targetDate) {
        loadToday += 1;
      }
      if (revision) {
        revisi += 1;
      }
      if (cancelled) {
        batal += 1;
      } else if (completed) {
        selesai += 1;
      } else if (waiting) {
        waitingVerification += 1;
      } else if (isWoInProgress(wo.status)) {
        proses += 1;
      } else {
        menunggu += 1;
      }
      if (!cancelled && !completed && woDate && woDate < todayIso) {
        overdue += 1;
      }
    }
    const effectiveQuota = getEffectiveQuota(installer, params.defaultQuota);
    const remainingQuota = effectiveQuota - loadToday;
    const denom = Math.max(0, matched.length - batal);
    const completionPct = denom > 0 ? Math.round(selesai / denom * 100) : 0;
    const instAttendance = (attendanceByStaff.get(installer.id) ?? []).sort(
      (a, b) => b.workDate.localeCompare(a.workDate)
    );
    const presentDays = new Set(
      instAttendance.filter((a) => Boolean(a.inAt)).map((a) => a.workDate)
    ).size;
    const completedDays = new Set(
      instAttendance.filter((a) => Boolean(a.inAt && a.outAt)).map((a) => a.workDate)
    ).size;
    const lastLocation = params.locationsByStaffId.get(installer.id) ?? null;
    const presenceOnline = params.onlineUserIds.has(installer.id);
    const locationOnline = isLocationFresh(lastLocation, nowMs);
    return {
      installer,
      effectiveQuota,
      loadToday,
      remainingQuota,
      totalWo: matched.length,
      menunggu,
      proses,
      revisi,
      waitingVerification,
      selesai,
      overdue,
      batal,
      completionPct,
      attendance: targetAttendanceMap.get(installer.id) ?? null,
      activeLeave: findApprovedLeaveForDate(installer.id, targetDate, params.leaves),
      workOrders: [...matched].sort((a, b) => {
        const dateCmp = (a.scheduledAt || "").localeCompare(b.scheduledAt || "");
        if (dateCmp !== 0) return dateCmp;
        return (a.slotTime || "").localeCompare(b.slotTime || "");
      }),
      lastLocation,
      presenceOnline,
      locationOnline,
      isOnline: presenceOnline || locationOnline,
      presentDays,
      completedDays,
      leaveDays: countLeaveDaysInRange(
        installer.id,
        params.leaves,
        params.dateFrom || targetDate,
        params.dateTo || targetDate
      ),
      totalWorkMinutes: computeTotalWorkMinutes(instAttendance, todayIso, nowMs),
      avgClockInMinutes: computeAvgClockInMinutesWIB(instAttendance),
      attendanceInRange: instAttendance
    };
  });
}
function buildInstallerMonitoringSummary(rows) {
  let activeInstallers = 0;
  let onlineCount = 0;
  let presentCount = 0;
  let clockedOutCount = 0;
  let leaveCount = 0;
  let absentCount = 0;
  let totalWo = 0;
  let menunggu = 0;
  let proses = 0;
  let revisi = 0;
  let waitingVerification = 0;
  let selesai = 0;
  let overdue = 0;
  let batal = 0;
  for (const row of rows) {
    if (row.installer.active) activeInstallers += 1;
    if (row.isOnline) onlineCount += 1;
    if (row.attendance?.outAt) {
      presentCount += 1;
      clockedOutCount += 1;
    } else if (row.attendance?.inAt) {
      presentCount += 1;
    } else if (row.activeLeave) {
      leaveCount += 1;
    } else if (row.installer.active) {
      absentCount += 1;
    }
    totalWo += row.totalWo;
    menunggu += row.menunggu;
    proses += row.proses;
    revisi += row.revisi;
    waitingVerification += row.waitingVerification;
    selesai += row.selesai;
    overdue += row.overdue;
    batal += row.batal;
  }
  const denom = Math.max(0, totalWo - batal);
  const avgCompletionPct = denom > 0 ? Math.round(selesai / denom * 100) : 0;
  return {
    totalInstallers: rows.length,
    activeInstallers,
    onlineCount,
    presentCount,
    clockedOutCount,
    leaveCount,
    absentCount,
    totalWo,
    menunggu,
    proses,
    revisi,
    waitingVerification,
    selesai,
    overdue,
    batal,
    avgCompletionPct
  };
}
function filterAndSortMonitoringRows(rows, filter) {
  const q = filter.search.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (filter.contractor && row.installer.contractorName !== filter.contractor) return false;
    if (filter.area) {
      const hasAreaMatch = row.installer.area === filter.area || row.workOrders.some((wo) => wo.area === filter.area);
      if (!hasAreaMatch) return false;
    }
    if (filter.status === "online" && !row.isOnline) return false;
    if (filter.status === "present" && !row.attendance?.inAt) return false;
    if (filter.status === "out" && !row.attendance?.outAt) return false;
    if (filter.status === "leave" && !row.activeLeave) return false;
    if (filter.status === "absent" && (row.attendance?.inAt || row.activeLeave || !row.installer.active)) {
      return false;
    }
    if (filter.status === "revision" && row.revisi === 0) return false;
    if (filter.status === "overdue" && row.overdue === 0) return false;
    if (filter.status === "quota_full" && row.remainingQuota > 0) return false;
    if (filter.status === "inactive" && row.installer.active) return false;
    if (q) {
      const hay = [
        row.installer.fullName ?? "",
        row.installer.email ?? "",
        row.installer.username ?? "",
        row.installer.phone ?? "",
        row.installer.contractorName ?? "",
        row.installer.area ?? ""
      ].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const dir = filter.sortDir === "asc" ? 1 : -1;
  return filtered.sort((a, b) => {
    let cmp = 0;
    switch (filter.sortBy) {
      case "name": {
        const na2 = (a.installer.fullName || a.installer.email || a.installer.id).toLowerCase();
        const nb2 = (b.installer.fullName || b.installer.email || b.installer.id).toLowerCase();
        cmp = na2.localeCompare(nb2, "id");
        break;
      }
      case "load":
        cmp = a.loadToday - b.loadToday;
        break;
      case "selesai":
        cmp = a.selesai - b.selesai;
        break;
      case "completion":
        cmp = a.completionPct - b.completionPct;
        break;
      case "overdue":
        cmp = a.overdue - b.overdue;
        break;
      case "revisi":
        cmp = a.revisi - b.revisi;
        break;
      case "present_days":
        cmp = a.presentDays - b.presentDays;
        break;
      case "work_minutes":
        cmp = a.totalWorkMinutes - b.totalWorkMinutes;
        break;
      case "total":
      default:
        cmp = a.totalWo - b.totalWo;
        break;
    }
    if (cmp !== 0) return cmp * dir;
    const na = (a.installer.fullName || a.installer.email || a.installer.id).toLowerCase();
    const nb = (b.installer.fullName || b.installer.email || b.installer.id).toLowerCase();
    return na.localeCompare(nb, "id");
  });
}
function getAttendanceStatusLabel(row) {
  if (row.attendance?.outAt) return "Selesai (Pulang)";
  if (row.attendance?.inAt) return "Hadir";
  if (row.activeLeave) return `Cuti (${row.activeLeave.kind})`;
  return "Belum Absen";
}
function buildMonitoringExcelPayload(rows, todayIso = getTodayIsoWIB()) {
  const nowMs = Date.now();
  const summarySheet = rows.map((r) => ({
    Installer: r.installer.fullName || r.installer.email || r.installer.id,
    Email: r.installer.email || "-",
    Telepon: r.installer.phone || "-",
    Kontraktor: r.installer.contractorName || "-",
    Area: r.installer.area || "-",
    "Status Akun": r.installer.active ? "Aktif" : "Nonaktif",
    Online: r.isOnline ? "Online" : "Offline",
    "Status Absensi": getAttendanceStatusLabel(r),
    "Masuk (WIB)": r.attendance?.inAt ? formatDateTimeWIB(r.attendance.inAt) : "-",
    "Pulang (WIB)": r.attendance?.outAt ? formatDateTimeWIB(r.attendance.outAt) : "-",
    "Hari Hadir": r.presentDays,
    "Hari Cuti": r.leaveDays,
    "Rata-rata Masuk (WIB)": formatMinutesAsClockWIB(r.avgClockInMinutes),
    "Total Jam Kerja": formatMinutesAsDuration(r.totalWorkMinutes),
    "Kuota Harian": r.effectiveQuota,
    "Beban Tanggal Akhir": r.loadToday,
    "Sisa Kuota": Math.max(0, r.remainingQuota),
    "Total WO": r.totalWo,
    Menunggu: r.menunggu,
    Proses: r.proses,
    Revisi: r.revisi,
    Verifikasi: r.waitingVerification,
    "Selesai / Done": r.selesai,
    Overdue: r.overdue,
    Batal: r.batal,
    "Rasio Selesai (%)": r.completionPct
  }));
  const attendanceSheet = rows.flatMap(
    (r) => r.attendanceInRange.map((att) => {
      const endMs = att.outAt ? new Date(att.outAt).getTime() : att.workDate === todayIso ? nowMs : null;
      const dur = att.inAt && endMs !== null ? formatWorkDuration(att.inAt, endMs) : "\u2014";
      return {
        Tanggal: formatDateWIB(att.workDate),
        Installer: r.installer.fullName || r.installer.email || r.installer.id,
        Kontraktor: r.installer.contractorName || "-",
        "Masuk (WIB)": att.inAt ? formatDateTimeWIB(att.inAt) : "-",
        "Pulang (WIB)": att.outAt ? formatDateTimeWIB(att.outAt) : "-",
        Durasi: dur,
        "Koordinat Masuk": att.lat !== null && att.lng !== null ? `${att.lat.toFixed(6)}, ${att.lng.toFixed(6)}` : "-"
      };
    })
  );
  const workOrdersSheet = rows.flatMap(
    (r) => r.workOrders.map((wo) => ({
      Installer: r.installer.fullName || r.installer.email || r.installer.id,
      Kontraktor: wo.contractor || r.installer.contractorName || "-",
      "Nomor WO": wo.ticketCode,
      "Customer ID": wo.customerId || "-",
      Pelanggan: wo.customerName || "-",
      Area: wo.area || "-",
      Jadwal: formatDateWIB(wo.scheduledAt),
      Slot: wo.slotTime || "-",
      Status: wo.status,
      Revisi: isRevisionWorkOrder(wo) ? "Ya" : "Tidak",
      Kategori: wo.serviceType || "-"
    }))
  );
  return { summarySheet, attendanceSheet, workOrdersSheet };
}

// src/components/kpi/KpiLiftBox.tsx
import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

// src/lib/kpiMotion.ts
function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// src/components/kpi/KpiLiftBox.tsx
import { jsx } from "react/jsx-runtime";
var MIN_LIFT_HOLD_MS = 180;
var CANCEL_MOVE_THRESHOLD_PX = 10;
var NESTED_INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"]';
function isNestedInteractiveTarget(container, target) {
  if (!container || !(target instanceof Element)) return false;
  const closest = target.closest(NESTED_INTERACTIVE_SELECTOR);
  return closest !== null && closest !== container && container.contains(closest);
}
function useKpiLift({
  disabled = false,
  minHoldMs = MIN_LIFT_HOLD_MS,
  ignoreNestedInteractive = false
} = {}) {
  const [liftState, setLiftState] = useState("idle");
  const [hovered, setHovered] = useState(false);
  const nodeRef = useRef(null);
  const activePointerIdRef = useRef(null);
  const startPointRef = useRef(null);
  const pointerDownAtRef = useRef(0);
  const releaseTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const clearReleaseTimer = useCallback(() => {
    if (releaseTimerRef.current !== null) {
      window.clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
  }, []);
  const resetImmediately = useCallback(() => {
    activePointerIdRef.current = null;
    startPointRef.current = null;
    pointerDownAtRef.current = 0;
    clearReleaseTimer();
    setLiftState("idle");
    setHovered(false);
  }, [clearReleaseTimer]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearReleaseTimer();
    };
  }, [clearReleaseTimer]);
  useEffect(() => {
    if (disabled) {
      resetImmediately();
    }
  }, [disabled, resetImmediately]);
  useEffect(() => {
    if (liftState !== "lifted" && !hovered) return;
    const handleScroll = () => {
      resetImmediately();
    };
    const handleWindowBlur = () => {
      resetImmediately();
    };
    const handleWindowPointerCancel = () => {
      resetImmediately();
    };
    const handleWindowPointerUp = (e) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      if (nodeRef.current && !nodeRef.current.contains(e.target)) {
        resetImmediately();
      }
    };
    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("pointercancel", handleWindowPointerCancel, { passive: true });
    window.addEventListener("pointerup", handleWindowPointerUp, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("pointercancel", handleWindowPointerCancel);
      window.removeEventListener("pointerup", handleWindowPointerUp);
    };
  }, [liftState, hovered, resetImmediately]);
  const setRef = useCallback((node) => {
    nodeRef.current = node;
  }, []);
  const onPointerEnter = useCallback(
    (e) => {
      if (disabled || prefersReducedMotion()) return;
      if (e.pointerType === "mouse") {
        if (ignoreNestedInteractive && isNestedInteractiveTarget(nodeRef.current, e.target)) {
          return;
        }
        setHovered(true);
      }
    },
    [disabled, ignoreNestedInteractive]
  );
  const onPointerDown = useCallback(
    (e) => {
      if (disabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (ignoreNestedInteractive && isNestedInteractiveTarget(nodeRef.current, e.target)) {
        return;
      }
      if (e.pointerType !== "mouse") {
        setHovered(false);
      }
      if (prefersReducedMotion()) {
        resetImmediately();
        return;
      }
      clearReleaseTimer();
      activePointerIdRef.current = e.pointerId;
      startPointRef.current = { x: e.clientX, y: e.clientY };
      pointerDownAtRef.current = performance.now();
      setLiftState("lifted");
    },
    [clearReleaseTimer, disabled, ignoreNestedInteractive, resetImmediately]
  );
  const onPointerMove = useCallback(
    (e) => {
      if (ignoreNestedInteractive && isNestedInteractiveTarget(nodeRef.current, e.target)) {
        setHovered(false);
      } else if (e.pointerType === "mouse" && !disabled && !prefersReducedMotion()) {
        setHovered(true);
      }
      if (activePointerIdRef.current !== e.pointerId || !startPointRef.current) return;
      const dx = e.clientX - startPointRef.current.x;
      const dy = e.clientY - startPointRef.current.y;
      if (Math.hypot(dx, dy) > CANCEL_MOVE_THRESHOLD_PX) {
        resetImmediately();
      }
    },
    [disabled, ignoreNestedInteractive, resetImmediately]
  );
  const onPointerUp = useCallback(
    (e) => {
      if (activePointerIdRef.current !== e.pointerId) {
        if (releaseTimerRef.current === null) {
          setLiftState("idle");
        }
        if (e.pointerType !== "mouse") {
          setHovered(false);
        }
        return;
      }
      const elapsed = performance.now() - pointerDownAtRef.current;
      activePointerIdRef.current = null;
      startPointRef.current = null;
      pointerDownAtRef.current = 0;
      if (e.pointerType !== "mouse") {
        setHovered(false);
      }
      if (prefersReducedMotion()) {
        clearReleaseTimer();
        setLiftState("idle");
        return;
      }
      const remaining = minHoldMs - elapsed;
      if (remaining > 0) {
        clearReleaseTimer();
        releaseTimerRef.current = window.setTimeout(() => {
          releaseTimerRef.current = null;
          if (!mountedRef.current) return;
          setLiftState("idle");
        }, remaining);
      } else {
        clearReleaseTimer();
        setLiftState("idle");
      }
    },
    [clearReleaseTimer, minHoldMs]
  );
  const onPointerCancel = useCallback(() => {
    resetImmediately();
  }, [resetImmediately]);
  const onPointerLeave = useCallback(() => {
    resetImmediately();
  }, [resetImmediately]);
  return {
    ref: setRef,
    liftState,
    hovered,
    dataAttrs: {
      "data-kpi-state": liftState,
      ...hovered ? { "data-kpi-hovered": "true" } : {}
    },
    handlers: {
      onPointerEnter,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave
    }
  };
}
var KpiLiftBox = forwardRef(function KpiLiftBox2({
  tone = "surface",
  stripCell = false,
  disabled = false,
  ignoreNestedInteractive = false,
  className = "",
  children,
  ...rest
}, forwardedRef) {
  const isButton = typeof rest.onClick === "function";
  const lift = useKpiLift({
    disabled,
    ignoreNestedInteractive: ignoreNestedInteractive || !isButton
  });
  const mergedRef = useCallback(
    (node) => {
      lift.ref(node);
      if (typeof forwardedRef === "function") {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef, lift]
  );
  const toneClass = tone === "tinted" ? "kpi-lift-tinted" : "kpi-lift-surface";
  const cellClass = stripCell ? "kpi-lift-cell" : "";
  const combinedClassName = `kpi-lift ${toneClass} ${cellClass} ${className}`.trim();
  if (isButton) {
    const {
      type = "button",
      onPointerEnter: onPointerEnter2,
      onPointerDown: onPointerDown2,
      onPointerMove: onPointerMove2,
      onPointerUp: onPointerUp2,
      onPointerCancel: onPointerCancel2,
      onPointerLeave: onPointerLeave2,
      ...buttonRest
    } = rest;
    return /* @__PURE__ */ jsx(
      "button",
      {
        ref: mergedRef,
        type,
        disabled,
        "data-kpi-tone": tone,
        ...lift.dataAttrs,
        onPointerEnter: (e) => {
          onPointerEnter2?.(e);
          lift.handlers.onPointerEnter(e);
        },
        onPointerDown: (e) => {
          onPointerDown2?.(e);
          lift.handlers.onPointerDown(e);
        },
        onPointerMove: (e) => {
          onPointerMove2?.(e);
          lift.handlers.onPointerMove(e);
        },
        onPointerUp: (e) => {
          onPointerUp2?.(e);
          lift.handlers.onPointerUp(e);
        },
        onPointerCancel: (e) => {
          onPointerCancel2?.(e);
          lift.handlers.onPointerCancel(e);
        },
        onPointerLeave: (e) => {
          onPointerLeave2?.(e);
          lift.handlers.onPointerLeave(e);
        },
        className: combinedClassName,
        ...buttonRest,
        children
      }
    );
  }
  const {
    onPointerEnter,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    ...divRest
  } = rest;
  return /* @__PURE__ */ jsx(
    "div",
    {
      ref: mergedRef,
      "data-kpi-tone": tone,
      ...lift.dataAttrs,
      onPointerEnter: (e) => {
        onPointerEnter?.(e);
        lift.handlers.onPointerEnter(e);
      },
      onPointerDown: (e) => {
        onPointerDown?.(e);
        lift.handlers.onPointerDown(e);
      },
      onPointerMove: (e) => {
        onPointerMove?.(e);
        lift.handlers.onPointerMove(e);
      },
      onPointerUp: (e) => {
        onPointerUp?.(e);
        lift.handlers.onPointerUp(e);
      },
      onPointerCancel: (e) => {
        onPointerCancel?.(e);
        lift.handlers.onPointerCancel(e);
      },
      onPointerLeave: (e) => {
        onPointerLeave?.(e);
        lift.handlers.onPointerLeave(e);
      },
      className: combinedClassName,
      ...divRest,
      children
    }
  );
});

// src/components/monitoring/MonitoringSummaryStrip.tsx
import { jsx as jsx2, jsxs } from "react/jsx-runtime";
function MonitoringSummaryStrip({
  summary,
  activeStatus,
  onSelectStatus
}) {
  const cells = [
    {
      id: "total_wo",
      label: "Total WO",
      value: summary.totalWo,
      helper: `${summary.avgCompletionPct}% selesai`,
      tone: "text-ink",
      statusTarget: "all"
    },
    {
      id: "proses",
      label: "Proses / Verifikasi",
      value: summary.proses + summary.waitingVerification,
      helper: `${summary.proses} jalan \xB7 ${summary.waitingVerification} verif`,
      tone: "text-primary",
      statusTarget: "all"
    },
    {
      id: "revisi",
      label: "Revisi",
      value: summary.revisi,
      helper: summary.revisi > 0 ? "Perlu perbaikan" : "Tidak ada revisi",
      tone: summary.revisi > 0 ? "text-status-cancel" : "text-ink-muted",
      statusTarget: "revision"
    },
    {
      id: "selesai",
      label: "Selesai",
      value: summary.selesai,
      helper: `${summary.batal} batal`,
      tone: "text-status-done",
      statusTarget: "all"
    },
    {
      id: "overdue",
      label: "Overdue",
      value: summary.overdue,
      helper: summary.overdue > 0 ? "Melewati jadwal" : "Aman",
      tone: summary.overdue > 0 ? "text-status-cancel" : "text-ink-muted",
      statusTarget: "overdue"
    },
    {
      id: "online",
      label: "Online Sekarang",
      value: summary.onlineCount,
      helper: `${summary.activeInstallers} aktif`,
      tone: "text-status-done",
      statusTarget: "online"
    },
    {
      id: "present",
      label: "Hadir",
      value: summary.presentCount,
      helper: `${summary.clockedOutCount} pulang`,
      tone: "text-primary",
      statusTarget: "present"
    },
    {
      id: "absent",
      label: "Belum Absen",
      value: summary.absentCount,
      helper: `${summary.leaveCount} cuti`,
      tone: summary.absentCount > 0 ? "text-status-pending" : "text-ink-muted",
      statusTarget: "absent"
    }
  ];
  return /* @__PURE__ */ jsx2(
    "section",
    {
      "aria-label": "Ringkasan Monitoring Installer",
      className: "tactile-card kpi-lift-strip rounded-[16px] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-y sm:divide-y-0 divide-x divide-border",
      children: cells.map((cell, idx) => {
        const isActive = cell.statusTarget !== "all" && activeStatus === cell.statusTarget;
        const cornerClass = idx === 0 ? "rounded-tl-[15px] lg:rounded-l-[15px]" : idx === 1 ? "rounded-tr-[15px] sm:rounded-tr-none" : idx === 3 ? "sm:rounded-tr-[15px] lg:rounded-tr-none" : idx === 4 ? "sm:rounded-bl-[15px] lg:rounded-bl-none" : idx === 6 ? "rounded-bl-[15px] sm:rounded-bl-none" : idx === 7 ? "rounded-br-[15px] lg:rounded-r-[15px]" : "";
        return /* @__PURE__ */ jsxs(
          KpiLiftBox,
          {
            tone: "surface",
            stripCell: true,
            onClick: () => onSelectStatus(
              isActive ? "all" : cell.statusTarget,
              cell.tabTarget
            ),
            className: `text-left px-3.5 py-3 transition-colors cursor-pointer min-h-[68px] flex flex-col justify-between ${cornerClass} ${isActive ? "bg-selected" : "bg-surface hover:bg-hover"}`,
            children: [
              /* @__PURE__ */ jsx2("span", { className: "text-[11.5px] text-ink-muted whitespace-nowrap truncate", children: cell.label }),
              /* @__PURE__ */ jsx2(
                "span",
                {
                  className: `font-display text-[20px] font-semibold tabular-nums leading-tight mt-1 ${cell.tone}`,
                  children: cell.value
                }
              ),
              cell.helper && /* @__PURE__ */ jsx2("span", { className: "text-[11px] text-ink-muted tabular-nums truncate mt-0.5", children: cell.helper })
            ]
          },
          cell.id
        );
      })
    }
  );
}

// src/components/monitoring/MonitoringInstallerTable.tsx
import { MessageCircle } from "lucide-react";

// src/lib/tableBreakpoint.ts
var TABLE_BREAKPOINT_PX = 768;
var TABLE_DESKTOP_MEDIA_QUERY = `(min-width: ${TABLE_BREAKPOINT_PX}px)`;
var TABLE_MOBILE_MEDIA_QUERY = `(max-width: ${TABLE_BREAKPOINT_PX - 1}px)`;
var TABLE_DESKTOP_BLOCK = "hidden md:block";
var TABLE_MOBILE_BLOCK = "md:hidden";

// src/lib/whatsapp.ts
function formatWoLine(order, idx) {
  const slot = order.slotTime ? `[${order.slotTime}] ` : "";
  const addr = [order.address, order.clusterName, order.area].filter(Boolean).join(", ");
  const phone = order.phone1 || order.phone2 || order.phone3 || "-";
  const network = [
    order.fdtCode ? `FDT ${order.fdtCode}` : "",
    order.fatCode ? `FAT ${order.fatCode}` : ""
  ].filter(Boolean).join(" / ");
  const lines = [
    `${idx + 1}. ${slot}${order.ticketCode} \u2014 ${order.customerName || "-"}`,
    `   Status: ${order.status}${order.serviceType ? ` (${order.serviceType})` : ""}`
  ];
  if (addr) lines.push(`   Alamat: ${addr}`);
  if (phone && phone !== "-") lines.push(`   Telp: ${phone}`);
  if (network) lines.push(`   Jaringan: ${network}`);
  return lines.join("\n");
}
function extractTemplateText(templates, preferredKey) {
  if (!templates.length) return null;
  if (preferredKey) {
    const match = templates.find((item) => {
      if (typeof item === "string") return false;
      const key = `${item.id ?? ""} ${item.name ?? ""} ${item.label ?? ""}`.toLowerCase();
      return key.includes(preferredKey.toLowerCase());
    });
    if (match && typeof match !== "string") {
      return match.body || match.template || match.text || null;
    }
  }
  return null;
}
function buildTaskListWhatsAppMessage(params) {
  const name = params.installer.fullName || params.installer.email || "Installer";
  const dateLabel = formatDateWIB(params.targetDate);
  const sorted = [...params.workOrders].sort(
    (a, b) => (a.slotTime || "99:99").localeCompare(b.slotTime || "99:99")
  );
  const taskLines = sorted.length > 0 ? sorted.map((wo, idx) => formatWoLine(wo, idx)).join("\n\n") : "Belum ada Work Order aktif pada tanggal ini.";
  const customTemplate = extractTemplateText(params.templates ?? [], "task");
  if (customTemplate) {
    return customTemplate.replace(/\{\{\s*nama\s*\}\}/gi, name).replace(/\{\{\s*tanggal\s*\}\}/gi, dateLabel).replace(/\{\{\s*jumlah\s*\}\}/gi, String(sorted.length)).replace(/\{\{\s*daftar_wo\s*\}\}/gi, taskLines);
  }
  const header = [
    `Halo ${name},`,
    `Berikut daftar tugas Work Order MoraJaws tanggal ${dateLabel} (${sorted.length} WO):`
  ].join("\n");
  const footer = "Mohon update status & unggah foto pengerjaan tepat waktu. Terima kasih.";
  return [header, "", taskLines, "", footer].join("\n");
}
function buildWhatsAppUrl(phone, message) {
  const normalized = phone ? normalizePhone62(phone).replace(/\D/g, "") : "";
  const encoded = encodeURIComponent(message);
  if (normalized.length >= 9) {
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

// src/components/ui/Button.tsx
import {
  forwardRef as forwardRef3,
  useCallback as useCallback3,
  useEffect as useEffect3,
  useRef as useRef3,
  useState as useState3
} from "react";
import { Loader2 as Loader22 } from "lucide-react";

// src/context/ThemePreferenceCore.ts
import { createContext, useContext } from "react";
var ThemePreferenceContext = createContext(null);
function useOptionalThemePreference() {
  return useContext(ThemePreferenceContext);
}

// src/components/installer/liquidGlass.js
function attachLiquidGlass(el, { bezel = 22, strength = 46, radius } = {}) {
  if (!el || typeof window === "undefined" || typeof document === "undefined") {
    return () => {
    };
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const chromium = /Chrome\//.test(ua);
  const id = "lg" + Math.random().toString(36).slice(2, 8);
  const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let still = Boolean(mq?.matches);
  let svg, ro;
  const build = () => {
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h) return;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (!g) return;
    const img = g.createImageData(w, h);
    const hx = w / 2, hy = h / 2;
    const r = typeof radius === "number" && Number.isFinite(radius) ? Math.max(0, Math.min(radius, hx, hy)) : Math.min(h / 2, hx, hy);
    const ix = hx - r, iy = hy - r;
    const safeBezel = Math.max(1, bezel);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const cx = x + 0.5 - hx, cy = y + 0.5 - hy;
      const qx = Math.abs(cx) - ix, qy = Math.abs(cy) - iy;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
      const outsideDist = Math.hypot(ox, oy);
      const insideDist = Math.min(Math.max(qx, qy), 0);
      const edgeDist = Math.max(0, r - outsideDist - insideDist);
      const k = Math.pow(Math.max(0, 1 - edgeDist / safeBezel), 2);
      let nx = 0, ny = 0;
      if (k > 0) {
        if (qx > 0 && qy > 0) {
          if (outsideDist > 0) {
            nx = Math.sign(cx) * ox / outsideDist;
            ny = Math.sign(cy) * oy / outsideDist;
          }
        } else if (qx > qy) {
          nx = Math.sign(cx);
        } else if (cy !== 0) {
          ny = Math.sign(cy);
        }
      }
      const i = (y * w + x) * 4;
      img.data[i] = 128 - nx * k * 127;
      img.data[i + 1] = 128 - ny * k * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const pass = (n, s, m) => `<feDisplacementMap in="SourceGraphic" in2="map" scale="${s}" xChannelSelector="R" yChannelSelector="G"/><feColorMatrix values="${m}" result="${n}"/>`;
    svg?.remove();
    document.body.insertAdjacentHTML("beforeend", `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" width="${w}" height="${h}" result="map"/>${pass("r", strength * 1.18, "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0")}${pass("g", strength, "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0")}${pass("b", strength * 0.82, "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0")}<feBlend in="r" in2="g" mode="screen"/><feBlend in2="b" mode="screen"/></filter></svg>`);
    svg = document.body.lastElementChild;
    el.style.backdropFilter = `url(#${id}) blur(1.5px) saturate(170%)`;
  };
  if (chromium && typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(build);
    ro.observe(el);
  }
  const onMotionChange = (e) => {
    still = Boolean(e.matches);
  };
  mq?.addEventListener?.("change", onMotionChange);
  const light = (e) => {
    if (!still) el.style.setProperty("--x", e.clientX - el.getBoundingClientRect().left + "px");
  };
  el.addEventListener("pointermove", light, { passive: true });
  el.addEventListener("pointerdown", light, { passive: true });
  return () => {
    ro?.disconnect();
    svg?.remove();
    el.style.backdropFilter = "";
    el.style.removeProperty("--x");
    mq?.removeEventListener?.("change", onMotionChange);
    el.removeEventListener("pointermove", light);
    el.removeEventListener("pointerdown", light);
  };
}

// src/components/ui/GlowButton.tsx
import {
  forwardRef as forwardRef2,
  useCallback as useCallback2,
  useEffect as useEffect2,
  useRef as useRef2,
  useState as useState2
} from "react";
import { Loader2 } from "lucide-react";
import { Fragment, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
var GLOW_NEUTRAL_COLOR = "#CBD5E1";
var GLOW_PRIMARY_COLOR = "var(--color-primary)";
var GLOW_SUCCESS_COLOR = "#15803D";
var GLOW_WARNING_COLOR = "#B45309";
var GLOW_DANGER_COLOR = "#BA1A1A";
var GLOW_TOUCH_ON_DARK = "radial-gradient(circle, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.28) 45%, rgba(255, 255, 255, 0) 72%)";
var GLOW_TOUCH_ON_LIGHT = "radial-gradient(circle, rgba(100, 116, 139, 0.26) 0%, rgba(100, 116, 139, 0.12) 45%, rgba(100, 116, 139, 0) 72%)";
function prefersReducedMotion2() {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}
function isPromiseLike(value) {
  return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}
function useGlowPress(disabled = false) {
  const [bursts, setBursts] = useState2([]);
  const seqRef = useRef2(0);
  const cleanupTimersRef = useRef2(/* @__PURE__ */ new Map());
  useEffect2(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);
  const removeBurst = useCallback2((id) => {
    const timerId = cleanupTimersRef.current.get(id);
    if (timerId !== void 0) {
      window.clearTimeout(timerId);
      cleanupTimersRef.current.delete(id);
    }
    setBursts((prev) => prev.filter((item) => item.id !== id));
  }, []);
  const markPartDone = useCallback2((id, part) => {
    setBursts((prev) => {
      const target = prev.find((item) => item.id === id);
      if (!target) return prev;
      const nextItem = { ...target, [part]: true };
      if (nextItem.outerDone && nextItem.touchDone) {
        const timerId = cleanupTimersRef.current.get(id);
        if (timerId !== void 0) {
          window.clearTimeout(timerId);
          cleanupTimersRef.current.delete(id);
        }
        return prev.filter((item) => item.id !== id);
      }
      return prev.map((item) => item.id === id ? nextItem : item);
    });
  }, []);
  const triggerGlow = useCallback2(
    (e) => {
      if (disabled || prefersReducedMotion2()) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const isZeroPoint = e.clientX === 0 && e.clientY === 0;
      const x = isZeroPoint ? rect.width / 2 : e.clientX - rect.left;
      const y = isZeroPoint ? rect.height / 2 : e.clientY - rect.top;
      const id = ++seqRef.current;
      setBursts((prev) => [...prev.slice(-3), { id, x, y, outerDone: false, touchDone: false }]);
      const fallbackTimer = window.setTimeout(() => removeBurst(id), 950);
      cleanupTimersRef.current.set(id, fallbackTimer);
    },
    [disabled, removeBurst]
  );
  return {
    bursts,
    triggerGlow,
    markPartDone,
    hasActiveBursts: bursts.length > 0
  };
}
function GlowBurstLayers({
  bursts,
  outerGlowColor,
  touchGlowGradient,
  markPartDone
}) {
  if (bursts.length === 0) return null;
  const hasPendingTouch = bursts.some((b) => !b.touchDone);
  return /* @__PURE__ */ jsxs2(Fragment, { children: [
    bursts.map(
      (b) => b.outerDone ? null : /* @__PURE__ */ jsx3(
        "span",
        {
          "aria-hidden": "true",
          onAnimationEnd: () => markPartDone(b.id, "outerDone"),
          className: "glow-btn-outer",
          style: { ["--glow-btn-color"]: outerGlowColor }
        },
        `outer-${b.id}`
      )
    ),
    hasPendingTouch && /* @__PURE__ */ jsx3(
      "span",
      {
        "aria-hidden": "true",
        className: "pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]",
        children: bursts.map(
          (b) => b.touchDone ? null : /* @__PURE__ */ jsx3(
            "span",
            {
              onAnimationEnd: () => markPartDone(b.id, "touchDone"),
              className: "glow-btn-touch",
              style: {
                left: b.x,
                top: b.y,
                background: touchGlowGradient
              }
            },
            `touch-${b.id}`
          )
        )
      }
    )
  ] });
}
var GlowButton = forwardRef2(function GlowButton2({
  outerGlowColor = GLOW_NEUTRAL_COLOR,
  touchGlowGradient,
  isLightSurface = false,
  loading = false,
  loadingText,
  trackAsync = false,
  contentClassName = "relative z-[2] inline-flex items-center justify-center gap-1.5",
  overlay,
  className = "",
  children,
  onPointerDown,
  onClick,
  disabled,
  type = "button",
  "aria-busy": ariaBusy,
  ...rest
}, ref) {
  const [asyncPending, setAsyncPending] = useState2(false);
  const inFlightRef = useRef2(false);
  const mountedRef = useRef2(true);
  useEffect2(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const isLoading = Boolean(loading || asyncPending);
  const isDisabled = Boolean(disabled || isLoading);
  const resolvedTouchGlow = touchGlowGradient ?? (isLightSurface ? GLOW_TOUCH_ON_LIGHT : GLOW_TOUCH_ON_DARK);
  const { bursts, triggerGlow, markPartDone, hasActiveBursts } = useGlowPress(isDisabled);
  const handlePointerDown = (e) => {
    onPointerDown?.(e);
    if (isDisabled || inFlightRef.current) return;
    triggerGlow(e);
  };
  const handleClick = (e) => {
    if (isDisabled || inFlightRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const result = onClick?.(e);
    if (isPromiseLike(result)) {
      inFlightRef.current = true;
      if (trackAsync) setAsyncPending(true);
      Promise.resolve(result).finally(() => {
        inFlightRef.current = false;
        if (trackAsync && mountedRef.current) {
          setAsyncPending(false);
        }
      });
    }
  };
  return /* @__PURE__ */ jsxs2(
    "button",
    {
      ref,
      type,
      disabled: isDisabled,
      "aria-busy": isLoading ? true : ariaBusy,
      onPointerDown: handlePointerDown,
      onClick: handleClick,
      className: `glow-btn ${hasActiveBursts ? "z-[2]" : "z-0"} ${className}`,
      ...rest,
      children: [
        /* @__PURE__ */ jsx3(
          GlowBurstLayers,
          {
            bursts,
            outerGlowColor,
            touchGlowGradient: resolvedTouchGlow,
            markPartDone
          }
        ),
        overlay,
        /* @__PURE__ */ jsx3("span", { className: contentClassName, children: isLoading && loadingText !== void 0 ? /* @__PURE__ */ jsxs2(Fragment, { children: [
          /* @__PURE__ */ jsx3(
            Loader2,
            {
              className: "w-4 h-4 animate-spin motion-reduce:animate-none shrink-0",
              strokeWidth: 2,
              "aria-hidden": "true"
            }
          ),
          /* @__PURE__ */ jsx3("span", { children: loadingText })
        ] }) : isLoading && !loading && trackAsync ? /* @__PURE__ */ jsxs2(Fragment, { children: [
          /* @__PURE__ */ jsx3(
            Loader2,
            {
              className: "w-4 h-4 animate-spin motion-reduce:animate-none shrink-0",
              strokeWidth: 2,
              "aria-hidden": "true"
            }
          ),
          children
        ] }) : children })
      ]
    }
  );
});

// src/components/ui/Button.tsx
import { Fragment as Fragment2, jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var VARIANT_CLASSES = {
  primary: "mj-btn-glass mj-btn-glass-primary",
  secondary: "mj-btn-glass mj-btn-glass-secondary disabled:opacity-50",
  soft: "mj-btn-glass mj-btn-glass-soft disabled:opacity-50",
  ghost: "mj-btn-glass mj-btn-glass-ghost bg-transparent border border-transparent text-ink-secondary hover:text-ink disabled:opacity-50",
  success: "mj-btn-glass mj-btn-glass-success disabled:opacity-50",
  danger: "mj-btn-glass mj-btn-glass-danger disabled:opacity-50",
  dangerSoft: "mj-btn-glass mj-btn-glass-danger-soft disabled:opacity-50",
  warning: "mj-btn-glass mj-btn-glass-warning disabled:opacity-50"
};
var VARIANT_GLOW = {
  primary: { outer: GLOW_PRIMARY_COLOR, touch: GLOW_TOUCH_ON_DARK },
  secondary: { outer: GLOW_NEUTRAL_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  soft: { outer: GLOW_NEUTRAL_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  ghost: { outer: GLOW_NEUTRAL_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  success: { outer: GLOW_SUCCESS_COLOR, touch: GLOW_TOUCH_ON_DARK },
  danger: { outer: GLOW_DANGER_COLOR, touch: GLOW_TOUCH_ON_DARK },
  dangerSoft: {
    outer: GLOW_DANGER_COLOR,
    touch: "radial-gradient(circle, rgba(186, 26, 26, 0.34) 0%, rgba(186, 26, 26, 0.14) 45%, rgba(186, 26, 26, 0) 72%)"
  },
  warning: { outer: GLOW_WARNING_COLOR, touch: GLOW_TOUCH_ON_DARK }
};
var SIZE_CLASSES = {
  sm: "min-h-[44px] sm:min-h-[36px] px-4 text-[12px] rounded-full gap-1.5",
  md: "min-h-[44px] px-5 text-[13px] rounded-full gap-2",
  lg: "min-h-[48px] px-6 text-[14px] rounded-full gap-2",
  icon: "min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] p-0 rounded-full gap-0"
};
function isPromiseLike2(value) {
  return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}
var Button = forwardRef3(function Button2({
  variant = "secondary",
  size = "md",
  loading = false,
  loadingText,
  fullWidth = false,
  leftIcon,
  rightIcon,
  glow,
  liquidGlass = false,
  disabled,
  type = "button",
  className = "",
  onClick,
  children,
  ...rest
}, ref) {
  const isDisabled = Boolean(disabled || loading);
  const resolvedLoadingLabel = loadingText ?? "Menyimpan\u2026";
  const defaultGlow = variant === "primary" && (size === "md" || size === "lg" || size === "sm" && fullWidth);
  const useGlow = glow !== void 0 ? glow && size !== "icon" : defaultGlow;
  const inFlightRef = useRef3(false);
  const elRef = useRef3(null);
  const mergedRef = useCallback3(
    (node) => {
      elRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref]
  );
  const themePref = useOptionalThemePreference();
  const [domDark, setDomDark] = useState3(false);
  const enableLiquid = liquidGlass && variant === "primary";
  const isDark = Boolean(themePref?.isDark) || domDark;
  useEffect3(() => {
    const el = elRef.current;
    if (!enableLiquid || typeof document === "undefined" || !el) return;
    const sync = () => {
      const root = document.documentElement;
      const dark = root.classList.contains("dark") || root.getAttribute("data-theme") === "dark" || Boolean(el.closest('.dark, [data-theme="dark"]'));
      setDomDark(dark);
    };
    sync();
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"]
    });
    return () => observer.disconnect();
  }, [enableLiquid]);
  useEffect3(() => {
    const el = elRef.current;
    if (!enableLiquid || !el || isDark || isDisabled) return;
    const computedRadius = typeof window !== "undefined" ? Number.parseFloat(window.getComputedStyle(el).borderTopLeftRadius) : Number.NaN;
    const radius = Number.isFinite(computedRadius) ? computedRadius : void 0;
    return attachLiquidGlass(el, { bezel: 16, strength: 30, radius });
  }, [enableLiquid, isDark, isDisabled]);
  const liquidOverlay = enableLiquid && !isDark && !isDisabled ? /* @__PURE__ */ jsx4("span", { className: "mj-btn-liquid-fx", "aria-hidden": "true", children: /* @__PURE__ */ jsx4("span", { className: "mj-btn-liquid-glow" }) }) : void 0;
  const innerContent = loading ? /* @__PURE__ */ jsxs3(Fragment2, { children: [
    /* @__PURE__ */ jsx4(
      Loader22,
      {
        className: "w-4 h-4 animate-spin motion-reduce:animate-none shrink-0",
        strokeWidth: 2,
        "aria-hidden": "true"
      }
    ),
    size !== "icon" && /* @__PURE__ */ jsx4("span", { children: resolvedLoadingLabel })
  ] }) : /* @__PURE__ */ jsxs3(Fragment2, { children: [
    leftIcon && /* @__PURE__ */ jsx4("span", { className: "inline-flex shrink-0", children: leftIcon }),
    children,
    rightIcon && /* @__PURE__ */ jsx4("span", { className: "inline-flex shrink-0", children: rightIcon })
  ] });
  const sharedClasses = `inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-outline disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`;
  if (useGlow) {
    const glowTheme = VARIANT_GLOW[variant];
    const gapClass = size === "sm" ? "gap-1.5" : "gap-2";
    return /* @__PURE__ */ jsx4(
      GlowButton,
      {
        ref: mergedRef,
        type,
        disabled: isDisabled,
        loading,
        "data-btn-theme": isDark ? "dark" : "light",
        outerGlowColor: glowTheme.outer,
        touchGlowGradient: glowTheme.touch,
        contentClassName: `relative z-[2] inline-flex items-center justify-center ${gapClass}`,
        overlay: liquidOverlay,
        className: sharedClasses,
        onClick,
        ...rest,
        children: innerContent
      }
    );
  }
  const handleStandardClick = (e) => {
    if (isDisabled || inFlightRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const result = onClick?.(e);
    if (isPromiseLike2(result)) {
      inFlightRef.current = true;
      Promise.resolve(result).finally(() => {
        inFlightRef.current = false;
      });
    }
  };
  return /* @__PURE__ */ jsxs3(
    "button",
    {
      ref: mergedRef,
      type,
      disabled: isDisabled,
      "aria-busy": loading || void 0,
      "data-btn-theme": isDark ? "dark" : "light",
      onClick: handleStandardClick,
      className: `btn-press ${sharedClasses}`,
      ...rest,
      children: [
        liquidOverlay,
        /* @__PURE__ */ jsx4(
          "span",
          {
            className: `relative z-[2] inline-flex items-center justify-center ${size === "sm" ? "gap-1.5" : size === "icon" ? "gap-0" : "gap-2"}`,
            children: innerContent
          }
        )
      ]
    }
  );
});

// src/components/ui/LiquidSubmitButton.tsx
import {
  forwardRef as forwardRef4,
  useCallback as useCallback4,
  useEffect as useEffect4,
  useImperativeHandle,
  useRef as useRef4,
  useState as useState4
} from "react";
import { jsx as jsx5, jsxs as jsxs4 } from "react/jsx-runtime";
var HAPTIC = {
  success: 60,
  error: [60, 60, 60]
};
var MIN_LOADING_MS = 600;
var RESULT_HOLD_MS = 1500;
var wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
var vibrate = (pattern) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
  }
};
var VARIANT_CLASS = {
  primary: "",
  clear: "lg-btn--clear",
  success: "lg-btn--success",
  danger: "lg-btn--danger",
  warning: "lg-btn--warning",
  revision: "lg-btn--revision"
};
var LiquidSubmitButton = forwardRef4(
  function LiquidSubmitButton2({
    children,
    onSubmit,
    beforeSubmit,
    onDone,
    onStateChange,
    variant = "primary",
    type = "button",
    submitViaForm = false,
    disabled = false,
    retryLabel = "Coba lagi",
    loadingLabel = "Mengirim",
    successLabel = "Berhasil",
    errorLabel = "Gagal",
    className = "",
    wrapperClassName = "",
    resetRetryKey,
    autoStart = false,
    "data-testid": dataTestId,
    "aria-label": ariaLabelProp,
    id
  }, ref) {
    const [morphState, setMorphState] = useState4("idle");
    const [showRetry, setShowRetry] = useState4(false);
    const stateRef = useRef4("idle");
    const inFlightRef = useRef4(false);
    const mountedRef = useRef4(true);
    const autoStartedRef = useRef4(false);
    const onSubmitRef = useRef4(onSubmit);
    const beforeSubmitRef = useRef4(beforeSubmit);
    const onDoneRef = useRef4(onDone);
    const onStateChangeRef = useRef4(onStateChange);
    const disabledRef = useRef4(disabled);
    onSubmitRef.current = onSubmit;
    beforeSubmitRef.current = beforeSubmit;
    onDoneRef.current = onDone;
    onStateChangeRef.current = onStateChange;
    disabledRef.current = disabled;
    useEffect4(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);
    useEffect4(() => {
      setShowRetry(false);
    }, [resetRetryKey]);
    const applyState = useCallback4((next) => {
      stateRef.current = next;
      if (mountedRef.current) {
        setMorphState(next);
      }
      onStateChangeRef.current?.(next);
    }, []);
    const run = useCallback4(async () => {
      if (inFlightRef.current || stateRef.current !== "idle" || disabledRef.current) {
        return void 0;
      }
      if (beforeSubmitRef.current) {
        let allowed = false;
        try {
          allowed = Boolean(await beforeSubmitRef.current());
        } catch (err) {
          console.error(err);
          allowed = false;
        }
        if (!allowed || !mountedRef.current) return void 0;
      }
      inFlightRef.current = true;
      applyState("loading");
      let ok = false;
      try {
        const [result] = await Promise.all([
          Promise.resolve().then(() => onSubmitRef.current()),
          wait(MIN_LOADING_MS)
        ]);
        ok = Boolean(result);
      } catch (err) {
        console.error(err);
        ok = false;
      }
      applyState(ok ? "success" : "error");
      vibrate(ok ? HAPTIC.success : HAPTIC.error);
      await wait(RESULT_HOLD_MS);
      inFlightRef.current = false;
      if (mountedRef.current) {
        setShowRetry(!ok);
        applyState("idle");
        onDoneRef.current?.(ok);
      } else {
        stateRef.current = "idle";
      }
      return ok;
    }, [applyState]);
    useImperativeHandle(ref, () => ({ trigger: run }), [run]);
    useEffect4(() => {
      if (!autoStart || autoStartedRef.current) return;
      autoStartedRef.current = true;
      void run();
    }, [autoStart, run]);
    const computedAriaLabel = morphState === "loading" ? loadingLabel : morphState === "success" ? successLabel : morphState === "error" ? errorLabel : showRetry ? retryLabel : ariaLabelProp;
    const variantClass = VARIANT_CLASS[variant];
    const buttonClasses = ["lg-btn", variantClass, className].filter(Boolean).join(" ");
    const wrapClasses = ["lg-wrap", wrapperClassName].filter(Boolean).join(" ");
    return /* @__PURE__ */ jsx5("div", { className: wrapClasses, children: /* @__PURE__ */ jsxs4(
      "button",
      {
        id,
        type,
        className: buttonClasses,
        "data-state": morphState,
        "data-testid": dataTestId,
        disabled,
        "aria-disabled": morphState !== "idle" || disabled,
        "aria-label": computedAriaLabel,
        onClick: submitViaForm && type === "submit" ? void 0 : () => {
          void run();
        },
        children: [
          /* @__PURE__ */ jsx5("span", { className: "lg-label", children: showRetry ? retryLabel : children }),
          /* @__PURE__ */ jsx5("span", { className: "lg-spin", "aria-hidden": "true" }),
          /* @__PURE__ */ jsxs4("svg", { className: "lg-icon", viewBox: "0 0 24 24", "aria-hidden": "true", children: [
            /* @__PURE__ */ jsx5("path", { className: "lg-ok", d: "M5 12.5l4.5 4.5L19 7.5" }),
            /* @__PURE__ */ jsx5("path", { className: "lg-no", d: "M7 7l10 10M17 7L7 17" })
          ] })
        ]
      }
    ) });
  }
);

// src/components/ui/Card.tsx
import { jsx as jsx6 } from "react/jsx-runtime";

// src/components/ui/Badge.tsx
import { jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";
var TONE_TO_VARIANT = {
  done: "neon-success",
  success: "neon-success",
  pending: "neon-pending",
  warning: "neon-warning",
  revision: "neon-revision",
  progress: "neon-progress",
  cancel: "neon-danger",
  danger: "neon-danger",
  info: "neon-info",
  neutral: "neon-neutral",
  primary: "neon-reschedule",
  reschedule: "neon-reschedule"
};
var DISPLAY_LABELS = {
  ...WO_STATUS_LABELS,
  "menunggu verifikasi": "Verifikasi",
  need_revision: "Revisi",
  returned: "Revisi",
  revisi: "Revisi",
  approve: "Approve",
  "on progress": "Proses",
  canceled: "Cancelled",
  cancel: "Cancel",
  reschedule: "Reschedule",
  rescheduled: "Rescheduled",
  pending: "Menunggu",
  uploading: "Mengirim",
  error: "Gagal"
};
function Badge({
  variant,
  tone = "neutral",
  size = "default",
  dot = false,
  wrap = false,
  onDark = false,
  glossy = false,
  icon,
  className = "",
  children,
  ...rest
}) {
  const resolvedVariant = variant ?? TONE_TO_VARIANT[tone] ?? "neon-neutral";
  const sizeClass = size === "compact" ? "neon-badge-compact" : "neon-badge-default";
  return /* @__PURE__ */ jsxs5(
    "span",
    {
      className: `neon-badge ${sizeClass} ${resolvedVariant} ${glossy ? "wo-status-glass-pill" : ""} ${wrap ? "neon-badge-wrap" : ""} ${onDark ? "neon-badge-on-dark" : ""} tabular-nums ${className}`,
      ...rest,
      children: [
        dot && /* @__PURE__ */ jsx7("span", { className: "neon-dot", "aria-hidden": "true" }),
        icon && /* @__PURE__ */ jsx7("span", { className: "inline-flex shrink-0", children: icon }),
        /* @__PURE__ */ jsx7("span", { className: wrap ? "min-w-0" : "truncate", children })
      ]
    }
  );
}

// src/components/ui/Modal.tsx
import { useCallback as useCallback5, useEffect as useEffect6, useId, useRef as useRef6, useState as useState6 } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, X } from "lucide-react";

// src/hooks/usePresenceTransition.ts
import { useEffect as useEffect5, useRef as useRef5, useState as useState5 } from "react";

// src/components/ui/Modal.tsx
import { jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";

// src/components/ui/EmptyState.tsx
import { jsx as jsx9, jsxs as jsxs7 } from "react/jsx-runtime";

// src/components/ui/LoadingSkeleton.tsx
import { jsx as jsx10, jsxs as jsxs8 } from "react/jsx-runtime";

// src/components/ui/ResponsiveTable.tsx
import { useState as useState10 } from "react";
import { ChevronDown as ChevronDown2 } from "lucide-react";

// src/lib/useHorizontalOverflow.ts
import { useCallback as useCallback6, useEffect as useEffect7, useRef as useRef7, useState as useState7 } from "react";

// src/components/ui/CollapsiblePanel.tsx
import {
  useEffect as useEffect9,
  useRef as useRef9,
  useState as useState9
} from "react";
import { ChevronDown } from "lucide-react";

// src/hooks/useSingleExpanded.ts
import { useCallback as useCallback7, useEffect as useEffect8, useRef as useRef8, useState as useState8 } from "react";

// src/components/ui/CollapsiblePanel.tsx
import { jsx as jsx11, jsxs as jsxs9 } from "react/jsx-runtime";

// src/components/ui/ResponsiveTable.tsx
import { jsx as jsx12, jsxs as jsxs10 } from "react/jsx-runtime";

// src/components/ui/SuccessMark.tsx
import { CheckCircle2 } from "lucide-react";
import { jsx as jsx13, jsxs as jsxs11 } from "react/jsx-runtime";

// src/components/ui/SlidingTabs.tsx
import {
  useCallback as useCallback8,
  useLayoutEffect,
  useRef as useRef10,
  useState as useState11
} from "react";
import { jsx as jsx14, jsxs as jsxs12 } from "react/jsx-runtime";

// src/components/ui/Tooltip.tsx
import { useId as useId2 } from "react";
import { Fragment as Fragment3, jsx as jsx15, jsxs as jsxs13 } from "react/jsx-runtime";

// src/components/ui/Neumorphic.tsx
import { jsx as jsx16, jsxs as jsxs14 } from "react/jsx-runtime";

// src/components/monitoring/MonitoringInstallerTable.tsx
import { jsx as jsx17, jsxs as jsxs15 } from "react/jsx-runtime";
function renderAttendanceCell(row) {
  const statusLabel = getAttendanceStatusLabel(row);
  let variant = "neon-pending";
  let showDot = false;
  if (row.attendance?.outAt) {
    variant = "neon-neutral";
  } else if (row.attendance?.inAt) {
    variant = "neon-success";
    showDot = true;
  } else if (row.activeLeave) {
    variant = "neon-info";
  }
  return /* @__PURE__ */ jsxs15("div", { className: "min-w-0 space-y-1", children: [
    /* @__PURE__ */ jsx17(Badge, { variant, size: "compact", dot: showDot, children: statusLabel }),
    /* @__PURE__ */ jsx17("div", { className: "text-[11px] text-ink-muted tabular-nums", children: row.attendance?.inAt ? formatDateTimeWIB(row.attendance.inAt) : row.isOnline ? "Aktif sekarang" : "Offline" })
  ] });
}
function renderInstallerIdentity(row) {
  const name = row.installer.fullName || row.installer.email || row.installer.id;
  const metaParts = [];
  if (row.installer.contractorName) metaParts.push(row.installer.contractorName);
  if (row.installer.area) metaParts.push(row.installer.area);
  return /* @__PURE__ */ jsxs15("div", { className: "min-w-0", children: [
    /* @__PURE__ */ jsxs15("div", { className: "flex flex-wrap items-center gap-1.5", children: [
      /* @__PURE__ */ jsx17("span", { className: "font-medium text-ink truncate", children: name }),
      row.isOnline && /* @__PURE__ */ jsx17(Badge, { variant: "neon-success", size: "compact", dot: true, children: "Online" }),
      !row.installer.active && /* @__PURE__ */ jsx17(Badge, { variant: "neon-neutral", size: "compact", children: "Nonaktif" })
    ] }),
    /* @__PURE__ */ jsx17("div", { className: "text-[11.5px] text-ink-muted truncate mt-0.5", children: metaParts.length > 0 ? metaParts.join(" \xB7 ") : "\u2014" })
  ] });
}
function MonitoringInstallerTable({
  tab,
  rows,
  targetDate,
  dateFrom,
  dateTo,
  waTemplates,
  loading,
  onSelectRow,
  onResetFilters
}) {
  const isRange = dateFrom !== dateTo;
  const headerSubtitle = isRange ? `${formatDateWIB(dateFrom)} \u2013 ${formatDateWIB(dateTo)}` : formatDateWIB(targetDate);
  const colSpan = tab === "progress" ? 11 : 10;
  return /* @__PURE__ */ jsxs15("section", { className: "wo-table-shell neu-table-raised neu-mobile-seamless", children: [
    /* @__PURE__ */ jsxs15("div", { className: "px-4 py-2.5 border-b border-border flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-secondary", children: [
      /* @__PURE__ */ jsx17("span", { className: "font-display font-semibold text-ink", children: tab === "progress" ? "Monitoring Progres & Kehadiran" : "Rekap Absensi & Performa Installer" }),
      /* @__PURE__ */ jsxs15("span", { className: "tabular-nums text-ink-muted", children: [
        rows.length,
        " installer \xB7 ",
        headerSubtitle
      ] })
    ] }),
    /* @__PURE__ */ jsx17("div", { className: `${TABLE_DESKTOP_BLOCK} overflow-x-auto`, children: /* @__PURE__ */ jsxs15("table", { className: "w-full text-left border-collapse text-[12.5px]", children: [
      /* @__PURE__ */ jsx17("thead", { className: "wo-table-thead text-[11.5px] text-ink-secondary", children: tab === "progress" ? /* @__PURE__ */ jsxs15("tr", { children: [
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3.5 font-semibold whitespace-nowrap", children: "Installer" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold whitespace-nowrap", children: "Absensi" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Beban / Kuota" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Menunggu" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Proses" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Revisi" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Verifikasi" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Selesai" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Overdue" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold min-w-[130px] whitespace-nowrap", children: "% Selesai" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3.5 font-semibold text-right whitespace-nowrap", children: "WA" })
      ] }) : /* @__PURE__ */ jsxs15("tr", { children: [
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3.5 font-semibold whitespace-nowrap", children: "Installer" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Hari Hadir" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Hari Pulang" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Hari Cuti" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Rata-rata Masuk" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Total Jam Kerja" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Total WO" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Selesai" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3 font-semibold text-right whitespace-nowrap", children: "Revisi / Overdue" }),
        /* @__PURE__ */ jsx17("th", { className: "py-2.5 px-3.5 font-semibold text-right whitespace-nowrap", children: "Rasio Selesai" })
      ] }) }),
      /* @__PURE__ */ jsx17("tbody", { className: "divide-y divide-border", children: loading && rows.length === 0 ? Array.from({ length: 5 }).map((_, idx) => /* @__PURE__ */ jsx17("tr", { className: "h-[52px]", children: /* @__PURE__ */ jsx17("td", { colSpan, className: "px-4 py-3", children: /* @__PURE__ */ jsx17("div", { className: "h-4 w-full rounded-[8px] skeleton-shimmer" }) }) }, `skel-${idx}`)) : rows.length === 0 ? /* @__PURE__ */ jsx17("tr", { children: /* @__PURE__ */ jsxs15("td", { colSpan, className: "py-12 px-4 text-center", children: [
        /* @__PURE__ */ jsx17("p", { className: "text-[13px] font-medium text-ink", children: "Tidak ada data installer untuk filter ini." }),
        /* @__PURE__ */ jsx17("p", { className: "text-[12px] text-ink-muted mt-1", children: "Coba ubah rentang tanggal atau hapus filter pencarian untuk melihat semua installer." }),
        onResetFilters && /* @__PURE__ */ jsx17(
          GlowButton,
          {
            type: "button",
            isLightSurface: true,
            outerGlowColor: "#9D5CFF",
            onClick: onResetFilters,
            className: "mt-3 tactile-control min-h-[44px] px-4 rounded-[10px] text-[12px] font-medium text-ink inline-flex items-center justify-center cursor-pointer",
            children: "Reset Filter"
          }
        )
      ] }) }) : rows.map((row) => {
        if (tab === "recap") {
          return /* @__PURE__ */ jsxs15(
            "tr",
            {
              onClick: () => onSelectRow(row),
              className: "wo-table-row cursor-pointer",
              children: [
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3.5 max-w-[260px]", children: renderInstallerIdentity(row) }),
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums font-medium text-primary", children: row.presentDays }),
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-ink-secondary", children: row.completedDays }),
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-status-info", children: row.leaveDays }),
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-ink-secondary whitespace-nowrap", children: formatMinutesAsClockWIB(row.avgClockInMinutes) }),
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-ink font-medium whitespace-nowrap", children: formatMinutesAsDuration(row.totalWorkMinutes) }),
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-ink", children: row.totalWo }),
                /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums font-medium text-status-done", children: row.selesai }),
                /* @__PURE__ */ jsxs15("td", { className: "py-2.5 px-3 text-right tabular-nums whitespace-nowrap", children: [
                  /* @__PURE__ */ jsx17("span", { className: row.revisi > 0 ? "text-status-cancel font-medium" : "text-ink-muted", children: row.revisi }),
                  /* @__PURE__ */ jsx17("span", { className: "mx-1 text-ink-muted", children: "/" }),
                  /* @__PURE__ */ jsx17("span", { className: row.overdue > 0 ? "text-status-cancel font-medium" : "text-ink-muted", children: row.overdue })
                ] }),
                /* @__PURE__ */ jsxs15("td", { className: "py-2.5 px-3.5 text-right tabular-nums font-medium text-ink", children: [
                  row.completionPct,
                  "%"
                ] })
              ]
            },
            row.installer.id
          );
        }
        const waMessage = buildTaskListWhatsAppMessage({
          installer: row.installer,
          workOrders: row.workOrders,
          targetDate,
          templates: waTemplates
        });
        const waUrl = buildWhatsAppUrl(row.installer.phone, waMessage);
        return /* @__PURE__ */ jsxs15(
          "tr",
          {
            onClick: () => onSelectRow(row),
            className: "wo-table-row cursor-pointer",
            children: [
              /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3.5 max-w-[240px]", children: renderInstallerIdentity(row) }),
              /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 whitespace-nowrap", children: renderAttendanceCell(row) }),
              /* @__PURE__ */ jsxs15("td", { className: "py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-[12px]", children: [
                /* @__PURE__ */ jsxs15("div", { className: "font-medium text-ink", children: [
                  row.loadToday,
                  " / ",
                  row.effectiveQuota
                ] }),
                /* @__PURE__ */ jsxs15(
                  "div",
                  {
                    className: row.remainingQuota <= 0 ? "text-status-cancel" : row.remainingQuota === 1 ? "text-status-pending" : "text-status-done",
                    children: [
                      "Sisa ",
                      Math.max(0, row.remainingQuota)
                    ]
                  }
                )
              ] }),
              /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-ink-secondary", children: row.menunggu }),
              /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-primary", children: row.proses }),
              /* @__PURE__ */ jsx17(
                "td",
                {
                  className: `py-2.5 px-3 text-right tabular-nums ${row.revisi > 0 ? "text-status-cancel font-semibold" : "text-ink-muted"}`,
                  children: row.revisi
                }
              ),
              /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums text-primary", children: row.waitingVerification }),
              /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3 text-right tabular-nums font-medium text-status-done", children: row.selesai }),
              /* @__PURE__ */ jsx17(
                "td",
                {
                  className: `py-2.5 px-3 text-right tabular-nums ${row.overdue > 0 ? "text-status-cancel font-semibold" : "text-ink-muted"}`,
                  children: row.overdue
                }
              ),
              /* @__PURE__ */ jsx17("td", { className: "py-2.5 px-3", children: /* @__PURE__ */ jsxs15("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ jsx17("div", { className: "flex-1 h-2 bg-secondary rounded-[2px] overflow-hidden border border-border", children: /* @__PURE__ */ jsx17(
                  "div",
                  {
                    className: "h-full bg-status-done",
                    style: { width: `${row.completionPct}%` }
                  }
                ) }),
                /* @__PURE__ */ jsxs15("span", { className: "text-[11.5px] tabular-nums text-ink-secondary w-9 text-right", children: [
                  row.completionPct,
                  "%"
                ] })
              ] }) }),
              /* @__PURE__ */ jsx17(
                "td",
                {
                  className: "py-2.5 px-3.5 text-right whitespace-nowrap",
                  onClick: (e) => e.stopPropagation(),
                  children: /* @__PURE__ */ jsxs15(
                    "a",
                    {
                      href: waUrl,
                      target: "_blank",
                      rel: "noopener noreferrer",
                      className: "min-h-[44px] px-3 border border-status-done-border bg-status-done-bg text-status-done rounded-[10px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap",
                      children: [
                        /* @__PURE__ */ jsx17(MessageCircle, { className: "w-3.5 h-3.5", strokeWidth: 1.75 }),
                        /* @__PURE__ */ jsx17("span", { children: "WA" })
                      ]
                    }
                  )
                }
              )
            ]
          },
          row.installer.id
        );
      }) })
    ] }) }),
    /* @__PURE__ */ jsx17("div", { className: `${TABLE_MOBILE_BLOCK} py-1 neu-card-list`, children: loading && rows.length === 0 ? Array.from({ length: 3 }).map((_, idx) => /* @__PURE__ */ jsxs15("div", { className: "wo-mobile-card space-y-3", children: [
      /* @__PURE__ */ jsx17("div", { className: "h-4 w-2/3 rounded skeleton-shimmer" }),
      /* @__PURE__ */ jsx17("div", { className: "h-3 w-1/2 rounded skeleton-shimmer" }),
      /* @__PURE__ */ jsx17("div", { className: "h-12 w-full rounded-[12px] skeleton-shimmer" })
    ] }, `mskel-${idx}`)) : rows.length === 0 ? /* @__PURE__ */ jsxs15("div", { className: "wo-mobile-card p-6 text-center", children: [
      /* @__PURE__ */ jsx17("p", { className: "text-[13px] font-medium text-ink", children: "Tidak ada data installer untuk filter ini." }),
      onResetFilters && /* @__PURE__ */ jsx17(
        GlowButton,
        {
          type: "button",
          isLightSurface: true,
          outerGlowColor: "#9D5CFF",
          onClick: onResetFilters,
          className: "mt-3 tactile-control min-h-[44px] px-4 rounded-[10px] text-[12.5px] font-medium text-ink inline-flex items-center justify-center cursor-pointer",
          children: "Reset Filter"
        }
      )
    ] }) : rows.map((row) => {
      const waMessage = buildTaskListWhatsAppMessage({
        installer: row.installer,
        workOrders: row.workOrders,
        targetDate,
        templates: waTemplates
      });
      const waUrl = buildWhatsAppUrl(row.installer.phone, waMessage);
      return /* @__PURE__ */ jsxs15("article", { className: "wo-mobile-card space-y-3", children: [
        /* @__PURE__ */ jsxs15(
          "button",
          {
            type: "button",
            onClick: () => onSelectRow(row),
            className: "w-full text-left cursor-pointer space-y-3",
            children: [
              /* @__PURE__ */ jsxs15("div", { className: "neu-card-header", children: [
                renderInstallerIdentity(row),
                /* @__PURE__ */ jsxs15("span", { className: "neu-inset-badge text-[12.5px] font-bold text-ink tabular-nums", children: [
                  row.completionPct,
                  "%"
                ] })
              ] }),
              tab === "progress" ? /* @__PURE__ */ jsxs15("div", { className: "neu-summary-box neu-summary-box-grid-3 text-[12px]", children: [
                /* @__PURE__ */ jsxs15("div", { className: "neu-summary-cell", children: [
                  /* @__PURE__ */ jsx17("div", { className: "text-ink-muted text-[10.5px] truncate", children: "Absensi" }),
                  /* @__PURE__ */ jsx17("div", { className: "mt-0.5 font-bold text-ink truncate", children: getAttendanceStatusLabel(row) })
                ] }),
                /* @__PURE__ */ jsxs15("div", { className: "neu-summary-cell", children: [
                  /* @__PURE__ */ jsx17("div", { className: "text-ink-muted text-[10.5px] truncate", children: "Beban / Kuota" }),
                  /* @__PURE__ */ jsxs15("div", { className: "mt-0.5 tabular-nums font-bold text-ink", children: [
                    row.loadToday,
                    " / ",
                    row.effectiveQuota
                  ] })
                ] }),
                /* @__PURE__ */ jsxs15("div", { className: "neu-summary-cell", children: [
                  /* @__PURE__ */ jsx17("div", { className: "text-ink-muted text-[10.5px] truncate", children: "WO" }),
                  /* @__PURE__ */ jsxs15("div", { className: "mt-0.5 tabular-nums font-semibold text-ink", children: [
                    row.selesai,
                    " selesai",
                    row.overdue > 0 ? ` \xB7 ${row.overdue} ovd` : ""
                  ] })
                ] })
              ] }) : /* @__PURE__ */ jsxs15("div", { className: "neu-summary-box neu-summary-box-grid-3 text-[12px]", children: [
                /* @__PURE__ */ jsxs15("div", { className: "neu-summary-cell", children: [
                  /* @__PURE__ */ jsx17("div", { className: "text-ink-muted text-[10.5px] truncate", children: "Hadir / Cuti" }),
                  /* @__PURE__ */ jsxs15("div", { className: "mt-0.5 tabular-nums font-bold text-ink", children: [
                    row.presentDays,
                    " / ",
                    row.leaveDays,
                    " hr"
                  ] })
                ] }),
                /* @__PURE__ */ jsxs15("div", { className: "neu-summary-cell", children: [
                  /* @__PURE__ */ jsx17("div", { className: "text-ink-muted text-[10.5px] truncate", children: "Avg Masuk" }),
                  /* @__PURE__ */ jsx17("div", { className: "mt-0.5 tabular-nums font-semibold text-ink", children: formatMinutesAsClockWIB(row.avgClockInMinutes) })
                ] }),
                /* @__PURE__ */ jsxs15("div", { className: "neu-summary-cell", children: [
                  /* @__PURE__ */ jsx17("div", { className: "text-ink-muted text-[10.5px] truncate", children: "Jam Kerja" }),
                  /* @__PURE__ */ jsx17("div", { className: "mt-0.5 tabular-nums font-bold text-ink", children: formatMinutesAsDuration(row.totalWorkMinutes) })
                ] })
              ] })
            ]
          }
        ),
        /* @__PURE__ */ jsxs15("div", { className: "flex items-center gap-2 pt-2.5 neu-card-divider-thin", children: [
          /* @__PURE__ */ jsx17(
            GlowButton,
            {
              type: "button",
              isLightSurface: true,
              outerGlowColor: "#9D5CFF",
              onClick: () => onSelectRow(row),
              className: "flex-1 tactile-control min-h-[44px] px-3 rounded-[10px] text-[12.5px] font-medium text-ink inline-flex items-center justify-center cursor-pointer",
              children: "Lihat Detail"
            }
          ),
          /* @__PURE__ */ jsxs15(
            "a",
            {
              href: waUrl,
              target: "_blank",
              rel: "noopener noreferrer",
              className: "min-h-[44px] px-3.5 border border-status-done-border bg-status-done-bg text-status-done rounded-[10px] text-[12.5px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap",
              children: [
                /* @__PURE__ */ jsx17(MessageCircle, { className: "w-4 h-4", strokeWidth: 1.75 }),
                /* @__PURE__ */ jsx17("span", { children: "Kirim WA" })
              ]
            }
          )
        ] })
      ] }, row.installer.id);
    }) })
  ] });
}
export {
  MonitoringInstallerTable,
  MonitoringSummaryStrip,
  buildInstallerMonitoringRows,
  buildInstallerMonitoringSummary,
  buildMonitoringExcelPayload,
  computeAvgClockInMinutesWIB,
  computeTotalWorkMinutes,
  countLeaveDaysInRange,
  filterAndSortMonitoringRows,
  formatMinutesAsClockWIB,
  formatMinutesAsDuration
};
