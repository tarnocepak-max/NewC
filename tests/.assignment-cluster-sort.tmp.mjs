// <define:import.meta.env>
var define_import_meta_env_default = {};

// src/components/AssignmentWorkspace.tsx
import { useCallback as useCallback10, useEffect as useEffect13, useMemo as useMemo5, useState as useState16 } from "react";

// src/lib/tableBreakpoint.ts
var TABLE_BREAKPOINT_PX = 768;
var TABLE_DESKTOP_MEDIA_QUERY = `(min-width: ${TABLE_BREAKPOINT_PX}px)`;
var TABLE_MOBILE_MEDIA_QUERY = `(max-width: ${TABLE_BREAKPOINT_PX - 1}px)`;

// src/hooks/useSingleExpanded.ts
import { useCallback, useEffect, useRef, useState } from "react";

// src/lib/kpiMotion.ts
function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// src/hooks/useSingleExpanded.ts
function useCollapsibleMotion(isOpen, options = {}) {
  const expandMs = options.expandMs ?? 220;
  const collapseMs = options.collapseMs ?? 170;
  const lazyMount = options.lazyMount ?? true;
  const [hasOpened, setHasOpened] = useState(() => isOpen || !lazyMount);
  const [isAnimating, setIsAnimating] = useState(false);
  const [settledOpen, setSettledOpen] = useState(isOpen);
  const timerRef = useRef(null);
  const prevOpenRef = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !hasOpened) {
      setHasOpened(true);
    }
  }, [hasOpened, isOpen]);
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const changed = prevOpenRef.current !== isOpen;
    prevOpenRef.current = isOpen;
    if (!changed) {
      if (isOpen && !settledOpen && !isAnimating) {
        setSettledOpen(true);
      } else if (!isOpen && settledOpen && !isAnimating) {
        setSettledOpen(false);
      }
      return;
    }
    if (prefersReducedMotion()) {
      setIsAnimating(false);
      setSettledOpen(isOpen);
      return;
    }
    setIsAnimating(true);
    if (!isOpen) {
      setSettledOpen(false);
    }
    const duration = isOpen ? expandMs : collapseMs;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setIsAnimating(false);
      setSettledOpen(isOpen);
    }, duration + 32);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [collapseMs, expandMs, isAnimating, isOpen, settledOpen]);
  const handleTransitionEnd = useCallback(
    (propertyName, isCurrentTarget) => {
      if (!isCurrentTarget) return;
      if (propertyName !== "grid-template-rows" && propertyName !== "height") return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setIsAnimating(false);
      setSettledOpen(prevOpenRef.current);
    },
    []
  );
  return {
    hasOpened: hasOpened || isOpen,
    isAnimating,
    settledOpen,
    handleTransitionEnd
  };
}

// src/components/AssignmentWorkspace.tsx
import { ArrowDown as ArrowDown2, ArrowUp as ArrowUp2, ArrowUpDown, RefreshCw as RefreshCw2, UserPlus as UserPlus2 } from "lucide-react";

// src/context/AuthContext.tsx
import {
  createContext,
  useCallback as useCallback2,
  useContext,
  useEffect as useEffect2,
  useMemo,
  useRef as useRef2,
  useState as useState2
} from "react";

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

// src/context/AuthContext.tsx
import { jsx } from "react/jsx-runtime";
var AuthContext = createContext(null);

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

// src/lib/importWo.ts
import * as XLSX from "xlsx";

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
function isWoStatus(value) {
  if (!value) return false;
  return WO_STATUS_SET.has(value);
}
function normalizeWoStatusFilter(value) {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "approved") return "done";
  return isWoStatus(normalized) ? normalized : null;
}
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

// src/components/ui/Button.tsx
import {
  forwardRef as forwardRef2,
  useCallback as useCallback4,
  useEffect as useEffect4,
  useRef as useRef4,
  useState as useState4
} from "react";
import { Loader2 as Loader22 } from "lucide-react";

// src/context/ThemePreferenceCore.ts
import { createContext as createContext2, useContext as useContext2 } from "react";
var ThemePreferenceContext = createContext2(null);
function useOptionalThemePreference() {
  return useContext2(ThemePreferenceContext);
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
  forwardRef,
  useCallback as useCallback3,
  useEffect as useEffect3,
  useRef as useRef3,
  useState as useState3
} from "react";
import { Loader2 } from "lucide-react";
import { Fragment, jsx as jsx2, jsxs } from "react/jsx-runtime";
var GLOW_WHITE_COLOR = "#9D5CFF";
var GLOW_TOUCH_ON_DARK = "radial-gradient(circle, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.28) 45%, rgba(255, 255, 255, 0) 72%)";
var GLOW_TOUCH_ON_LIGHT = "radial-gradient(circle, rgba(157, 92, 255, 0.58) 0%, rgba(157, 92, 255, 0.24) 45%, rgba(157, 92, 255, 0) 72%)";
function prefersReducedMotion2() {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}
function isPromiseLike(value) {
  return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}
function useGlowPress(disabled = false) {
  const [bursts, setBursts] = useState3([]);
  const seqRef = useRef3(0);
  const cleanupTimersRef = useRef3(/* @__PURE__ */ new Map());
  useEffect3(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);
  const removeBurst = useCallback3((id) => {
    const timerId = cleanupTimersRef.current.get(id);
    if (timerId !== void 0) {
      window.clearTimeout(timerId);
      cleanupTimersRef.current.delete(id);
    }
    setBursts((prev) => prev.filter((item) => item.id !== id));
  }, []);
  const markPartDone = useCallback3((id, part) => {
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
  const triggerGlow = useCallback3(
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
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    bursts.map(
      (b) => b.outerDone ? null : /* @__PURE__ */ jsx2(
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
    hasPendingTouch && /* @__PURE__ */ jsx2(
      "span",
      {
        "aria-hidden": "true",
        className: "pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]",
        children: bursts.map(
          (b) => b.touchDone ? null : /* @__PURE__ */ jsx2(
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
var GlowButton = forwardRef(function GlowButton2({
  outerGlowColor = GLOW_WHITE_COLOR,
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
  const [asyncPending, setAsyncPending] = useState3(false);
  const inFlightRef = useRef3(false);
  const mountedRef = useRef3(true);
  useEffect3(() => {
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
  return /* @__PURE__ */ jsxs(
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
        /* @__PURE__ */ jsx2(
          GlowBurstLayers,
          {
            bursts,
            outerGlowColor,
            touchGlowGradient: resolvedTouchGlow,
            markPartDone
          }
        ),
        overlay,
        /* @__PURE__ */ jsx2("span", { className: contentClassName, children: isLoading && loadingText !== void 0 ? /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx2(
            Loader2,
            {
              className: "w-4 h-4 animate-spin motion-reduce:animate-none shrink-0",
              strokeWidth: 2,
              "aria-hidden": "true"
            }
          ),
          /* @__PURE__ */ jsx2("span", { children: loadingText })
        ] }) : isLoading && !loading && trackAsync ? /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx2(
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
import { Fragment as Fragment2, jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
var VARIANT_CLASSES = {
  primary: "mj-btn-glass mj-btn-glass-primary disabled:bg-ink-muted disabled:border-ink-muted disabled:opacity-65",
  secondary: "mj-btn-glass mj-btn-glass-secondary disabled:opacity-50",
  soft: "mj-btn-glass mj-btn-glass-soft disabled:opacity-50",
  ghost: "mj-btn-glass mj-btn-glass-ghost bg-transparent hover:bg-hover/80 border border-transparent text-ink-secondary hover:text-ink disabled:opacity-50",
  success: "mj-btn-glass mj-btn-glass-success disabled:opacity-50",
  danger: "mj-btn-glass mj-btn-glass-danger disabled:opacity-50",
  dangerSoft: "mj-btn-glass mj-btn-glass-danger-soft disabled:opacity-50",
  warning: "mj-btn-glass mj-btn-glass-warning disabled:opacity-50"
};
var VARIANT_GLOW = {
  primary: { outer: "#7135B5", touch: GLOW_TOUCH_ON_DARK },
  secondary: { outer: GLOW_WHITE_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  soft: { outer: GLOW_WHITE_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  ghost: { outer: GLOW_WHITE_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  success: { outer: "#15803D", touch: GLOW_TOUCH_ON_DARK },
  danger: { outer: "#BA1A1A", touch: GLOW_TOUCH_ON_DARK },
  dangerSoft: {
    outer: "#BA1A1A",
    touch: "radial-gradient(circle, rgba(186, 26, 26, 0.42) 0%, rgba(186, 26, 26, 0.18) 45%, rgba(186, 26, 26, 0) 72%)"
  },
  warning: { outer: "#B45309", touch: GLOW_TOUCH_ON_DARK }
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
var Button = forwardRef2(function Button2({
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
  const inFlightRef = useRef4(false);
  const elRef = useRef4(null);
  const mergedRef = useCallback4(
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
  const [domDark, setDomDark] = useState4(false);
  const enableLiquid = liquidGlass && variant === "primary";
  const isDark = Boolean(themePref?.isDark) || domDark;
  useEffect4(() => {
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
  useEffect4(() => {
    const el = elRef.current;
    if (!enableLiquid || !el || isDark || isDisabled) return;
    const computedRadius = typeof window !== "undefined" ? Number.parseFloat(window.getComputedStyle(el).borderTopLeftRadius) : Number.NaN;
    const radius = Number.isFinite(computedRadius) ? computedRadius : void 0;
    return attachLiquidGlass(el, { bezel: 16, strength: 30, radius });
  }, [enableLiquid, isDark, isDisabled]);
  const liquidOverlay = enableLiquid && !isDark && !isDisabled ? /* @__PURE__ */ jsx3("span", { className: "mj-btn-liquid-fx", "aria-hidden": "true", children: /* @__PURE__ */ jsx3("span", { className: "mj-btn-liquid-glow" }) }) : void 0;
  const innerContent = loading ? /* @__PURE__ */ jsxs2(Fragment2, { children: [
    /* @__PURE__ */ jsx3(
      Loader22,
      {
        className: "w-4 h-4 animate-spin motion-reduce:animate-none shrink-0",
        strokeWidth: 2,
        "aria-hidden": "true"
      }
    ),
    size !== "icon" && /* @__PURE__ */ jsx3("span", { children: resolvedLoadingLabel })
  ] }) : /* @__PURE__ */ jsxs2(Fragment2, { children: [
    leftIcon && /* @__PURE__ */ jsx3("span", { className: "inline-flex shrink-0", children: leftIcon }),
    children,
    rightIcon && /* @__PURE__ */ jsx3("span", { className: "inline-flex shrink-0", children: rightIcon })
  ] });
  const sharedClasses = `inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`;
  if (useGlow) {
    const glowTheme = VARIANT_GLOW[variant];
    const gapClass = size === "sm" ? "gap-1.5" : "gap-2";
    return /* @__PURE__ */ jsx3(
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
  return /* @__PURE__ */ jsxs2(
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
        /* @__PURE__ */ jsx3(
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
  forwardRef as forwardRef3,
  useCallback as useCallback5,
  useEffect as useEffect5,
  useImperativeHandle,
  useRef as useRef5,
  useState as useState5
} from "react";
import { jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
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
var LiquidSubmitButton = forwardRef3(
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
    const [morphState, setMorphState] = useState5("idle");
    const [showRetry, setShowRetry] = useState5(false);
    const stateRef = useRef5("idle");
    const inFlightRef = useRef5(false);
    const mountedRef = useRef5(true);
    const autoStartedRef = useRef5(false);
    const onSubmitRef = useRef5(onSubmit);
    const beforeSubmitRef = useRef5(beforeSubmit);
    const onDoneRef = useRef5(onDone);
    const onStateChangeRef = useRef5(onStateChange);
    const disabledRef = useRef5(disabled);
    onSubmitRef.current = onSubmit;
    beforeSubmitRef.current = beforeSubmit;
    onDoneRef.current = onDone;
    onStateChangeRef.current = onStateChange;
    disabledRef.current = disabled;
    useEffect5(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);
    useEffect5(() => {
      setShowRetry(false);
    }, [resetRetryKey]);
    const applyState = useCallback5((next) => {
      stateRef.current = next;
      if (mountedRef.current) {
        setMorphState(next);
      }
      onStateChangeRef.current?.(next);
    }, []);
    const run = useCallback5(async () => {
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
    useEffect5(() => {
      if (!autoStart || autoStartedRef.current) return;
      autoStartedRef.current = true;
      void run();
    }, [autoStart, run]);
    const computedAriaLabel = morphState === "loading" ? loadingLabel : morphState === "success" ? successLabel : morphState === "error" ? errorLabel : showRetry ? retryLabel : ariaLabelProp;
    const variantClass = VARIANT_CLASS[variant];
    const buttonClasses = ["lg-btn", variantClass, className].filter(Boolean).join(" ");
    const wrapClasses = ["lg-wrap", wrapperClassName].filter(Boolean).join(" ");
    return /* @__PURE__ */ jsx4("div", { className: wrapClasses, children: /* @__PURE__ */ jsxs3(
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
          /* @__PURE__ */ jsx4("span", { className: "lg-label", children: showRetry ? retryLabel : children }),
          /* @__PURE__ */ jsx4("span", { className: "lg-spin", "aria-hidden": "true" }),
          /* @__PURE__ */ jsxs3("svg", { className: "lg-icon", viewBox: "0 0 24 24", "aria-hidden": "true", children: [
            /* @__PURE__ */ jsx4("path", { className: "lg-ok", d: "M5 12.5l4.5 4.5L19 7.5" }),
            /* @__PURE__ */ jsx4("path", { className: "lg-no", d: "M7 7l10 10M17 7L7 17" })
          ] })
        ]
      }
    ) });
  }
);

// src/components/ui/Card.tsx
import { jsx as jsx5 } from "react/jsx-runtime";

// src/components/ui/Badge.tsx
import { jsx as jsx6, jsxs as jsxs4 } from "react/jsx-runtime";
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
var STATUS_BADGE_MAP = {
  // Neutral / Silver Neon
  unassigned: { variant: "neon-neutral", showDot: false },
  offline: { variant: "neon-neutral", showDot: false },
  nonaktif: { variant: "neon-neutral", showDot: false },
  inactive: { variant: "neon-neutral", showDot: false },
  closed: { variant: "neon-neutral", showDot: false },
  tertutup: { variant: "neon-neutral", showDot: false },
  locked: { variant: "neon-neutral", showDot: false },
  terkunci: { variant: "neon-neutral", showDot: false },
  "selesai (pulang)": { variant: "neon-neutral", showDot: false },
  // Info / Blue Neon
  assigned: { variant: "neon-info", showDot: false },
  ditugaskan: { variant: "neon-info", showDot: false },
  "dalam batas": { variant: "neon-info", showDot: false },
  cuti: { variant: "neon-info", showDot: false },
  izin: { variant: "neon-info", showDot: false },
  sakit: { variant: "neon-info", showDot: false },
  provisioning: { variant: "neon-info", showDot: false },
  // Progress / Cyan Neon (live active work)
  on_progress: { variant: "neon-progress", showDot: true },
  "on progress": { variant: "neon-progress", showDot: true },
  proses: { variant: "neon-progress", showDot: true },
  progress: { variant: "neon-progress", showDot: true },
  jalan: { variant: "neon-progress", showDot: true },
  syncing: { variant: "neon-progress", showDot: true },
  uploading: { variant: "neon-progress", showDot: true },
  mengirim: { variant: "neon-progress", showDot: true },
  mengunggah: { variant: "neon-progress", showDot: true },
  "memeriksa...": { variant: "neon-progress", showDot: true },
  // Pending / Yellow Neon
  pending: { variant: "neon-pending", showDot: true },
  menunggu: { variant: "neon-pending", showDot: true },
  terjadwal: { variant: "neon-pending", showDot: false },
  open: { variant: "neon-pending", showDot: false },
  requested: { variant: "neon-pending", showDot: true },
  missing: { variant: "neon-pending", showDot: false },
  queued: { variant: "neon-pending", showDot: true },
  "belum assign": { variant: "neon-pending", showDot: false },
  "belum absen": { variant: "neon-pending", showDot: false },
  "belum check-in": { variant: "neon-pending", showDot: false },
  "wajib ganti": { variant: "neon-pending", showDot: false },
  // Warning / Amber Neon
  waiting_verification: { variant: "neon-warning", showDot: true },
  "menunggu verifikasi": { variant: "neon-warning", showDot: true },
  verifikasi: { variant: "neon-warning", showDot: true },
  "mendekati batas": { variant: "neon-warning", showDot: true },
  // Revision / Orange Neon
  revision: { variant: "neon-revision", showDot: true },
  revisi: { variant: "neon-revision", showDot: true },
  need_revision: { variant: "neon-revision", showDot: true },
  returned: { variant: "neon-revision", showDot: true },
  // Success / Green Neon (dot strictly for live presence states)
  approved: { variant: "neon-success", showDot: false },
  approve: { variant: "neon-success", showDot: false },
  disetujui: { variant: "neon-success", showDot: false },
  verified: { variant: "neon-success", showDot: false },
  done: { variant: "neon-success", showDot: false },
  complete: { variant: "neon-success", showDot: false },
  completed: { variant: "neon-success", showDot: false },
  selesai: { variant: "neon-success", showDot: false },
  aktif: { variant: "neon-success", showDot: false },
  ready: { variant: "neon-success", showDot: false },
  "tepat waktu": { variant: "neon-success", showDot: false },
  tepat_waktu: { variant: "neon-success", showDot: false },
  konfirmasi: { variant: "neon-success", showDot: false },
  terkirim: { variant: "neon-success", showDot: false },
  berhasil: { variant: "neon-success", showDot: false },
  online: { variant: "neon-success", showDot: true },
  hadir: { variant: "neon-success", showDot: true },
  terhubung: { variant: "neon-success", showDot: true },
  // Reschedule / Violet Neon
  rescheduled: { variant: "neon-reschedule", showDot: false },
  reschedule: { variant: "neon-reschedule", showDot: false },
  // Danger / Red Neon
  cancelled: { variant: "neon-danger", showDot: false },
  canceled: { variant: "neon-danger", showDot: false },
  cancel: { variant: "neon-danger", showDot: false },
  batal: { variant: "neon-danger", showDot: false },
  gagal: { variant: "neon-danger", showDot: false },
  error: { variant: "neon-danger", showDot: false },
  rejected: { variant: "neon-danger", showDot: false },
  ditolak: { variant: "neon-danger", showDot: false },
  overdue: { variant: "neon-danger", showDot: false },
  terlambat: { variant: "neon-danger", showDot: false },
  timeout: { variant: "neon-danger", showDot: false },
  "gangguan channel": { variant: "neon-danger", showDot: false },
  kendala: { variant: "neon-danger", showDot: false }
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
function resolveStatusBadge(status) {
  const raw = (status || "").trim();
  if (!raw || raw === "\u2014" || raw === "-") {
    return { variant: "neon-neutral", label: raw || "\u2014", showDot: false };
  }
  const normalized = raw.toLowerCase();
  const woEnum = normalizeWoStatusFilter(normalized);
  if (woEnum) {
    const entry = STATUS_BADGE_MAP[woEnum];
    return {
      variant: entry?.variant ?? "neon-neutral",
      label: WO_STATUS_LABELS[woEnum],
      showDot: entry?.showDot ?? false
    };
  }
  const exact = STATUS_BADGE_MAP[normalized];
  if (exact) {
    return {
      variant: exact.variant,
      label: DISPLAY_LABELS[normalized] ?? raw,
      showDot: exact.showDot
    };
  }
  if (normalized.startsWith("cuti") || normalized.startsWith("izin") || normalized.startsWith("sakit")) {
    return { variant: "neon-info", label: raw, showDot: false };
  }
  if (normalized.includes("revis") || normalized.includes("return")) {
    return { variant: "neon-revision", label: raw, showDot: true };
  }
  if (normalized.includes("verif")) {
    return { variant: "neon-warning", label: raw, showDot: true };
  }
  if (normalized.includes("resched")) {
    return { variant: "neon-reschedule", label: raw, showDot: false };
  }
  if (normalized.includes("proses") || normalized.includes("progress") || normalized.includes("jalan") || normalized.includes("sync")) {
    return { variant: "neon-progress", label: raw, showDot: true };
  }
  if (normalized.includes("cancel") || normalized.includes("batal") || normalized.includes("overdue") || normalized.includes("gagal") || normalized.includes("error")) {
    return { variant: "neon-danger", label: raw, showDot: false };
  }
  if (normalized.includes("pending") || normalized.includes("menunggu")) {
    return { variant: "neon-pending", label: raw, showDot: true };
  }
  if (normalized.includes("approv") || normalized.includes("done") || normalized.includes("complete")) {
    return { variant: "neon-success", label: raw, showDot: false };
  }
  return {
    variant: "neon-neutral",
    label: DISPLAY_LABELS[normalized] ?? raw,
    showDot: false
  };
}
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
  return /* @__PURE__ */ jsxs4(
    "span",
    {
      className: `neon-badge ${sizeClass} ${resolvedVariant} ${glossy ? "wo-status-glass-pill" : ""} ${wrap ? "neon-badge-wrap" : ""} ${onDark ? "neon-badge-on-dark" : ""} tabular-nums ${className}`,
      ...rest,
      children: [
        dot && /* @__PURE__ */ jsx6("span", { className: "neon-dot", "aria-hidden": "true" }),
        icon && /* @__PURE__ */ jsx6("span", { className: "inline-flex shrink-0", children: icon }),
        /* @__PURE__ */ jsx6("span", { className: wrap ? "min-w-0" : "truncate", children })
      ]
    }
  );
}

// src/components/ui/Modal.tsx
import { useCallback as useCallback6, useEffect as useEffect7, useId, useRef as useRef7, useState as useState7 } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, X } from "lucide-react";

// src/hooks/usePresenceTransition.ts
import { useEffect as useEffect6, useRef as useRef6, useState as useState6 } from "react";

// src/components/ui/Modal.tsx
import { jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";

// src/components/ui/EmptyState.tsx
import { jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";

// src/components/ui/LoadingSkeleton.tsx
import { jsx as jsx9, jsxs as jsxs7 } from "react/jsx-runtime";

// src/components/ui/ResponsiveTable.tsx
import { useState as useState10 } from "react";
import { ChevronDown as ChevronDown2 } from "lucide-react";

// src/lib/useHorizontalOverflow.ts
import { useCallback as useCallback7, useEffect as useEffect8, useRef as useRef8, useState as useState8 } from "react";

// src/components/ui/CollapsiblePanel.tsx
import {
  useEffect as useEffect9,
  useRef as useRef9,
  useState as useState9
} from "react";
import { ChevronDown } from "lucide-react";
import { jsx as jsx10, jsxs as jsxs8 } from "react/jsx-runtime";
function CollapsiblePanel({
  id,
  open,
  variant = "default",
  lazyMount = true,
  unmountOnCollapse = false,
  allowOverflowWhenOpen = false,
  measureFallback = false,
  role,
  ariaLabelledBy,
  className = "",
  innerClassName = "",
  children
}) {
  const expandMs = variant === "nested" ? 190 : 220;
  const collapseMs = variant === "nested" ? 160 : 170;
  const { hasOpened, isAnimating, settledOpen, handleTransitionEnd } = useCollapsibleMotion(open, {
    expandMs,
    collapseMs,
    lazyMount
  });
  const contentRef = useRef9(null);
  const [measuredHeight, setMeasuredHeight] = useState9(null);
  useEffect9(() => {
    if (!measureFallback) return;
    if (!open || !hasOpened) {
      setMeasuredHeight(0);
      return;
    }
    const node = contentRef.current;
    if (!node) return;
    const readHeight = () => {
      const next = Math.ceil(node.scrollHeight);
      setMeasuredHeight((prev) => prev === next ? prev : next);
    };
    readHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (prefersReducedMotion()) {
        readHeight();
        return;
      }
      readHeight();
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [hasOpened, measureFallback, open]);
  const shouldRenderChildren = unmountOnCollapse ? open || isAnimating : hasOpened;
  const allowOverflow = allowOverflowWhenOpen && open && settledOpen && !isAnimating;
  if (measureFallback) {
    const heightStyle = open && settledOpen && !isAnimating ? "auto" : `${open ? measuredHeight ?? 0 : 0}px`;
    return /* @__PURE__ */ jsx10(
      "div",
      {
        id,
        role,
        "aria-labelledby": ariaLabelledBy,
        "aria-hidden": !open,
        inert: !open,
        "data-open": open ? "true" : "false",
        "data-animating": isAnimating ? "true" : "false",
        style: {
          height: heightStyle,
          overflow: allowOverflow ? "visible" : "hidden"
        },
        onTransitionEnd: (e) => handleTransitionEnd(e.propertyName, e.target === e.currentTarget),
        className: `accordion-measured ${className}`,
        children: /* @__PURE__ */ jsx10("div", { ref: contentRef, className: innerClassName, children: shouldRenderChildren ? children : null })
      }
    );
  }
  return /* @__PURE__ */ jsx10(
    "div",
    {
      id,
      role,
      "aria-labelledby": ariaLabelledBy,
      "aria-hidden": !open,
      inert: !open,
      "data-open": open ? "true" : "false",
      "data-animating": isAnimating ? "true" : "false",
      onTransitionEnd: (e) => handleTransitionEnd(e.propertyName, e.target === e.currentTarget),
      className: `accordion-panel ${variant === "nested" ? "accordion-panel-nested" : ""} ${className}`,
      children: /* @__PURE__ */ jsx10(
        "div",
        {
          className: `accordion-panel-inner ${allowOverflow ? "accordion-panel-inner-visible" : ""} ${innerClassName}`,
          children: shouldRenderChildren ? children : null
        }
      )
    }
  );
}

// src/components/ui/ResponsiveTable.tsx
import { jsx as jsx11, jsxs as jsxs9 } from "react/jsx-runtime";

// src/components/ui/SuccessMark.tsx
import { CheckCircle2 } from "lucide-react";
import { jsx as jsx12, jsxs as jsxs10 } from "react/jsx-runtime";

// src/components/ui/SlidingTabs.tsx
import {
  useCallback as useCallback8,
  useLayoutEffect,
  useRef as useRef10,
  useState as useState11
} from "react";
import { jsx as jsx13, jsxs as jsxs11 } from "react/jsx-runtime";

// src/components/ui/Tooltip.tsx
import { useId as useId2 } from "react";
import { Fragment as Fragment3, jsx as jsx14, jsxs as jsxs12 } from "react/jsx-runtime";

// src/components/ui/Neumorphic.tsx
import { jsx as jsx15, jsxs as jsxs13 } from "react/jsx-runtime";

// src/components/StatusText.tsx
import { jsx as jsx16 } from "react/jsx-runtime";
function StatusText({
  status,
  size = "compact",
  dot,
  labelOverride,
  className = ""
}) {
  const resolved = resolveStatusBadge(status);
  return /* @__PURE__ */ jsx16(
    Badge,
    {
      variant: resolved.variant,
      size,
      dot: dot ?? resolved.showDot,
      glossy: true,
      className,
      children: labelOverride ?? resolved.label
    }
  );
}

// src/components/AssignConfirmModal.tsx
import { useEffect as useEffect11, useMemo as useMemo3, useRef as useRef11, useState as useState13 } from "react";
import { AlertTriangle, CheckCircle2 as CheckCircle22, Download, HardHat as HardHat2, Loader2 as Loader23, Search, X as X2, XCircle } from "lucide-react";

// src/lib/assignExcel.ts
import * as XLSX2 from "xlsx";

// src/context/SettingsContext.tsx
import {
  createContext as createContext3,
  useCallback as useCallback9,
  useContext as useContext3,
  useEffect as useEffect10,
  useMemo as useMemo2,
  useState as useState12
} from "react";

// src/config/navigation.ts
import {
  Activity,
  AlarmClock,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarPlus,
  CircleUser,
  ClipboardCheck,
  ClipboardList,
  Database,
  DatabaseBackup,
  FileText,
  Gauge,
  GitFork,
  HardHat,
  LayoutDashboard,
  LogIn,
  Map as MapIcon,
  MessageSquare,
  Phone,
  RefreshCw,
  ScrollText,
  Settings,
  Ticket,
  Timer,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  Users,
  Warehouse
} from "lucide-react";
var ALL_MENUS = {
  dashboard: {
    id: "dashboard",
    label: "Dashboard",
    path: "/",
    description: "Ringkasan angka operasional hari ini dan daftar tiket terbaru.",
    icon: LayoutDashboard,
    implementedInStage1: true
  },
  tiket_wo: {
    id: "tiket_wo",
    label: "Tiket WO",
    path: "/tiket-wo",
    description: "Daftar lengkap Work Order FTTH dengan filter, pilih kolom, paginasi, dan export Excel.",
    icon: Ticket,
    implementedInStage1: true
  },
  livechat: {
    id: "livechat",
    label: "LiveChat",
    path: "/livechat",
    description: "Komunikasi operasional real-time melalui Supabase Realtime.",
    icon: MessageSquare,
    implementedInStage1: true
  },
  overdue: {
    id: "overdue",
    label: "Overdue",
    path: "/overdue",
    description: "Antrian Work Order yang melewati batas waktu jadwal dan SLA.",
    icon: AlarmClock
  },
  verifikasi: {
    id: "verifikasi",
    label: "Verifikasi",
    path: "/verifikasi",
    description: "Pemeriksaan hasil pekerjaan lapangan, lampiran foto, peta bukti, dan checklist QC.",
    icon: ClipboardCheck,
    implementedInStage1: true
  },
  assign: {
    id: "assign",
    label: "Assign",
    path: "/assign",
    description: "Penugasan Work Order baru kepada kontraktor dan installer.",
    icon: UserPlus,
    implementedInStage1: true
  },
  reassign: {
    id: "reassign",
    label: "Reassign",
    path: "/reassign",
    description: "Pemindahan penugasan Work Order antar installer atau kontraktor.",
    icon: UserCog,
    implementedInStage1: true
  },
  import: {
    id: "import",
    label: "Import",
    path: "/import",
    description: "Impor data Work Order dari berkas Excel atau tempel teks tabel ke database.",
    icon: Upload,
    implementedInStage1: true
  },
  kelola_staff: {
    id: "kelola_staff",
    label: "Kelola Staff",
    path: "/kelola-staff",
    description: "Buat akun, atur peran, kontraktor, kuota, status aktif, reset password, dan leader_scopes.",
    icon: Users,
    implementedInStage1: true
  },
  profil: {
    id: "profil",
    label: "Profil Saya",
    path: "/profil",
    description: "Informasi akun operasional dan ganti kata sandi.",
    icon: CircleUser,
    implementedInStage1: true
  },
  form_sameday: {
    id: "form_sameday",
    label: "Form Sameday",
    path: "/form-sameday",
    description: "Input cepat tiket instalasi prioritas sameday.",
    icon: CalendarPlus
  },
  kontraktor_basecamp: {
    id: "kontraktor_basecamp",
    label: "Kontraktor & Basecamp",
    path: "/kontraktor-basecamp",
    description: "Data mitra kontraktor dan lokasi basecamp operasional.",
    icon: Building2,
    implementedInStage1: true
  },
  basecamp: {
    id: "basecamp",
    label: "Basecamp",
    path: "/basecamp",
    description: "Daftar titik basecamp dan cakupan area.",
    icon: Warehouse,
    implementedInStage1: true
  },
  peta: {
    id: "peta",
    label: "Peta",
    path: "/peta",
    description: "Sebaran koordinat installer terakhir, lokasi foto bukti, dan basecamp menggunakan OpenStreetMap / Leaflet.",
    icon: MapIcon,
    implementedInStage1: true
  },
  installer: {
    id: "installer",
    label: "Management Installer",
    path: "/installer",
    description: "Pendaftaran, pengelolaan akun (khusus leader), status aktif, absensi, dan kuota teknisi lapangan.",
    icon: HardHat,
    implementedInStage1: true
  },
  kuota: {
    id: "kuota",
    label: "Kuota",
    path: "/kuota",
    description: "Pengaturan kapasitas harian per area, kontraktor, dan installer.",
    icon: Gauge,
    implementedInStage1: true
  },
  jadwal: {
    id: "jadwal",
    label: "Jadwal",
    path: "/jadwal",
    description: "Kalender roster, pengajuan cuti, approval leader/superadmin, dan pratinjau jadwal otomatis (settings.roster).",
    icon: CalendarDays,
    implementedInStage1: true
  },
  progress: {
    id: "progress",
    label: "Monitoring & Rekap",
    path: "/progress",
    description: "Monitoring progres harian, kehadiran, GPS online, dan rekap performa installer.",
    icon: Activity,
    implementedInStage1: true
  },
  laporan: {
    id: "laporan",
    label: "Laporan",
    path: "/laporan",
    description: "Laporan WO, Dispatch, Rekap Kontraktor/Area, dan Riwayat Progress per WO dengan export Excel.",
    icon: FileText,
    implementedInStage1: true
  },
  sla: {
    id: "sla",
    label: "SLA",
    path: "/sla",
    description: "Umur Work Order terhadap settings.sla_hours dari pukul 00.00 WIB appointment_date per kontraktor.",
    icon: Timer,
    implementedInStage1: true
  },
  database: {
    id: "database",
    label: "Database",
    path: "/database",
    description: "Ringkasan tabel, hapus/pulihkan WO (set_wo_deleted), cek kualitas data, dan backup export.",
    icon: Database,
    implementedInStage1: true
  },
  sinkronisasi: {
    id: "sinkronisasi",
    label: "Sinkronisasi",
    path: "/sinkronisasi",
    description: "Status koneksi Supabase, Realtime, staff online, dan antrean sinkronisasi offline.",
    icon: RefreshCw,
    implementedInStage1: true
  },
  audit_data_backup: {
    id: "audit_data_backup",
    label: "Audit Data & Backup",
    path: "/audit-data-backup",
    description: "Pemeriksaan kualitas data (duplikat, telepon tidak valid, kontraktor tanpa leader) dan backup JSON/Excel.",
    icon: DatabaseBackup,
    implementedInStage1: true
  },
  hapus_data: {
    id: "hapus_data",
    label: "Hapus Data",
    path: "/hapus-data",
    description: "Hapus sementara dan pulihkan Work Order terkontrol via set_wo_deleted.",
    icon: Trash2,
    implementedInStage1: true
  },
  pengaturan: {
    id: "pengaturan",
    label: "Pengaturan",
    path: "/pengaturan",
    description: "Droplist alasan/remarks, kuota, SLA, template WA, email Resend, menu/kolom per peran, suara, sesi, dan kesehatan sistem.",
    icon: Settings,
    implementedInStage1: true
  },
  audit_log: {
    id: "audit_log",
    label: "Audit Log",
    path: "/audit-log",
    description: "Riwayat perubahan data dan aksi penting pengguna.",
    icon: ScrollText,
    implementedInStage1: true
  },
  arsitektur: {
    id: "arsitektur",
    label: "Arsitektur Sistem",
    path: "/arsitektur",
    description: "Peta interaktif lapisan dan alur komponen MoraJaws (khusus superadmin).",
    icon: GitFork,
    implementedInStage1: true
  },
  login_log: {
    id: "login_log",
    label: "Login Log",
    path: "/login-log",
    description: "Riwayat aktivitas masuk, keluar, keluar semua perangkat, dan force logout.",
    icon: LogIn,
    implementedInStage1: true
  },
  tugas_saya: {
    id: "tugas_saya",
    label: "Tugas Saya",
    path: "/tugas-saya",
    description: "Daftar Work Order yang ditugaskan kepada Anda hari ini.",
    icon: ClipboardList,
    implementedInStage1: true
  },
  whatsapp: {
    id: "whatsapp",
    label: "WhatsApp",
    path: "/whatsapp",
    description: "Template WhatsApp (settings.wa_templates), tautan wa.me, dan pencatatan audit_logs.",
    icon: Phone,
    implementedInStage1: true
  }
};
var ROLE_LABEL_OVERRIDES = {
  leader: {
    peta: "Geo Monitoring"
  }
};
function getMenuForRole(role, id) {
  const base = ALL_MENUS[id];
  const overrideLabel = ROLE_LABEL_OVERRIDES[role]?.[id];
  if (!overrideLabel) return base;
  return { ...base, label: overrideLabel };
}
var SUPERADMIN_MANAGEMENT_VENDOR_IDS = [
  "kontraktor_basecamp",
  "progress",
  "assign",
  "reassign",
  "peta",
  "installer",
  "kuota",
  "sla"
];
var SUPERADMIN_DATA_SYSTEM_IDS = [
  "database",
  "sinkronisasi",
  "audit_data_backup",
  "audit_log",
  "login_log",
  "arsitektur",
  "hapus_data"
];
var ROLE_SIDEBAR_STRUCTURE = {
  superadmin: [
    { kind: "item", id: "dashboard" },
    { kind: "item", id: "verifikasi" },
    { kind: "item", id: "tiket_wo" },
    { kind: "item", id: "laporan" },
    { kind: "item", id: "livechat" },
    { kind: "item", id: "overdue" },
    { kind: "item", id: "whatsapp" },
    { kind: "item", id: "import" },
    { kind: "item", id: "kelola_staff" },
    { kind: "item", id: "jadwal" },
    {
      kind: "group",
      group: {
        id: "management_vendor",
        label: "Management Vendor",
        icon: Briefcase,
        itemIds: SUPERADMIN_MANAGEMENT_VENDOR_IDS
      }
    },
    {
      kind: "group",
      group: {
        id: "data_system",
        label: "Data System",
        icon: Database,
        itemIds: SUPERADMIN_DATA_SYSTEM_IDS
      }
    },
    { kind: "item", id: "pengaturan" }
  ],
  dispatch: [
    { kind: "item", id: "dashboard" },
    { kind: "item", id: "tiket_wo" },
    { kind: "item", id: "livechat" },
    { kind: "item", id: "whatsapp" },
    { kind: "item", id: "overdue" },
    { kind: "item", id: "verifikasi" },
    { kind: "item", id: "form_sameday" },
    { kind: "item", id: "sla" },
    { kind: "item", id: "pengaturan" }
  ],
  leader: [
    { kind: "item", id: "dashboard" },
    { kind: "item", id: "progress" },
    { kind: "item", id: "assign" },
    { kind: "item", id: "reassign" },
    { kind: "item", id: "laporan" },
    { kind: "item", id: "livechat" },
    { kind: "item", id: "peta" },
    { kind: "item", id: "installer" },
    { kind: "item", id: "jadwal" },
    { kind: "item", id: "basecamp" },
    { kind: "item", id: "sla" }
  ],
  installer: [
    { kind: "item", id: "dashboard" },
    { kind: "item", id: "tugas_saya" },
    { kind: "item", id: "jadwal" },
    { kind: "item", id: "whatsapp" },
    { kind: "item", id: "livechat" }
  ]
};
function buildRoleMenus(role) {
  const result = [];
  for (const entry of ROLE_SIDEBAR_STRUCTURE[role]) {
    if (entry.kind === "item") {
      result.push(getMenuForRole(role, entry.id));
    } else {
      for (const id of entry.group.itemIds) {
        result.push(getMenuForRole(role, id));
      }
    }
  }
  return result;
}
var ROLE_MENUS = {
  superadmin: buildRoleMenus("superadmin"),
  dispatch: buildRoleMenus("dispatch"),
  leader: buildRoleMenus("leader"),
  installer: buildRoleMenus("installer")
};
var ROLE_MENU_SLOTS = {
  superadmin: [
    {
      id: "top",
      label: "Menu Utama",
      isAccordion: false,
      itemIds: [
        "dashboard",
        "verifikasi",
        "tiket_wo",
        "laporan",
        "livechat",
        "overdue",
        "whatsapp",
        "import",
        "kelola_staff",
        "jadwal"
      ]
    },
    {
      id: "management_vendor",
      label: "Management Vendor",
      isAccordion: true,
      itemIds: SUPERADMIN_MANAGEMENT_VENDOR_IDS
    },
    {
      id: "data_system",
      label: "Data System",
      isAccordion: true,
      itemIds: SUPERADMIN_DATA_SYSTEM_IDS
    },
    {
      id: "bottom",
      label: "Menu Bawah",
      isAccordion: false,
      itemIds: ["pengaturan"]
    }
  ],
  dispatch: [
    {
      id: "top",
      label: "Menu Utama",
      isAccordion: false,
      itemIds: ROLE_MENUS.dispatch.map((m) => m.id)
    }
  ],
  leader: [
    {
      id: "top",
      label: "Menu Utama",
      isAccordion: false,
      itemIds: ROLE_MENUS.leader.map((m) => m.id)
    }
  ],
  installer: [
    {
      id: "top",
      label: "Navigasi Bawah",
      isAccordion: false,
      itemIds: ROLE_MENUS.installer.map((m) => m.id)
    }
  ]
};

// src/lib/settingsOps.ts
var CORE_TABLE_SPECS = [
  { table: SCHEMA_MAPPING.workOrdersTable, label: "Work Orders" },
  { table: SCHEMA_MAPPING.profilesTable, label: "Profil Staff" },
  { table: SCHEMA_MAPPING.contractorsTable, label: "Kontraktor" },
  { table: SCHEMA_MAPPING.basecampsTable, label: "Basecamp" },
  { table: SCHEMA_MAPPING.leaderScopesTable, label: "Cakupan Leader" },
  { table: SCHEMA_MAPPING.droplistsTable, label: "Droplist Alasan" },
  { table: SCHEMA_MAPPING.settingsTable, label: "Pengaturan" },
  { table: SCHEMA_MAPPING.attendanceTable, label: "Absensi" },
  { table: SCHEMA_MAPPING.leavesTable, label: "Cuti / Izin" },
  { table: SCHEMA_MAPPING.evidenceTable, label: "Bukti Foto" },
  { table: SCHEMA_MAPPING.reportsTable, label: "Laporan Lapangan" },
  { table: SCHEMA_MAPPING.verificationsTable, label: "Verifikasi" },
  { table: SCHEMA_MAPPING.detailTables.messages, label: "Pesan LiveChat" },
  { table: SCHEMA_MAPPING.notificationsTable, label: "Notifikasi" },
  { table: SCHEMA_MAPPING.installerLocationsTable, label: "Lokasi Installer" },
  { table: SCHEMA_MAPPING.auditLogsTable, label: "Audit Logs" }
];

// src/context/SettingsContext.tsx
import { jsx as jsx17 } from "react/jsx-runtime";
var SettingsContext = createContext3(null);

// src/components/AssignConfirmModal.tsx
import { Fragment as Fragment4, jsx as jsx18, jsxs as jsxs14 } from "react/jsx-runtime";

// src/components/AssignExcelPanel.tsx
import { useMemo as useMemo4, useRef as useRef12, useState as useState14 } from "react";
import * as XLSX3 from "xlsx";
import {
  AlertTriangle as AlertTriangle2,
  CheckCircle2 as CheckCircle23,
  Download as Download2,
  FileSpreadsheet,
  Loader2 as Loader24,
  Upload as Upload2,
  XCircle as XCircle2
} from "lucide-react";
import { jsx as jsx19, jsxs as jsxs15 } from "react/jsx-runtime";

// src/components/table/ColumnHeaderFilter.tsx
import { useEffect as useEffect12, useRef as useRef13, useState as useState15 } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays as CalendarDays2,
  Check,
  ChevronDown as ChevronDown3,
  Filter,
  Search as Search2,
  X as X3
} from "lucide-react";
import { jsx as jsx20, jsxs as jsxs16 } from "react/jsx-runtime";

// src/components/table/WorkOrderMobileCard.tsx
import { memo } from "react";
import { ArrowUpRight, ChevronDown as ChevronDown4, Phone as Phone2 } from "lucide-react";
import { jsx as jsx21, jsxs as jsxs17 } from "react/jsx-runtime";
function WorkOrderMobileCardSkeleton() {
  return /* @__PURE__ */ jsxs17(
    "div",
    {
      className: "wo-mobile-card neu-card-wo space-y-3",
      "aria-hidden": "true",
      children: [
        /* @__PURE__ */ jsx21("div", { className: "h-[72px] rounded-[12px] skeleton-shimmer" }),
        /* @__PURE__ */ jsx21("div", { className: "h-[92px] rounded-[14px] skeleton-shimmer" }),
        /* @__PURE__ */ jsx21("div", { className: "h-[44px] rounded-[12px] skeleton-shimmer" })
      ]
    }
  );
}
var WorkOrderMobileCard = memo(function WorkOrderMobileCard2({
  ticketCode,
  status,
  customerName,
  customerId,
  slotTime,
  area,
  scheduledDate,
  overdueText,
  revisionTag = false,
  topMeta,
  extraMeta,
  subtitle,
  expanded,
  onToggleExpand,
  primaryAction,
  selectable = false,
  selected = false,
  selectDisabled = false,
  onToggleSelect,
  selectAriaLabel,
  address,
  fdtCode,
  fatCode,
  category,
  contractor,
  installer,
  phone,
  extraDetailFields = [],
  actions,
  footerActions,
  loading = false
}) {
  if (loading) {
    return /* @__PURE__ */ jsx21(WorkOrderMobileCardSkeleton, {});
  }
  const fdtFatText = [fdtCode, fatCode].filter(Boolean).join(" / ") || "\u2014";
  const hasTopStrip = Boolean(revisionTag || overdueText || topMeta);
  const heroMetaParts = [
    customerId ? `ID: ${customerId}` : "ID: \u2014",
    scheduledDate || void 0
  ].filter(Boolean);
  const trayLocationTitle = address?.trim() || (area ? `Area ${area}` : "Alamat belum tersedia");
  const defaultTraySub = address?.trim() && area ? `Area ${area}${category ? ` \xB7 ${category}` : ""}` : category || contractor || (customerId ? `ID ${customerId}` : "\u2014");
  const resolvedTraySub = subtitle && subtitle.trim() && subtitle.trim() !== trayLocationTitle ? subtitle.trim() : defaultTraySub;
  const thirdMetricLabel = contractor && !installer ? "Kontraktor" : "Installer";
  const thirdMetricValue = installer || contractor || "Belum ada";
  return /* @__PURE__ */ jsxs17(
    "article",
    {
      "data-selected": selected ? "true" : void 0,
      className: `wo-mobile-card neu-card-wo space-y-3 ${selected ? "wo-mobile-card-selected" : ""}`,
      children: [
        /* @__PURE__ */ jsxs17("div", { className: "neu-card-header flex-col items-stretch gap-2", children: [
          hasTopStrip && /* @__PURE__ */ jsxs17("div", { className: "flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-[11px] font-semibold tracking-wide", children: [
            revisionTag && /* @__PURE__ */ jsx21("span", { className: "px-2 py-0.5 rounded-full bg-[#fed7aa]/95 text-[#9a3412] font-bold", children: "Revisi" }),
            overdueText && /* @__PURE__ */ jsx21("span", { className: "px-2 py-0.5 rounded-full bg-[#fecaca]/95 text-[#991b1b] font-bold tabular-nums", children: overdueText }),
            topMeta
          ] }),
          /* @__PURE__ */ jsxs17("div", { className: "flex items-start justify-between gap-2.5 min-w-0", children: [
            /* @__PURE__ */ jsxs17("div", { className: "flex items-start gap-2.5 min-w-0 flex-1", children: [
              selectable && /* @__PURE__ */ jsx21(
                "label",
                {
                  className: `mt-0.5 shrink-0 inline-flex items-center justify-center min-w-[44px] min-h-[44px] -ml-2 -my-1.5 rounded-[10px] ${selectDisabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"}`,
                  onClick: (e) => e.stopPropagation(),
                  children: /* @__PURE__ */ jsx21("span", { className: "wo-card-check-box inline-flex items-center justify-center w-6 h-6 rounded-[8px] border-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface)] shadow-[var(--neu-shadow-inset-sm)]", children: /* @__PURE__ */ jsx21(
                    "input",
                    {
                      type: "checkbox",
                      disabled: selectDisabled,
                      checked: selected,
                      onChange: () => onToggleSelect?.(),
                      "aria-label": selectAriaLabel ?? `Pilih ${ticketCode}`,
                      className: "w-4 h-4 accent-primary dark:accent-[#6D28D9] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                    }
                  ) })
                }
              ),
              /* @__PURE__ */ jsxs17("div", { className: "min-w-0 flex-1 space-y-0.5", children: [
                /* @__PURE__ */ jsx21("p", { className: "font-code text-[15.5px] sm:text-[16.5px] font-bold tracking-tight text-primary dark:text-[#C4B5FD] tabular-nums leading-snug break-all sm:truncate", children: ticketCode || "\u2014" }),
                /* @__PURE__ */ jsx21("p", { className: "font-display text-[13.5px] sm:text-[14.5px] font-semibold text-ink leading-snug line-clamp-2 break-words", children: customerName || "\u2014" }),
                /* @__PURE__ */ jsx21("p", { className: "text-[11.5px] text-ink-secondary tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5", children: heroMetaParts.map((part, idx) => /* @__PURE__ */ jsxs17("span", { className: "inline-flex items-center gap-1.5 min-w-0", children: [
                  idx > 0 && /* @__PURE__ */ jsx21("span", { "aria-hidden": "true", children: "\xB7" }),
                  /* @__PURE__ */ jsx21("span", { className: "truncate", children: part })
                ] }, `${part}-${idx}`)) })
              ] })
            ] }),
            /* @__PURE__ */ jsx21("div", { className: "neu-inset-badge max-w-[46%]", children: /* @__PURE__ */ jsx21(
              StatusText,
              {
                status,
                size: "compact",
                className: "border-transparent bg-transparent shadow-none backdrop-blur-none"
              }
            ) })
          ] })
        ] }),
        /* @__PURE__ */ jsxs17("div", { className: "space-y-3 min-w-0", children: [
          /* @__PURE__ */ jsxs17("div", { className: "flex items-center gap-3 min-w-0", children: [
            /* @__PURE__ */ jsxs17("div", { className: "flex-1 min-w-0 space-y-0.5", children: [
              /* @__PURE__ */ jsx21("p", { className: "font-display text-[13px] font-semibold text-ink leading-snug line-clamp-2 break-words", children: trayLocationTitle }),
              /* @__PURE__ */ jsx21("p", { className: "text-[11.5px] text-ink-secondary line-clamp-1 break-words", children: resolvedTraySub })
            ] }),
            primaryAction && /* @__PURE__ */ jsx21(
              "button",
              {
                type: "button",
                disabled: primaryAction.disabled,
                onClick: (e) => {
                  e.stopPropagation();
                  primaryAction.onClick();
                },
                "aria-label": primaryAction.ariaLabel ?? primaryAction.label,
                title: primaryAction.title ?? primaryAction.label,
                className: "wo-ticket-action-circle inline-flex items-center justify-center shrink-0 self-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:focus-visible:outline-[#6D28D9] disabled:opacity-45 disabled:cursor-not-allowed",
                children: primaryAction.icon ?? /* @__PURE__ */ jsx21(ArrowUpRight, { className: "w-5 h-5", strokeWidth: 2.2 })
              }
            )
          ] }),
          /* @__PURE__ */ jsxs17("div", { className: "neu-summary-box neu-summary-box-grid-3", children: [
            /* @__PURE__ */ jsxs17("div", { className: "neu-summary-cell", children: [
              /* @__PURE__ */ jsx21("p", { className: "text-[10.5px] font-medium text-ink-muted truncate", children: "Slot" }),
              /* @__PURE__ */ jsx21("p", { className: "mt-0.5 text-[12px] font-bold text-ink tabular-nums truncate", children: slotTime || "\u2014" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "neu-summary-cell", children: [
              /* @__PURE__ */ jsx21("p", { className: "text-[10.5px] font-medium text-ink-muted truncate", children: "Area" }),
              /* @__PURE__ */ jsx21("p", { className: "mt-0.5 text-[12px] font-bold text-ink truncate", children: area || "\u2014" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "neu-summary-cell", children: [
              /* @__PURE__ */ jsx21("p", { className: "text-[10.5px] font-medium text-ink-muted truncate", children: thirdMetricLabel }),
              /* @__PURE__ */ jsx21("p", { className: "mt-0.5 text-[12px] font-bold text-ink truncate", children: thirdMetricValue })
            ] })
          ] }),
          extraMeta && /* @__PURE__ */ jsx21("div", { className: "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-secondary tabular-nums", children: extraMeta })
        ] }),
        /* @__PURE__ */ jsxs17("div", { className: "space-y-2.5", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs17(
            "button",
            {
              type: "button",
              onClick: onToggleExpand,
              "aria-expanded": expanded,
              className: "neu-expand-btn",
              children: [
                /* @__PURE__ */ jsx21("span", { children: expanded ? "Sembunyikan detail" : "Info lainnya" }),
                /* @__PURE__ */ jsx21(
                  ChevronDown4,
                  {
                    "data-open": expanded ? "true" : "false",
                    className: "accordion-chevron w-4 h-4 shrink-0",
                    strokeWidth: 2.2
                  }
                )
              ]
            }
          ),
          footerActions && /* @__PURE__ */ jsx21("div", { className: "flex flex-wrap items-center justify-end gap-2", children: footerActions })
        ] }),
        /* @__PURE__ */ jsx21(CollapsiblePanel, { open: expanded, lazyMount: true, children: /* @__PURE__ */ jsxs17("div", { className: "wo-ticket-detail-tray px-4 py-3.5 space-y-3", children: [
          /* @__PURE__ */ jsxs17("dl", { className: "grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-[12px]", children: [
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5 sm:col-span-2", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "Alamat" }),
              /* @__PURE__ */ jsx21("dd", { className: "text-ink min-w-0 break-words", children: address || "\u2014" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "FDT / FAT" }),
              /* @__PURE__ */ jsx21("dd", { className: "font-code text-ink min-w-0 break-words tabular-nums", children: fdtFatText })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "Kategori" }),
              /* @__PURE__ */ jsx21("dd", { className: "text-ink min-w-0 break-words", children: category || "\u2014" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "Kontraktor" }),
              /* @__PURE__ */ jsx21("dd", { className: "text-ink min-w-0 break-words", children: contractor || "\u2014" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "Installer" }),
              /* @__PURE__ */ jsx21("dd", { className: "text-ink min-w-0 break-words", children: installer || "Belum ditugaskan" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "Slot" }),
              /* @__PURE__ */ jsx21("dd", { className: "text-ink min-w-0 break-words tabular-nums", children: slotTime || "\u2014" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "Area" }),
              /* @__PURE__ */ jsx21("dd", { className: "text-ink min-w-0 break-words", children: area || "\u2014" })
            ] }),
            /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5 items-center sm:col-span-2", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: "Telepon" }),
              /* @__PURE__ */ jsx21("dd", { className: "min-w-0", children: phone ? /* @__PURE__ */ jsxs17(
                "a",
                {
                  href: `tel:${phone}`,
                  onClick: (e) => e.stopPropagation(),
                  className: "inline-flex items-center gap-1.5 font-code text-primary hover:underline tabular-nums min-h-[44px]",
                  children: [
                    /* @__PURE__ */ jsx21(Phone2, { className: "w-3.5 h-3.5 shrink-0", strokeWidth: 1.75 }),
                    /* @__PURE__ */ jsx21("span", { children: phone })
                  ]
                }
              ) : /* @__PURE__ */ jsx21("span", { className: "text-ink-muted", children: "\u2014" }) })
            ] }),
            extraDetailFields.map((field) => /* @__PURE__ */ jsxs17("div", { className: "flex gap-2.5", children: [
              /* @__PURE__ */ jsx21("dt", { className: "w-24 shrink-0 text-ink-muted", children: field.label }),
              /* @__PURE__ */ jsx21(
                "dd",
                {
                  className: `text-ink min-w-0 break-words ${field.mono ? "font-code tabular-nums" : ""}`,
                  children: field.value
                }
              )
            ] }, field.label))
          ] }),
          actions && /* @__PURE__ */ jsx21(
            "div",
            {
              className: "pt-2.5 neu-card-divider-thin flex flex-wrap items-center gap-2",
              onClick: (e) => e.stopPropagation(),
              children: actions
            }
          )
        ] }) })
      ]
    }
  );
});

// src/components/AssignmentWorkspace.tsx
import { jsx as jsx22, jsxs as jsxs18 } from "react/jsx-runtime";
function getNextClusterSortDir(current) {
  if (current === "none") return "asc";
  if (current === "asc") return "desc";
  return "none";
}
function compareWorkOrdersForAssign(a, b, clusterSortDir, slotSortDir) {
  if (clusterSortDir !== "none") {
    const aCluster = a.clusterName?.trim() || "";
    const bCluster = b.clusterName?.trim() || "";
    const aEmpty = aCluster.length === 0;
    const bEmpty = bCluster.length === 0;
    if (aEmpty !== bEmpty) {
      return aEmpty ? 1 : -1;
    }
    if (!aEmpty && !bEmpty) {
      const clusterCmp = aCluster.localeCompare(bCluster, "id");
      if (clusterCmp !== 0) {
        return clusterSortDir === "asc" ? clusterCmp : -clusterCmp;
      }
    }
  }
  if (slotSortDir !== "none") {
    const slotCmp = (a.slotTime || "99:99").localeCompare(b.slotTime || "99:99", "id");
    if (slotCmp !== 0) {
      return slotSortDir === "asc" ? slotCmp : -slotCmp;
    }
  }
  return 0;
}
export {
  compareWorkOrdersForAssign,
  getNextClusterSortDir
};
