// <define:import.meta.env>
var define_import_meta_env_default = {};

// src/components/installer/detail/WoCompletedModal.tsx
import { useEffect as useEffect8, useMemo as useMemo2, useRef as useRef10, useState as useState10 } from "react";
import { Camera, CheckCircle2 as CheckCircle22, ClipboardCheck } from "lucide-react";

// src/components/ui/Button.tsx
import {
  forwardRef as forwardRef2,
  useRef as useRef2
} from "react";
import { Loader2 as Loader22 } from "lucide-react";

// src/components/ui/GlowButton.tsx
import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";
import { Loader2 } from "lucide-react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var GLOW_WHITE_COLOR = "#9D5CFF";
var GLOW_TOUCH_ON_DARK = "radial-gradient(circle, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.28) 45%, rgba(255, 255, 255, 0) 72%)";
var GLOW_TOUCH_ON_LIGHT = "radial-gradient(circle, rgba(157, 92, 255, 0.58) 0%, rgba(157, 92, 255, 0.24) 45%, rgba(157, 92, 255, 0) 72%)";
function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}
function isPromiseLike(value) {
  return value !== null && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";
}
function useGlowPress(disabled = false) {
  const [bursts, setBursts] = useState([]);
  const seqRef = useRef(0);
  const cleanupTimersRef = useRef(/* @__PURE__ */ new Map());
  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);
  const removeBurst = useCallback((id) => {
    const timerId = cleanupTimersRef.current.get(id);
    if (timerId !== void 0) {
      window.clearTimeout(timerId);
      cleanupTimersRef.current.delete(id);
    }
    setBursts((prev) => prev.filter((item) => item.id !== id));
  }, []);
  const markPartDone = useCallback((id, part) => {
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
  const triggerGlow = useCallback(
    (e) => {
      if (disabled || prefersReducedMotion()) return;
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
      (b) => b.outerDone ? null : /* @__PURE__ */ jsx(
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
    hasPendingTouch && /* @__PURE__ */ jsx(
      "span",
      {
        "aria-hidden": "true",
        className: "pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-[1]",
        children: bursts.map(
          (b) => b.touchDone ? null : /* @__PURE__ */ jsx(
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
  className = "",
  children,
  onPointerDown,
  onClick,
  disabled,
  type = "button",
  "aria-busy": ariaBusy,
  ...rest
}, ref) {
  const [asyncPending, setAsyncPending] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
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
        /* @__PURE__ */ jsx(
          GlowBurstLayers,
          {
            bursts,
            outerGlowColor,
            touchGlowGradient: resolvedTouchGlow,
            markPartDone
          }
        ),
        /* @__PURE__ */ jsx("span", { className: contentClassName, children: isLoading && loadingText !== void 0 ? /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx(
            Loader2,
            {
              className: "w-4 h-4 animate-spin motion-reduce:animate-none shrink-0",
              strokeWidth: 2,
              "aria-hidden": "true"
            }
          ),
          /* @__PURE__ */ jsx("span", { children: loadingText })
        ] }) : isLoading && !loading && trackAsync ? /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx(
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
import { Fragment as Fragment2, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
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
  const inFlightRef = useRef2(false);
  const innerContent = loading ? /* @__PURE__ */ jsxs2(Fragment2, { children: [
    /* @__PURE__ */ jsx2(
      Loader22,
      {
        className: "w-4 h-4 animate-spin motion-reduce:animate-none shrink-0",
        strokeWidth: 2,
        "aria-hidden": "true"
      }
    ),
    size !== "icon" && /* @__PURE__ */ jsx2("span", { children: resolvedLoadingLabel })
  ] }) : /* @__PURE__ */ jsxs2(Fragment2, { children: [
    leftIcon && /* @__PURE__ */ jsx2("span", { className: "inline-flex shrink-0", children: leftIcon }),
    children,
    rightIcon && /* @__PURE__ */ jsx2("span", { className: "inline-flex shrink-0", children: rightIcon })
  ] });
  const sharedClasses = `inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`;
  if (useGlow) {
    const glowTheme = VARIANT_GLOW[variant];
    const gapClass = size === "sm" ? "gap-1.5" : "gap-2";
    return /* @__PURE__ */ jsx2(
      GlowButton,
      {
        ref,
        type,
        disabled: isDisabled,
        loading,
        outerGlowColor: glowTheme.outer,
        touchGlowGradient: glowTheme.touch,
        contentClassName: `relative z-[2] inline-flex items-center justify-center ${gapClass}`,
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
  return /* @__PURE__ */ jsx2(
    "button",
    {
      ref,
      type,
      disabled: isDisabled,
      "aria-busy": loading || void 0,
      onClick: handleStandardClick,
      className: `btn-press ${sharedClasses}`,
      ...rest,
      children: /* @__PURE__ */ jsx2(
        "span",
        {
          className: `relative z-[2] inline-flex items-center justify-center ${size === "sm" ? "gap-1.5" : size === "icon" ? "gap-0" : "gap-2"}`,
          children: innerContent
        }
      )
    }
  );
});

// src/components/ui/Card.tsx
import { jsx as jsx3 } from "react/jsx-runtime";

// src/lib/woStatus.ts
var WO_STATUS_VALUES = [
  "unassigned",
  "assigned",
  "on_progress",
  "waiting_verification",
  "revision",
  "approved",
  "pending",
  "cancelled"
];
var WO_STATUS_SET = new Set(WO_STATUS_VALUES);
var WO_STATUS_LABELS = {
  unassigned: "Unassigned",
  assigned: "Assigned",
  on_progress: "Proses",
  waiting_verification: "Verifikasi",
  revision: "Revisi",
  approved: "Approved",
  pending: "Pending",
  cancelled: "Cancelled"
};
function isWoStatus(value) {
  if (!value) return false;
  return WO_STATUS_SET.has(value);
}
function normalizeWoStatusFilter(value) {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return isWoStatus(normalized) ? normalized : null;
}
var RESCHEDULE_BLOCKED_STATUSES = [
  "approved",
  "cancelled",
  "waiting_verification"
];
var RESCHEDULE_BLOCKED_SET = new Set(RESCHEDULE_BLOCKED_STATUSES);

// src/components/ui/Badge.tsx
import { jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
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
  return /* @__PURE__ */ jsxs3(
    "span",
    {
      className: `neon-badge ${sizeClass} ${resolvedVariant} ${glossy ? "wo-status-glass-pill" : ""} ${wrap ? "neon-badge-wrap" : ""} ${onDark ? "neon-badge-on-dark" : ""} tabular-nums ${className}`,
      ...rest,
      children: [
        dot && /* @__PURE__ */ jsx4("span", { className: "neon-dot", "aria-hidden": "true" }),
        icon && /* @__PURE__ */ jsx4("span", { className: "inline-flex shrink-0", children: icon }),
        /* @__PURE__ */ jsx4("span", { className: wrap ? "min-w-0" : "truncate", children })
      ]
    }
  );
}
function CounterBadge({
  count,
  max,
  variant = "neon-danger",
  solidSurface = false,
  className = "",
  ...rest
}) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const text = typeof max === "number" && Number.isFinite(max) && safeCount > max ? `${max}+` : String(safeCount);
  return /* @__PURE__ */ jsx4(
    "span",
    {
      className: `neon-counter ${variant} ${solidSurface ? "neon-counter-solid-surface" : ""} ${className}`,
      ...rest,
      children: text
    }
  );
}

// src/components/ui/Modal.tsx
import { useCallback as useCallback2, useEffect as useEffect3, useId, useRef as useRef4, useState as useState3 } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, X } from "lucide-react";

// src/hooks/usePresenceTransition.ts
import { useEffect as useEffect2, useRef as useRef3, useState as useState2 } from "react";

// src/lib/kpiMotion.ts
function prefersReducedMotion2() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// src/hooks/usePresenceTransition.ts
function usePresenceTransition(open, exitDurationMs = 220) {
  const [rendered, setRendered] = useState2(open);
  const timerRef = useRef3(null);
  useEffect2(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (open) {
      setRendered(true);
      return;
    }
    if (!rendered) return;
    if (prefersReducedMotion2() || exitDurationMs <= 0) {
      setRendered(false);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setRendered(false);
    }, exitDurationMs);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [exitDurationMs, open, rendered]);
  const isExiting = !open && rendered;
  return {
    shouldRender: open || rendered,
    isExiting,
    dataState: isExiting ? "exiting" : "open"
  };
}

// src/components/ui/Modal.tsx
import { jsx as jsx5, jsxs as jsxs4 } from "react/jsx-runtime";
var SIZE_CLASSES2 = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-xl",
  xl: "sm:max-w-2xl"
};
var modalHistorySeq = 0;
function getCurrentModalMarker() {
  if (typeof window === "undefined") return null;
  const state = window.history.state;
  if (state && typeof state === "object" && "__moraModalId" in state) {
    const val = state.__moraModalId;
    return typeof val === "number" ? val : null;
  }
  return null;
}
function pushModalMarker(markerId) {
  if (typeof window === "undefined") return;
  const base = window.history.state && typeof window.history.state === "object" ? { ...window.history.state } : {};
  window.history.pushState({ ...base, __moraModalId: markerId }, "", window.location.href);
}
function Modal({
  open,
  onClose,
  title,
  subtitle,
  titleId,
  ariaLabel,
  icon,
  footer,
  headerRight,
  size = "lg",
  tall = false,
  noBodyPadding = false,
  isDirty = false,
  submitting = false,
  blockDismiss = false,
  disableHistoryBack = false,
  zIndexClass = "z-modal",
  hideHeader = false,
  discardTitle = "Buang perubahan yang belum disimpan?",
  discardDescription = "Isian yang belum dikirim pada formulir ini akan hilang jika Anda menutup sekarang.",
  children
}) {
  const autoTitleId = useId();
  const resolvedTitleId = titleId || autoTitleId;
  const [showDiscardConfirm, setShowDiscardConfirm] = useState3(false);
  const { shouldRender, dataState, isExiting } = usePresenceTransition(open, 200);
  const onCloseRef = useRef4(onClose);
  const isDirtyRef = useRef4(isDirty);
  const submittingRef = useRef4(submitting);
  const blockDismissRef = useRef4(blockDismiss);
  const openRef = useRef4(open);
  const markerIdRef = useRef4(null);
  const pushedHistoryRef = useRef4(false);
  const closedViaPopRef = useRef4(false);
  onCloseRef.current = onClose;
  isDirtyRef.current = isDirty;
  submittingRef.current = submitting;
  blockDismissRef.current = blockDismiss;
  openRef.current = open;
  useEffect3(() => {
    if (!open) {
      setShowDiscardConfirm(false);
    }
  }, [open]);
  useEffect3(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);
  const requestClose = useCallback2((source) => {
    if (submittingRef.current) return;
    if (source !== "x" && blockDismissRef.current) return;
    if (isDirtyRef.current && source !== "x") {
      setShowDiscardConfirm(true);
      return;
    }
    if (isDirtyRef.current && source === "x") {
      setShowDiscardConfirm(true);
      return;
    }
    setShowDiscardConfirm(false);
    onCloseRef.current();
  }, []);
  const confirmDiscardClose = useCallback2(() => {
    if (submittingRef.current) return;
    setShowDiscardConfirm(false);
    onCloseRef.current();
  }, []);
  useEffect3(() => {
    if (!open || typeof document === "undefined") return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (blockDismissRef.current) return;
      if (showDiscardConfirm) {
        setShowDiscardConfirm(false);
        return;
      }
      requestClose("escape");
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, requestClose, showDiscardConfirm]);
  useEffect3(() => {
    if (!open || disableHistoryBack || typeof window === "undefined") return;
    const markerId = ++modalHistorySeq;
    markerIdRef.current = markerId;
    closedViaPopRef.current = false;
    pushedHistoryRef.current = true;
    pushModalMarker(markerId);
    const handlePopState = () => {
      if (!openRef.current || !pushedHistoryRef.current) return;
      if (blockDismissRef.current || submittingRef.current) {
        pushModalMarker(markerId);
        return;
      }
      if (isDirtyRef.current) {
        pushModalMarker(markerId);
        setShowDiscardConfirm(true);
        return;
      }
      closedViaPopRef.current = true;
      pushedHistoryRef.current = false;
      setShowDiscardConfirm(false);
      onCloseRef.current();
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      const needsBack = pushedHistoryRef.current && !closedViaPopRef.current && getCurrentModalMarker() === markerId;
      pushedHistoryRef.current = false;
      markerIdRef.current = null;
      if (needsBack) {
        window.history.back();
      }
    };
  }, [disableHistoryBack, open]);
  if (!shouldRender) return null;
  const modalContent = /* @__PURE__ */ jsx5(
    "div",
    {
      "data-state": dataState,
      className: `overlay-backdrop fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-5 bg-deep/50`,
      onClick: (e) => {
        if (isExiting) return;
        if (e.target === e.currentTarget) {
          requestClose("backdrop");
        }
      },
      children: /* @__PURE__ */ jsxs4(
        "div",
        {
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": title && !hideHeader ? resolvedTitleId : void 0,
          "aria-label": ariaLabel || (hideHeader ? title : void 0),
          "data-state": dataState,
          onClick: (e) => e.stopPropagation(),
          className: `modal-panel relative w-full ${SIZE_CLASSES2[size]} ${tall ? "h-[88dvh] sm:h-[640px]" : ""} max-h-[90dvh] rounded-t-[20px] sm:rounded-[18px] bg-surface border border-border text-ink shadow-[0_24px_56px_-12px_rgba(22,13,41,0.28)] flex flex-col overflow-hidden`,
          children: [
            /* @__PURE__ */ jsx5("div", { className: "pt-2.5 pb-1 flex justify-center shrink-0 sm:hidden bg-surface", children: /* @__PURE__ */ jsx5("div", { className: "w-10 h-1 rounded-full bg-lilac-soft", "aria-hidden": "true" }) }),
            !hideHeader && /* @__PURE__ */ jsxs4("header", { className: "px-4 sm:px-5 py-3 border-b border-border bg-surface flex items-start justify-between gap-3 shrink-0", children: [
              /* @__PURE__ */ jsxs4("div", { className: "flex items-start sm:items-center gap-2.5 min-w-0 flex-1", children: [
                icon && /* @__PURE__ */ jsx5("div", { className: "w-9 h-9 rounded-[10px] bg-secondary border border-border flex items-center justify-center shrink-0", children: icon }),
                /* @__PURE__ */ jsxs4("div", { className: "min-w-0 flex-1", children: [
                  title && /* @__PURE__ */ jsx5(
                    "h2",
                    {
                      id: resolvedTitleId,
                      className: "font-display text-[15px] font-semibold leading-snug text-ink break-words",
                      children: title
                    }
                  ),
                  subtitle && /* @__PURE__ */ jsx5("p", { className: "text-[12px] text-ink-secondary leading-snug mt-0.5 break-words tabular-nums", children: subtitle })
                ] })
              ] }),
              /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-1.5 shrink-0", children: [
                headerRight,
                /* @__PURE__ */ jsx5(
                  Button,
                  {
                    variant: "secondary",
                    size: "icon",
                    disabled: submitting,
                    onClick: () => requestClose("x"),
                    "aria-label": "Tutup dialog",
                    className: "sm:min-w-[38px] sm:min-h-[38px]",
                    children: /* @__PURE__ */ jsx5(X, { className: "w-4 h-4", strokeWidth: 2 })
                  }
                )
              ] })
            ] }),
            showDiscardConfirm && /* @__PURE__ */ jsxs4(
              "div",
              {
                role: "alertdialog",
                "aria-label": discardTitle,
                className: "mx-4 sm:mx-5 mt-3 p-3.5 rounded-[14px] bg-status-pending-bg border border-status-pending-border space-y-3 shrink-0",
                children: [
                  /* @__PURE__ */ jsxs4("div", { className: "flex items-start gap-2.5", children: [
                    /* @__PURE__ */ jsx5(
                      AlertCircle,
                      {
                        className: "w-4 h-4 text-status-pending shrink-0 mt-0.5",
                        strokeWidth: 2
                      }
                    ),
                    /* @__PURE__ */ jsxs4("div", { className: "min-w-0 space-y-0.5", children: [
                      /* @__PURE__ */ jsx5("p", { className: "text-[13px] font-semibold text-status-pending", children: discardTitle }),
                      /* @__PURE__ */ jsx5("p", { className: "text-[12px] text-ink-secondary leading-snug", children: discardDescription })
                    ] })
                  ] }),
                  /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-2", children: [
                    /* @__PURE__ */ jsx5(
                      Button,
                      {
                        variant: "secondary",
                        size: "sm",
                        fullWidth: true,
                        className: "flex-1",
                        onClick: () => setShowDiscardConfirm(false),
                        children: "Lanjut Mengisi"
                      }
                    ),
                    /* @__PURE__ */ jsx5(
                      Button,
                      {
                        variant: "danger",
                        size: "sm",
                        fullWidth: true,
                        className: "flex-1",
                        onClick: confirmDiscardClose,
                        children: "Tutup Tanpa Simpan"
                      }
                    )
                  ] })
                ]
              }
            ),
            /* @__PURE__ */ jsx5(
              "div",
              {
                className: `flex-1 min-h-0 overflow-y-auto overscroll-contain ${noBodyPadding ? "flex flex-col" : "px-4 sm:px-5 py-4 bg-background"}`,
                children
              }
            ),
            footer && /* @__PURE__ */ jsx5("footer", { className: "px-4 sm:px-5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-border bg-surface flex items-center justify-end gap-2 shrink-0", children: footer }),
            !footer && /* @__PURE__ */ jsx5("div", { className: "h-[env(safe-area-inset-bottom)] shrink-0 sm:hidden bg-surface" })
          ]
        }
      )
    }
  );
  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}

// src/components/ui/EmptyState.tsx
import { jsx as jsx6, jsxs as jsxs5 } from "react/jsx-runtime";

// src/components/ui/LoadingSkeleton.tsx
import { jsx as jsx7, jsxs as jsxs6 } from "react/jsx-runtime";

// src/components/ui/ResponsiveTable.tsx
import { useState as useState7 } from "react";
import { ChevronDown as ChevronDown2 } from "lucide-react";

// src/lib/useHorizontalOverflow.ts
import { useCallback as useCallback3, useEffect as useEffect4, useRef as useRef5, useState as useState4 } from "react";

// src/components/ui/CollapsiblePanel.tsx
import {
  useEffect as useEffect6,
  useRef as useRef7,
  useState as useState6
} from "react";
import { ChevronDown } from "lucide-react";

// src/hooks/useSingleExpanded.ts
import { useCallback as useCallback4, useEffect as useEffect5, useRef as useRef6, useState as useState5 } from "react";

// src/components/ui/CollapsiblePanel.tsx
import { jsx as jsx8, jsxs as jsxs7 } from "react/jsx-runtime";

// src/components/ui/ResponsiveTable.tsx
import { jsx as jsx9, jsxs as jsxs8 } from "react/jsx-runtime";

// src/components/ui/SuccessMark.tsx
import { CheckCircle2 } from "lucide-react";
import { jsx as jsx10, jsxs as jsxs9 } from "react/jsx-runtime";

// src/components/ui/SlidingTabs.tsx
import {
  useCallback as useCallback5,
  useLayoutEffect,
  useRef as useRef8,
  useState as useState8
} from "react";
import { jsx as jsx11, jsxs as jsxs10 } from "react/jsx-runtime";

// src/components/ui/Tooltip.tsx
import { useId as useId2 } from "react";
import { Fragment as Fragment3, jsx as jsx12, jsxs as jsxs11 } from "react/jsx-runtime";

// src/components/ui/Neumorphic.tsx
import { jsx as jsx13, jsxs as jsxs12 } from "react/jsx-runtime";

// src/components/installer/detail/SearchableReasonDropdown.tsx
import { useEffect as useEffect7, useMemo, useRef as useRef9, useState as useState9 } from "react";
import { createPortal as createPortal2 } from "react-dom";
import { Check, ChevronDown as ChevronDown3, Search, X as X2 } from "lucide-react";
import { jsx as jsx14, jsxs as jsxs13 } from "react/jsx-runtime";
var TONE_CLASSES = {
  emerald: {
    triggerSelected: "border-status-done bg-status-done-bg text-status-done",
    focusRing: "focus:ring-2 focus:ring-status-done",
    optionSelected: "bg-status-done-bg text-status-done border-status-done-border",
    checkIcon: "text-status-done"
  },
  amber: {
    triggerSelected: "border-status-pending bg-status-pending-bg text-status-pending",
    focusRing: "focus:ring-2 focus:ring-status-pending",
    optionSelected: "bg-status-pending-bg text-status-pending border-status-pending-border",
    checkIcon: "text-status-pending"
  },
  blue: {
    triggerSelected: "border-status-info bg-status-info-bg text-status-info",
    focusRing: "focus:ring-2 focus:ring-status-info",
    optionSelected: "bg-status-info-bg text-status-info border-status-info-border",
    checkIcon: "text-status-info"
  },
  red: {
    triggerSelected: "border-status-cancel bg-status-cancel-bg text-status-cancel",
    focusRing: "focus:ring-2 focus:ring-status-cancel",
    optionSelected: "bg-status-cancel-bg text-status-cancel border-status-cancel-border",
    checkIcon: "text-status-cancel"
  },
  violet: {
    triggerSelected: "border-primary bg-secondary text-primary",
    focusRing: "focus:ring-2 focus:ring-primary",
    optionSelected: "bg-secondary text-primary border-lilac-soft",
    checkIcon: "text-primary"
  }
};
function SearchableReasonDropdown({
  reasons,
  selectedReasonId,
  selectedReasonName,
  onSelectReason,
  placeholder = "-- Pilih Alasan / Kategori Pekerjaan (Level 2) --",
  searchPlaceholder = "Cari alasan atau kategori pekerjaan...",
  emptyOptionsMessage = "Belum ada alasan aktif yang tersedia.",
  emptyFilterMessage = "Tidak ada alasan yang cocok dengan pencarian.",
  disabled = false,
  accentTone = "violet",
  dataTestId = "searchable-reason-dropdown"
}) {
  const [isOpen, setIsOpen] = useState9(false);
  const menuTransition = usePresenceTransition(isOpen, 160);
  const [searchQuery, setSearchQuery] = useState9("");
  const [highlightedIndex, setHighlightedIndex] = useState9(0);
  const [menuStyle, setMenuStyle] = useState9(null);
  const triggerRef = useRef9(null);
  const menuRef = useRef9(null);
  const searchInputRef = useRef9(null);
  const tone = TONE_CLASSES[accentTone] || TONE_CLASSES.violet;
  const selectedReason = useMemo(() => {
    if (!reasons.length) return null;
    if (selectedReasonId) {
      const byId = reasons.find((r) => r.id === selectedReasonId);
      if (byId) return byId;
    }
    if (selectedReasonName) {
      const norm = selectedReasonName.trim().toLowerCase();
      return reasons.find((r) => r.reason.trim().toLowerCase() === norm) || null;
    }
    return null;
  }, [reasons, selectedReasonId, selectedReasonName]);
  const filteredReasons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reasons;
    return reasons.filter((item) => {
      const name = String(item.reason || "").toLowerCase();
      const remark = String(item.remark || "").toLowerCase();
      return name.includes(q) || remark.includes(q);
    });
  }, [reasons, searchQuery]);
  const updateMenuPosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportHeight = vv ? vv.height : window.innerHeight;
    const viewportWidth = vv ? vv.width : window.innerWidth;
    const safeMargin = 10;
    const spaceBelow = Math.max(0, viewportHeight - rect.bottom - safeMargin);
    const spaceAbove = Math.max(0, rect.top - safeMargin);
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(150, Math.min(280, availableSpace - 8));
    const width = Math.min(rect.width, viewportWidth - 20);
    const left = Math.max(10, Math.min(rect.left, viewportWidth - width - 10));
    const top = openUpward ? Math.max(safeMargin, rect.top - Math.min(maxHeight, availableSpace) - 6) : Math.min(viewportHeight - safeMargin - 120, rect.bottom + 6);
    setMenuStyle({
      left,
      top,
      width,
      maxHeight,
      openUpward
    });
  };
  useEffect7(() => {
    if (!isOpen) return;
    updateMenuPosition();
    const selectedIdx = selectedReason ? filteredReasons.findIndex((r) => r.id === selectedReason.id) : 0;
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 25);
    const handleReposition = () => updateMenuPosition();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    window.visualViewport?.addEventListener("resize", handleReposition);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
      window.visualViewport?.removeEventListener("resize", handleReposition);
    };
  }, [isOpen]);
  useEffect7(() => {
    setHighlightedIndex(0);
  }, [searchQuery, reasons.length]);
  useEffect7(() => {
    if (!isOpen) return;
    const handlePointerDown = (e) => {
      const target = e.target;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [isOpen]);
  useEffect7(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen]);
  const commitSelection = (reason) => {
    onSelectReason(reason);
    setIsOpen(false);
    triggerRef.current?.focus();
  };
  const handleInputKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredReasons.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredReasons.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredReasons.length > 0) {
        setHighlightedIndex((prev) => (prev - 1 + filteredReasons.length) % filteredReasons.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredReasons[highlightedIndex];
      if (target) {
        commitSelection(target);
      }
    }
  };
  const displayLabel = selectedReason?.reason || selectedReasonName || "";
  return /* @__PURE__ */ jsxs13("div", { className: "relative w-full", children: [
    /* @__PURE__ */ jsxs13(
      "button",
      {
        ref: triggerRef,
        type: "button",
        disabled: disabled || reasons.length === 0,
        onClick: () => {
          if (disabled || reasons.length === 0) return;
          setIsOpen((prev) => !prev);
        },
        "data-testid": `${dataTestId}-trigger`,
        "aria-haspopup": "listbox",
        "aria-expanded": isOpen,
        className: `w-full min-h-[46px] px-3.5 py-2.5 rounded-[10px] border text-left text-xs flex items-center justify-between gap-2 transition-[background-color,border-color,color,box-shadow] duration-[150ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus:outline-none ${tone.focusRing} ${selectedReason || displayLabel ? tone.triggerSelected : "bg-surface border-border text-ink-secondary"}`,
        children: [
          /* @__PURE__ */ jsx14("div", { className: "min-w-0 flex-1", children: displayLabel ? /* @__PURE__ */ jsx14("span", { className: "font-bold truncate block", children: displayLabel }) : /* @__PURE__ */ jsx14("span", { className: "truncate block", children: reasons.length === 0 ? emptyOptionsMessage : placeholder }) }),
          /* @__PURE__ */ jsx14(
            ChevronDown3,
            {
              "data-open": isOpen ? "true" : "false",
              className: "accordion-chevron w-4 h-4 shrink-0"
            }
          )
        ]
      }
    ),
    menuTransition.shouldRender && menuStyle && typeof document !== "undefined" && createPortal2(
      /* @__PURE__ */ jsxs13(
        "div",
        {
          ref: menuRef,
          "data-state": menuTransition.dataState,
          "data-origin": menuStyle.openUpward ? "bottom" : "top",
          style: {
            position: "fixed",
            left: `${menuStyle.left}px`,
            top: `${menuStyle.top}px`,
            width: `${menuStyle.width}px`,
            zIndex: "var(--z-stacked-alert)"
          },
          "data-testid": `${dataTestId}-menu`,
          onClick: (e) => e.stopPropagation(),
          className: "dropdown-panel tactile-menu rounded-[14px] overflow-hidden flex flex-col",
          children: [
            /* @__PURE__ */ jsx14("div", { className: "p-2.5 border-b border-border bg-secondary/60 shrink-0", children: /* @__PURE__ */ jsxs13("div", { className: "relative flex items-center", children: [
              /* @__PURE__ */ jsx14(Search, { className: "w-3.5 h-3.5 text-ink-muted absolute left-3 pointer-events-none" }),
              /* @__PURE__ */ jsx14(
                "input",
                {
                  ref: searchInputRef,
                  type: "text",
                  value: searchQuery,
                  onChange: (e) => setSearchQuery(e.target.value),
                  onKeyDown: handleInputKeyDown,
                  "data-testid": `${dataTestId}-search`,
                  placeholder: searchPlaceholder,
                  "aria-label": searchPlaceholder,
                  className: `w-full min-h-[40px] pl-8 pr-8 py-2 rounded-[10px] bg-surface border border-border text-xs text-ink placeholder:text-ink-muted focus:outline-none ${tone.focusRing}`
                }
              ),
              searchQuery && /* @__PURE__ */ jsx14(
                "button",
                {
                  type: "button",
                  onClick: () => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  },
                  "data-testid": `${dataTestId}-clear`,
                  "aria-label": "Hapus kata kunci pencarian",
                  className: "absolute right-2 p-1 rounded-full text-ink-muted hover:text-ink cursor-pointer",
                  children: /* @__PURE__ */ jsx14(X2, { className: "w-3.5 h-3.5" })
                }
              )
            ] }) }),
            /* @__PURE__ */ jsx14(
              "div",
              {
                role: "listbox",
                style: { maxHeight: `${Math.max(120, menuStyle.maxHeight - 58)}px` },
                className: "overflow-y-auto overscroll-contain p-1.5 space-y-1",
                children: filteredReasons.length === 0 ? /* @__PURE__ */ jsx14(
                  "div",
                  {
                    "data-testid": `${dataTestId}-empty`,
                    className: "px-3 py-5 text-center text-xs text-ink-muted",
                    children: emptyFilterMessage
                  }
                ) : filteredReasons.map((item, idx) => {
                  const isSelected = selectedReason?.id === item.id;
                  const isHighlighted = idx === highlightedIndex;
                  const metaLine = item.remark?.trim() || "";
                  return /* @__PURE__ */ jsxs13(
                    "button",
                    {
                      type: "button",
                      role: "option",
                      "aria-selected": isSelected,
                      "data-testid": `${dataTestId}-option-${item.id}`,
                      onMouseEnter: () => setHighlightedIndex(idx),
                      onClick: () => commitSelection(item),
                      className: `w-full min-h-[44px] px-3 py-2 rounded-[10px] border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${isSelected ? tone.optionSelected : isHighlighted ? "bg-hover border-border text-ink" : "border-transparent text-ink hover:bg-secondary/60"}`,
                      children: [
                        /* @__PURE__ */ jsxs13("div", { className: "min-w-0 flex-1", children: [
                          /* @__PURE__ */ jsx14("div", { className: "text-xs font-bold leading-snug break-words", children: item.reason }),
                          metaLine && /* @__PURE__ */ jsx14("div", { className: "text-[10.5px] opacity-80 truncate mt-0.5", children: metaLine })
                        ] }),
                        isSelected && /* @__PURE__ */ jsx14(Check, { className: `w-4 h-4 shrink-0 ${tone.checkIcon}` })
                      ]
                    },
                    item.id
                  );
                })
              }
            )
          ]
        }
      ),
      document.body
    )
  ] });
}

// src/components/installer/detail/WoStatusModalShell.tsx
import { AlertCircle as AlertCircle2, Clock, CloudOff, X as X3 } from "lucide-react";
import { Fragment as Fragment4, jsx as jsx15, jsxs as jsxs14 } from "react/jsx-runtime";
function WoStatusModalShell({
  open,
  titleId,
  title,
  subtitle,
  icon,
  submitting = false,
  isDirty = false,
  blockDismiss = false,
  onClose,
  footer,
  children
}) {
  return /* @__PURE__ */ jsx15(
    Modal,
    {
      open,
      onClose,
      titleId,
      title,
      subtitle,
      icon,
      size: "lg",
      isDirty,
      submitting,
      blockDismiss,
      footer,
      discardTitle: "Buang perubahan status WO?",
      discardDescription: "Perubahan yang belum disimpan akan hilang jika Anda menutup formulir ini sekarang.",
      children: /* @__PURE__ */ jsx15("div", { className: "space-y-4", children })
    }
  );
}
function WoStatusModalFooter({
  tone,
  submitting,
  hasQueuedReport,
  saveDisabled,
  saveIcon,
  saveDataTestId,
  onCancel,
  onSave
}) {
  const variant = tone === "emerald" ? "success" : "danger";
  return /* @__PURE__ */ jsxs14("div", { className: "w-full flex items-center gap-2.5", children: [
    /* @__PURE__ */ jsx15(
      Button,
      {
        type: "button",
        variant: "secondary",
        size: "lg",
        disabled: submitting,
        onClick: onCancel,
        className: "flex-1",
        children: "Batal"
      }
    ),
    /* @__PURE__ */ jsx15(
      Button,
      {
        type: "button",
        variant,
        size: "lg",
        loading: submitting,
        disabled: saveDisabled,
        onClick: onSave,
        "data-testid": saveDataTestId,
        leftIcon: hasQueuedReport ? /* @__PURE__ */ jsx15(Clock, { className: "w-4 h-4 shrink-0" }) : saveIcon,
        className: "flex-[1.5]",
        children: hasQueuedReport ? "Menunggu Sinkron" : "Simpan"
      }
    )
  ] });
}
function WoStatusModalErrorBanner({
  message,
  dataTestId,
  onDismiss
}) {
  return /* @__PURE__ */ jsxs14(
    "div",
    {
      role: "alert",
      "data-testid": dataTestId,
      className: "p-2.5 rounded-[12px] bg-status-cancel-bg border border-status-cancel-border text-status-cancel text-xs font-medium flex items-start gap-2",
      children: [
        /* @__PURE__ */ jsx15(AlertCircle2, { className: "w-4 h-4 shrink-0 mt-0.5" }),
        /* @__PURE__ */ jsx15("span", { className: "flex-1", children: message }),
        /* @__PURE__ */ jsx15(
          "button",
          {
            type: "button",
            onClick: onDismiss,
            "aria-label": "Tutup pesan error",
            className: "shrink-0 opacity-75 hover:opacity-100 cursor-pointer",
            children: /* @__PURE__ */ jsx15(X3, { className: "w-3.5 h-3.5" })
          }
        )
      ]
    }
  );
}
function WoStatusModalQueueNotices({
  hasQueuedReport,
  isOnline
}) {
  return /* @__PURE__ */ jsxs14(Fragment4, { children: [
    hasQueuedReport && /* @__PURE__ */ jsxs14("div", { className: "p-2.5 rounded-[12px] bg-secondary border border-lilac-soft text-primary text-xs font-semibold flex items-center gap-2", children: [
      /* @__PURE__ */ jsx15(Clock, { className: "w-4 h-4 shrink-0 text-primary" }),
      /* @__PURE__ */ jsx15("span", { children: "Laporan sudah berada di antrean sinkronisasi offline." })
    ] }),
    !isOnline && !hasQueuedReport && /* @__PURE__ */ jsxs14("div", { className: "p-2.5 rounded-[12px] bg-status-pending-bg border border-status-pending-border text-status-pending text-xs flex items-center gap-2", children: [
      /* @__PURE__ */ jsx15(CloudOff, { className: "w-4 h-4 shrink-0" }),
      /* @__PURE__ */ jsx15("span", { children: "Sedang offline: laporan akan masuk antrean IndexedDB dan dikirim otomatis saat online." })
    ] })
  ] });
}

// src/lib/supabase.ts
import { createClient } from "@supabase/supabase-js";
var supabaseUrl = define_import_meta_env_default.VITE_SUPABASE_URL?.trim() || "";
var supabaseAnonKey = define_import_meta_env_default.VITE_SUPABASE_ANON_KEY?.trim() || "";
var isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
var client = null;
function getSupabaseClient() {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true
      }
    });
  }
  return client;
}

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
  contractorsTable: "contractors",
  basecampsTable: "basecamps",
  leaderScopesTable: "leader_scopes",
  auditLogsTable: "audit_logs",
  settingsTable: "settings",
  attendanceTable: "attendance",
  leavesTable: "leaves",
  evidenceTable: "evidence",
  droplistsTable: "droplists",
  installerLocationsTable: "installer_locations",
  workOrdersTable: "work_orders",
  reportsTable: "reports",
  verificationsTable: "verifications",
  pendingVerificationWosView: "v_pending_verification_wos",
  messageReadsTable: "message_reads",
  notificationsTable: "notifications",
  storageBuckets: {
    evidence: "evidence",
    attendance: "attendance",
    chatAttachments: "chat-attachments"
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
    unreadCount: "get_unread_count",
    verificationSummary: "get_verification_summary"
  }
};
var isProfileSchemaReady = Boolean(SCHEMA_MAPPING.profilesTable);
var isWorkOrderSchemaReady = Boolean(SCHEMA_MAPPING.workOrdersTable);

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

// src/lib/importWo.ts
import * as XLSX from "xlsx";

// src/lib/reportResultKpi.ts
var REPORT_RESULT_VALUES = [
  "done",
  "pending",
  "cancel",
  "reschedule"
];
var REPORT_RESULT_SET = new Set(REPORT_RESULT_VALUES);

// src/lib/leaderOps.ts
function isWoCancelled(status) {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "cancelled" || normalized === "canceled" || normalized === "batal";
}
function isWoCompleted(status) {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "approved" || normalized === "selesai" || normalized === "done" || normalized === "verified";
}
function isWoWaitingVerification(status) {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "waiting_verification" || normalized === "menunggu verifikasi";
}

// src/lib/installerOps.ts
function isRevisionWorkOrder(order) {
  const statusLow = (order.status ?? "").trim().toLowerCase();
  const raw = order.raw ?? {};
  const revFlag = raw.is_revision === true || raw.revision === true || typeof raw.revision_count === "number" && raw.revision_count > 0;
  if (revFlag) return true;
  return statusLow.includes("revis") || statusLow === "rejected" || statusLow === "need_revision" || statusLow === "returned";
}
var signedUrlCache = /* @__PURE__ */ new Map();
async function getEvidenceSignedUrl(storagePath) {
  if (!storagePath) return null;
  if (/^https?:\/\//i.test(storagePath) || storagePath.startsWith("blob:")) return storagePath;
  const cached = signedUrlCache.get(storagePath);
  if (cached && cached.expiresAt > Date.now() + 3e4) {
    return cached.url;
  }
  if (!isSupabaseConfigured) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from(SCHEMA_MAPPING.storageBuckets.evidence).createSignedUrl(storagePath, 3600);
  if (error || !data?.signedUrl) {
    return null;
  }
  signedUrlCache.set(storagePath, {
    url: data.signedUrl,
    expiresAt: Date.now() + 3500 * 1e3
  });
  return data.signedUrl;
}

// src/components/installer/detail/woDetailUtils.ts
function isWorkOrderLocked(order) {
  return isWoCompleted(order.status) || isWoCancelled(order.status) || isWoWaitingVerification(order.status);
}
function getWoStatusMeta(order) {
  const revision = isRevisionWorkOrder(order);
  const locked = isWorkOrderLocked(order);
  const rawLabel = (order.status || "Menunggu").trim();
  const resolved = resolveStatusBadge(rawLabel);
  if (isWoCompleted(order.status)) {
    return {
      label: resolved.label,
      variant: "neon-success",
      showDot: false,
      className: "neon-badge neon-badge-default neon-success",
      locked,
      revision
    };
  }
  if (isWoCancelled(order.status)) {
    return {
      label: resolved.label,
      variant: "neon-danger",
      showDot: false,
      className: "neon-badge neon-badge-default neon-danger",
      locked,
      revision
    };
  }
  if (isWoWaitingVerification(order.status)) {
    return {
      label: resolved.label,
      variant: "neon-warning",
      showDot: true,
      className: "neon-badge neon-badge-default neon-warning",
      locked,
      revision
    };
  }
  if (revision) {
    return {
      label: resolved.label,
      variant: "neon-revision",
      showDot: true,
      className: "neon-badge neon-badge-default neon-revision",
      locked,
      revision
    };
  }
  return {
    label: resolved.label,
    variant: resolved.variant,
    showDot: resolved.showDot,
    className: `neon-badge neon-badge-default ${resolved.variant}`,
    locked,
    revision
  };
}
function getUnsuccessResults(_hasCheckin) {
  return ["pending", "reschedule", "cancel"];
}
function getEntryTimestampMs(entry) {
  const raw = entry.source === "queue" ? entry.item : entry.record;
  const capturedIso = raw?.meta && typeof raw.meta.captured_at_iso === "string" ? raw.meta.captured_at_iso : raw?.createdAt;
  if (!capturedIso) return 0;
  const ms = Date.parse(capturedIso);
  return Number.isFinite(ms) ? ms : 0;
}
function getLatestCheckinEntry(entries) {
  if (entries.length === 0) return null;
  let latest = entries[0];
  let latestMs = getEntryTimestampMs(latest);
  for (let i = 1; i < entries.length; i += 1) {
    const candidate = entries[i];
    const candidateMs = getEntryTimestampMs(candidate);
    if (candidateMs > latestMs || candidateMs === latestMs && candidate.source === "queue" && latest.source !== "queue") {
      latest = candidate;
      latestMs = candidateMs;
    }
  }
  return latest;
}
function getMissingMandatoryPhotos(params) {
  const missing = [];
  if (!params.hasCheckin) missing.push("Foto Rumah");
  if (!params.hasFatPole) missing.push("FAT Pole");
  if (!params.hasFatAttenuation) missing.push("Redaman FAT");
  return missing;
}
function validateReportSubmission(params) {
  const errs = [];
  if (!params.result) {
    return ["Pilih hasil laporan (Complete / Pending / Reschedule / Cancel)."];
  }
  if (!params.hasCheckin) errs.push("Check-in (foto rumah)");
  if (!params.hasFatPole) errs.push("FAT Pole");
  if (!params.hasFatAttenuation) errs.push("Redaman FAT");
  if (params.result === "reschedule" && !params.rescheduleDate.trim()) {
    errs.push("Tanggal jadwal ulang wajib diisi untuk hasil Reschedule.");
  }
  if (!params.note.trim()) {
    errs.push("Catatan laporan wajib diisi.");
  }
  return errs;
}

// src/components/installer/detail/WoCompletedModal.tsx
import { jsx as jsx16, jsxs as jsxs15 } from "react/jsx-runtime";
function WoCompletedModal({
  open,
  order,
  draft,
  hasCheckin,
  hasFatPole,
  hasFatAttenuation,
  mandatoryFilled,
  mandatoryTotal,
  totalFilled,
  totalSlots,
  locked,
  hasQueuedReport,
  isOnline,
  submitting,
  droplists,
  filteredDroplists,
  droplistFromCache,
  selectedReason = null,
  feedback = null,
  onUpdateDraft,
  onGoToPhotos,
  onSubmit,
  onClose
}) {
  const [formError, setFormError] = useState10(null);
  const [dismissedFeedbackText, setDismissedFeedbackText] = useState10(null);
  const [hasUserEdited, setHasUserEdited] = useState10(false);
  const prevOpenRef = useRef10(false);
  const prevOrderIdRef = useRef10(order.id);
  const activeReasons = useMemo2(() => {
    const source = droplists && droplists.length > 0 ? droplists : filteredDroplists;
    return source.filter(
      (item) => item && item.active && String(item.result || "").trim().toLowerCase() === "done"
    );
  }, [droplists, filteredDroplists]);
  const effectiveSelectedReason = useMemo2(() => {
    if (activeReasons.length === 0) return null;
    if (draft.reasonId) {
      const match = activeReasons.find((r) => r.id === draft.reasonId);
      if (match) return match;
    }
    if (selectedReason && selectedReason.active && String(selectedReason.result || "").trim().toLowerCase() === "done") {
      const match = activeReasons.find((r) => r.id === selectedReason.id);
      if (match) return match;
    }
    return null;
  }, [activeReasons, draft.reasonId, selectedReason]);
  const remarkTemplates = useMemo2(() => {
    const raw = effectiveSelectedReason?.remark?.trim();
    if (!raw) return [];
    return [raw];
  }, [effectiveSelectedReason]);
  useEffect8(() => {
    const justOpened = open && !prevOpenRef.current;
    const orderChanged = order.id !== prevOrderIdRef.current;
    if (justOpened || open && orderChanged) {
      setFormError(null);
      setDismissedFeedbackText(null);
      setHasUserEdited(false);
    }
    prevOpenRef.current = open;
    prevOrderIdRef.current = order.id;
  }, [open, order.id]);
  useEffect8(() => {
    if (!open || locked || hasQueuedReport) return;
    if (activeReasons.length === 1 && draft.reasonId !== activeReasons[0].id) {
      onUpdateDraft({ result: "done", reasonId: activeReasons[0].id, rescheduleDate: "" });
    }
  }, [open, locked, hasQueuedReport, activeReasons, draft.reasonId, onUpdateDraft]);
  useEffect8(() => {
    if (feedback?.type === "error" && feedback.text !== dismissedFeedbackText) {
      setDismissedFeedbackText(null);
    }
  }, [feedback, dismissedFeedbackText]);
  if (!open) return null;
  const isMandatoryEvidenceReady = hasCheckin && hasFatPole && hasFatAttenuation && mandatoryFilled >= mandatoryTotal;
  const mandatoryItems = [
    { label: "Foto Rumah", ok: hasCheckin },
    { label: "FAT Pole", ok: hasFatPole },
    { label: "Redaman FAT", ok: hasFatAttenuation }
  ];
  const handleSave = () => {
    if (locked || submitting || hasQueuedReport) return;
    if (activeReasons.length === 0) {
      setFormError(
        "Belum ada opsi Level 2 Reason WO aktif di bawah status Completed. Hubungi Superadmin."
      );
      return;
    }
    if (!effectiveSelectedReason) {
      setFormError("Pilih status penyelesaian / Reason WO (Level 2) terlebih dahulu.");
      return;
    }
    if (!draft.note.trim()) {
      setFormError("Remarks wajib diisi sebelum menyimpan penyelesaian Work Order.");
      return;
    }
    const validationErrs = validateReportSubmission({
      result: "done",
      hasCheckin,
      hasFatPole,
      hasFatAttenuation,
      rescheduleDate: "",
      note: draft.note
    });
    if (validationErrs.length > 0) {
      const missingPhotos = validationErrs.filter((e) => e !== "Catatan laporan wajib diisi.");
      if (missingPhotos.length > 0) {
        setFormError(
          `Foto bukti wajib belum lengkap (${mandatoryFilled}/${mandatoryTotal}). Lengkapi: ${missingPhotos.join(", ")} terlebih dahulu.`
        );
        return;
      }
      setFormError(validationErrs[0]);
      return;
    }
    setFormError(null);
    onSubmit({
      result: "done",
      reasonId: effectiveSelectedReason.id,
      rescheduleDate: "",
      note: draft.note.trim()
    });
  };
  const externalError = feedback && feedback.type === "error" && feedback.text !== dismissedFeedbackText ? feedback.text : null;
  const visibleError = formError || externalError;
  const dismissError = () => {
    if (formError) {
      setFormError(null);
    } else if (externalError) {
      setDismissedFeedbackText(externalError);
    }
  };
  const saveDisabled = locked || submitting || hasQueuedReport || activeReasons.length === 0;
  return /* @__PURE__ */ jsxs15(
    WoStatusModalShell,
    {
      open,
      titleId: "modal-completed-title",
      title: "STATUS WO COMPLETED",
      subtitle: `WO ${order.ticketCode || order.id} \u2022 ${order.customerName || "\u2014"}`,
      icon: /* @__PURE__ */ jsx16(CheckCircle22, { className: "w-4 h-4 text-status-done" }),
      submitting,
      isDirty: hasUserEdited && !locked && !hasQueuedReport,
      onClose,
      footer: /* @__PURE__ */ jsx16(
        WoStatusModalFooter,
        {
          tone: "emerald",
          submitting,
          hasQueuedReport,
          saveDisabled,
          saveIcon: /* @__PURE__ */ jsx16(ClipboardCheck, { className: "w-4 h-4" }),
          saveDataTestId: "completed-modal-save-btn",
          onCancel: onClose,
          onSave: handleSave
        }
      ),
      children: [
        /* @__PURE__ */ jsxs15("div", { className: "space-y-2.5 px-3 py-2.5 rounded-[14px] bg-surface border border-border text-[11px] font-mono", children: [
          /* @__PURE__ */ jsxs15("div", { className: "flex items-center justify-between gap-2 flex-wrap", children: [
            /* @__PURE__ */ jsx16("span", { className: "font-bold text-ink-secondary", children: "Syarat Foto Completed" }),
            /* @__PURE__ */ jsxs15("div", { className: "flex items-center gap-1.5 flex-wrap tabular-nums", children: [
              /* @__PURE__ */ jsxs15(
                Badge,
                {
                  tone: isMandatoryEvidenceReady ? "done" : "cancel",
                  "data-testid": "completed-mandatory-photo-counter",
                  children: [
                    "Wajib ",
                    mandatoryFilled,
                    "/",
                    mandatoryTotal
                  ]
                }
              ),
              /* @__PURE__ */ jsxs15(Badge, { tone: "neutral", "data-testid": "completed-total-photo-counter", children: [
                "Total ",
                totalFilled,
                "/",
                totalSlots
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsx16("div", { className: "flex items-center gap-1.5 flex-wrap font-sans", children: mandatoryItems.map((item) => /* @__PURE__ */ jsxs15(
            "span",
            {
              className: `inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] border text-[10.5px] font-semibold ${item.ok ? "bg-status-done-bg text-status-done border-status-done-border" : "bg-surface text-status-cancel border-status-cancel-border"}`,
              children: [
                /* @__PURE__ */ jsx16(
                  "span",
                  {
                    "aria-hidden": "true",
                    className: `w-1.5 h-1.5 rounded-full ${item.ok ? "bg-status-done" : "bg-status-cancel"}`
                  }
                ),
                /* @__PURE__ */ jsx16("span", { children: item.label })
              ]
            },
            item.label
          )) })
        ] }),
        !isMandatoryEvidenceReady && /* @__PURE__ */ jsxs15(
          "div",
          {
            "data-testid": "completed-photo-requirement-warning",
            className: "p-3 rounded-[14px] bg-status-pending-bg border border-status-pending-border flex items-center justify-between gap-2.5 text-xs text-status-pending",
            children: [
              /* @__PURE__ */ jsxs15("div", { className: "flex items-start gap-2 min-w-0", children: [
                /* @__PURE__ */ jsx16(Camera, { className: "w-4 h-4 shrink-0 mt-0.5" }),
                /* @__PURE__ */ jsxs15("div", { className: "min-w-0 space-y-0.5", children: [
                  /* @__PURE__ */ jsx16("div", { className: "font-bold", children: "Foto Bukti Wajib Belum Lengkap" }),
                  /* @__PURE__ */ jsxs15("div", { className: "text-[11px] leading-snug", children: [
                    "Foto bukti wajib masih",
                    " ",
                    /* @__PURE__ */ jsxs15("strong", { children: [
                      mandatoryFilled,
                      "/",
                      mandatoryTotal
                    ] }),
                    ". Lengkapi Foto Rumah, FAT Pole, dan Redaman FAT sebelum menyimpan."
                  ] })
                ] })
              ] }),
              /* @__PURE__ */ jsx16(
                Button,
                {
                  type: "button",
                  variant: "warning",
                  size: "sm",
                  disabled: submitting,
                  onClick: onGoToPhotos,
                  className: "shrink-0",
                  children: "Lengkapi Foto"
                }
              )
            ]
          }
        ),
        /* @__PURE__ */ jsxs15("div", { className: "rounded-[14px] bg-status-done-bg border border-status-done-border px-3.5 py-2.5 flex items-center justify-between gap-2", children: [
          /* @__PURE__ */ jsxs15("div", { className: "min-w-0", children: [
            /* @__PURE__ */ jsx16("span", { className: "font-mono text-[10px] font-bold uppercase tracking-wider text-status-done block", children: "Level 1 \xB7 Status WO" }),
            /* @__PURE__ */ jsx16("span", { className: "font-display text-sm font-extrabold text-status-done", children: "Completed" })
          ] }),
          /* @__PURE__ */ jsxs15(Badge, { tone: "done", className: "bg-surface shrink-0", children: [
            activeReasons.length,
            " Opsi"
          ] })
        ] }),
        /* @__PURE__ */ jsxs15("div", { className: "space-y-2", children: [
          /* @__PURE__ */ jsxs15("label", { className: "block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary", children: [
            "Level 2 \xB7 Reason WO *",
            droplistFromCache ? " (cache offline)" : ""
          ] }),
          activeReasons.length === 0 ? /* @__PURE__ */ jsx16(
            "div",
            {
              "data-testid": "completed-reason-empty-warning",
              className: "p-3 rounded-[14px] bg-status-pending-bg border border-status-pending-border text-xs text-status-pending",
              children: "Belum ada opsi Level 2 Reason WO aktif di bawah status Completed. Hubungi Superadmin."
            }
          ) : /* @__PURE__ */ jsx16(
            SearchableReasonDropdown,
            {
              reasons: activeReasons,
              selectedReasonId: effectiveSelectedReason?.id || "",
              selectedReasonName: effectiveSelectedReason?.reason,
              accentTone: "emerald",
              disabled: locked || submitting || hasQueuedReport,
              placeholder: "-- Pilih Hasil Penyelesaian (Level 2) --",
              searchPlaceholder: "Cari alasan atau kategori pekerjaan...",
              dataTestId: "completed-reason-dropdown",
              onSelectReason: (reason) => {
                onUpdateDraft({
                  result: "done",
                  reasonId: reason.id,
                  rescheduleDate: ""
                });
                setHasUserEdited(true);
                setFormError(null);
              }
            }
          )
        ] }),
        remarkTemplates.length > 0 && /* @__PURE__ */ jsxs15("div", { className: "space-y-1.5", children: [
          /* @__PURE__ */ jsx16("span", { className: "block text-[10px] font-mono uppercase tracking-wider font-bold text-ink-muted", children: "Template Catatan Cepat" }),
          /* @__PURE__ */ jsx16("div", { className: "flex flex-wrap gap-1.5", children: remarkTemplates.map((tpl, idx) => /* @__PURE__ */ jsx16(
            "button",
            {
              type: "button",
              disabled: locked || submitting || hasQueuedReport,
              "data-testid": "completed-remark-template-chip",
              onClick: () => {
                onUpdateDraft({ note: tpl });
                setHasUserEdited(true);
                setFormError(null);
              },
              className: "min-h-[38px] px-2.5 py-1.5 rounded-[10px] border border-status-done-border bg-status-done-bg/65 hover:bg-status-done-bg text-status-done text-[11px] font-semibold text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors",
              children: tpl
            },
            `${tpl}-${idx}`
          )) })
        ] }),
        /* @__PURE__ */ jsxs15("div", { className: "space-y-1.5", children: [
          /* @__PURE__ */ jsxs15("div", { className: "flex items-center justify-between gap-2", children: [
            /* @__PURE__ */ jsx16(
              "label",
              {
                htmlFor: "completed-remarks-input",
                className: "block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary",
                children: "Remarks *"
              }
            ),
            /* @__PURE__ */ jsxs15("span", { className: "font-mono text-[10px] text-ink-muted tabular-nums", children: [
              draft.note.trim().length,
              " karakter"
            ] })
          ] }),
          /* @__PURE__ */ jsx16(
            "textarea",
            {
              id: "completed-remarks-input",
              rows: 3,
              value: draft.note,
              disabled: locked || submitting || hasQueuedReport,
              onChange: (e) => {
                onUpdateDraft({ note: e.target.value });
                setHasUserEdited(true);
                if (formError) setFormError(null);
              },
              placeholder: "Masukkan keterangan tambahan hasil pekerjaan...",
              className: "w-full px-3 py-2.5 rounded-[10px] bg-surface border border-border text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-status-done resize-none disabled:opacity-60"
            }
          )
        ] }),
        /* @__PURE__ */ jsx16(WoStatusModalQueueNotices, { hasQueuedReport, isOnline }),
        visibleError && /* @__PURE__ */ jsx16(
          WoStatusModalErrorBanner,
          {
            message: visibleError,
            dataTestId: "completed-form-error",
            onDismiss: dismissError
          }
        )
      ]
    }
  );
}

// src/components/installer/detail/WoUnsuccessModal.tsx
import { useEffect as useEffect10, useMemo as useMemo3, useRef as useRef11, useState as useState12 } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Camera as Camera2,
  CheckCircle2 as CheckCircle23,
  Clock as Clock2,
  Gauge,
  Radio,
  XCircle
} from "lucide-react";

// src/components/installer/SignedEvidenceImage.tsx
import { useEffect as useEffect9, useState as useState11 } from "react";
import { ImageOff } from "lucide-react";
import { jsx as jsx17, jsxs as jsxs16 } from "react/jsx-runtime";
function SignedEvidenceImage({
  storagePath,
  blob,
  alt,
  className = "w-full h-36 object-cover"
}) {
  const [src, setSrc] = useState11(null);
  const [loading, setLoading] = useState11(true);
  const [failed, setFailed] = useState11(false);
  useEffect9(() => {
    let active = true;
    let objectUrl = null;
    setFailed(false);
    if (blob) {
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
      setLoading(false);
      return () => {
        active = false;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }
    if (!storagePath) {
      setSrc(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    void getEvidenceSignedUrl(storagePath).then((url) => {
      if (!active) return;
      if (url) {
        setSrc(url);
      } else {
        setFailed(true);
      }
      setLoading(false);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [blob, storagePath]);
  if (loading) {
    return /* @__PURE__ */ jsx17("div", { className: `${className} bg-hover flex items-center justify-center text-[12px] text-ink-muted`, children: "Memuat foto..." });
  }
  if (failed || !src) {
    return /* @__PURE__ */ jsxs16("div", { className: `${className} bg-hover flex flex-col items-center justify-center gap-1 text-ink-muted text-[12px]`, children: [
      /* @__PURE__ */ jsx17(ImageOff, { className: "w-4 h-4", strokeWidth: 1.75 }),
      /* @__PURE__ */ jsx17("span", { children: "Foto belum tersedia" })
    ] });
  }
  return /* @__PURE__ */ jsx17(
    "img",
    {
      src,
      alt,
      referrerPolicy: "no-referrer",
      onError: () => setFailed(true),
      className
    }
  );
}

// src/components/installer/detail/WoUnsuccessModal.tsx
import { jsx as jsx18, jsxs as jsxs17 } from "react/jsx-runtime";
var UNSUCCESS_CATEGORY_META = {
  pending: {
    title: "Pending",
    description: "Pekerjaan tertunda atau terkendala di lapangan (termasuk kendala teknis, akses lokasi, atau material).",
    cardSelected: "bg-status-pending-bg border-status-pending text-status-pending shadow-[0_2px_10px_-2px_rgba(180,83,9,0.2)]",
    cardIdle: "bg-surface border-border text-ink hover:border-status-pending-border",
    iconSelected: "bg-status-pending text-white",
    iconIdle: "bg-status-pending-bg text-status-pending",
    radioSelected: "bg-status-pending border-status-pending text-white",
    badge: "bg-status-pending-bg text-status-pending border-status-pending-border",
    focusRing: "focus:ring-status-pending",
    dot: "bg-status-pending",
    dropdownTone: "amber"
  },
  reschedule: {
    title: "Reschedule",
    description: "Kunjungan perlu dijadwalkan ulang sesuai ketersediaan pelanggan atau kondisi teknis.",
    cardSelected: "bg-status-info-bg border-status-info text-status-info shadow-[0_2px_10px_-2px_rgba(37,99,235,0.22)]",
    cardIdle: "bg-surface border-border text-ink hover:border-status-info-border",
    iconSelected: "bg-status-info text-white",
    iconIdle: "bg-status-info-bg text-status-info",
    radioSelected: "bg-status-info border-status-info text-white",
    badge: "bg-status-info-bg text-status-info border-status-info-border",
    focusRing: "focus:ring-status-info",
    dot: "bg-status-info",
    dropdownTone: "blue"
  },
  cancel: {
    title: "Cancel",
    description: "Pekerjaan dibatalkan di lapangan berdasarkan permintaan pelanggan atau validasi kondisi lokasi.",
    cardSelected: "bg-status-cancel-bg border-status-cancel text-status-cancel shadow-[0_2px_10px_-2px_rgba(186,26,26,0.2)]",
    cardIdle: "bg-surface border-border text-ink hover:border-status-cancel-border",
    iconSelected: "bg-status-cancel text-white",
    iconIdle: "bg-status-cancel-bg text-status-cancel",
    radioSelected: "bg-status-cancel border-status-cancel text-white",
    badge: "bg-status-cancel-bg text-status-cancel border-status-cancel-border",
    focusRing: "focus:ring-status-cancel",
    dot: "bg-status-cancel",
    dropdownTone: "red"
  }
};
function renderCategoryIcon(key) {
  if (key === "pending") return /* @__PURE__ */ jsx18(Clock2, { className: "w-4 h-4" });
  if (key === "reschedule") return /* @__PURE__ */ jsx18(CalendarClock, { className: "w-4 h-4" });
  return /* @__PURE__ */ jsx18(XCircle, { className: "w-4 h-4" });
}
function WoUnsuccessModal({
  open,
  order,
  draft,
  hasCheckin,
  hasFatPole,
  hasFatAttenuation,
  checkinEntries = [],
  fatPoleEntries = [],
  fatAttenuationEntries = [],
  locked,
  hasQueuedReport,
  isOnline,
  submitting,
  cameraOpen = false,
  droplists,
  filteredDroplists,
  droplistFromCache,
  selectedReason = null,
  feedback = null,
  onUpdateDraft,
  onOpenCheckinCamera,
  onOpenCameraSlot,
  onSubmit,
  onClose
}) {
  const [selectedCategoryKey, setSelectedCategoryKey] = useState12(null);
  const [selectedReasonId, setSelectedReasonId] = useState12("");
  const [formError, setFormError] = useState12(null);
  const [dismissedFeedbackText, setDismissedFeedbackText] = useState12(null);
  const [hasUserEdited, setHasUserEdited] = useState12(false);
  const prevOpenRef = useRef11(false);
  const prevOrderIdRef = useRef11(order.id);
  useEffect10(() => {
    const justOpened = open && !prevOpenRef.current;
    const orderChanged = order.id !== prevOrderIdRef.current;
    if (justOpened || open && orderChanged) {
      setSelectedCategoryKey(null);
      setSelectedReasonId("");
      setFormError(null);
      setDismissedFeedbackText(null);
      setHasUserEdited(false);
    }
    prevOpenRef.current = open;
    prevOrderIdRef.current = order.id;
  }, [open, order.id]);
  useEffect10(() => {
    if (feedback?.type === "error" && feedback.text !== dismissedFeedbackText) {
      setDismissedFeedbackText(null);
    }
  }, [feedback, dismissedFeedbackText]);
  const categoryKeys = useMemo3(() => getUnsuccessResults(hasCheckin), [hasCheckin]);
  const reasonsByCategory = useMemo3(() => {
    const source = droplists && droplists.length > 0 ? droplists : filteredDroplists;
    const grouped = {
      pending: [],
      reschedule: [],
      cancel: []
    };
    for (const item of source) {
      if (!item || !item.active) continue;
      const key = String(item.result || "").trim().toLowerCase();
      if (key === "pending" || key === "reschedule" || key === "cancel") {
        grouped[key].push(item);
      }
    }
    return grouped;
  }, [droplists, filteredDroplists]);
  const activeCategoryMeta = selectedCategoryKey ? UNSUCCESS_CATEGORY_META[selectedCategoryKey] : null;
  const activeReasons = selectedCategoryKey ? reasonsByCategory[selectedCategoryKey] : [];
  const effectiveSelectedReason = useMemo3(() => {
    if (!selectedCategoryKey || activeReasons.length === 0) return null;
    if (selectedReasonId) {
      const found = activeReasons.find((r) => r.id === selectedReasonId);
      if (found) return found;
    }
    if (selectedReason && selectedReason.active && String(selectedReason.result || "").trim().toLowerCase() === selectedCategoryKey) {
      return selectedReason;
    }
    return null;
  }, [selectedCategoryKey, activeReasons, selectedReasonId, selectedReason]);
  if (!open) return null;
  const latestCheckin = getLatestCheckinEntry(checkinEntries);
  const latestFatPole = getLatestCheckinEntry(fatPoleEntries);
  const latestFatAttenuation = getLatestCheckinEntry(fatAttenuationEntries);
  const effectiveHasCheckin = Boolean(hasCheckin);
  const effectiveHasFatPole = Boolean(hasFatPole || fatPoleEntries.length > 0);
  const effectiveHasFatAttenuation = Boolean(hasFatAttenuation || fatAttenuationEntries.length > 0);
  const missingPhotos = getMissingMandatoryPhotos({
    hasCheckin: effectiveHasCheckin,
    hasFatPole: effectiveHasFatPole,
    hasFatAttenuation: effectiveHasFatAttenuation
  });
  const mandatoryFilled = 3 - missingPhotos.length;
  const allPhotosReady = missingPhotos.length === 0;
  const openSlotCamera = (slot, title) => {
    if (slot === "customer_house") {
      if (onOpenCameraSlot) {
        onOpenCameraSlot(slot, title);
      } else {
        onOpenCheckinCamera?.();
      }
      return;
    }
    onOpenCameraSlot?.(slot, title);
  };
  const canCaptureSlot = (slot) => {
    if (locked || hasQueuedReport || submitting) return false;
    if (slot === "customer_house") return Boolean(onOpenCameraSlot || onOpenCheckinCamera);
    return Boolean(onOpenCameraSlot);
  };
  const handleChooseCategory = (key) => {
    if (locked || submitting) return;
    setFormError(null);
    setSelectedCategoryKey(key);
    const list = reasonsByCategory[key];
    const autoReasonId = list.length === 1 ? list[0].id : "";
    setSelectedReasonId(autoReasonId);
    onUpdateDraft({
      result: key,
      reasonId: autoReasonId,
      rescheduleDate: key === "reschedule" ? draft.rescheduleDate : ""
    });
  };
  const handleSave = () => {
    if (locked || submitting || hasQueuedReport) return;
    if (!effectiveHasCheckin) {
      setFormError("Check-in wajib dikonfirmasi oleh server terlebih dahulu sebelum mengirim laporan.");
      return;
    }
    if (!selectedCategoryKey || !activeCategoryMeta) {
      setFormError("Pilih kategori Unsuccess terlebih dahulu (Pending, Reschedule, atau Cancel).");
      return;
    }
    if (!allPhotosReady) {
      setFormError(
        `Foto bukti wajib belum lengkap (${mandatoryFilled}/3). Lengkapi: ${missingPhotos.join(", ")}.`
      );
      return;
    }
    if (activeReasons.length === 0) {
      setFormError(
        `Status WO "${activeCategoryMeta.title}" belum memiliki Reason WO aktif di Setting Droplist.`
      );
      return;
    }
    if (!effectiveSelectedReason) {
      setFormError(`Pilih alasan (Reason WO) untuk status ${activeCategoryMeta.title}.`);
      return;
    }
    if (selectedCategoryKey === "reschedule" && !draft.rescheduleDate.trim()) {
      setFormError("Tanggal jadwal ulang wajib diisi untuk status Reschedule.");
      return;
    }
    if (!draft.note.trim()) {
      setFormError("Remarks wajib diisi untuk menjelaskan penyebab atau kondisi pekerjaan.");
      return;
    }
    setFormError(null);
    onSubmit({
      result: selectedCategoryKey,
      reasonId: effectiveSelectedReason.id,
      rescheduleDate: selectedCategoryKey === "reschedule" ? draft.rescheduleDate.trim() : "",
      note: draft.note.trim()
    });
  };
  const externalError = feedback && feedback.type === "error" && feedback.text !== dismissedFeedbackText ? feedback.text : null;
  const visibleError = formError || externalError;
  const dismissError = () => {
    if (formError) {
      setFormError(null);
    } else if (externalError) {
      setDismissedFeedbackText(externalError);
    }
  };
  const saveDisabled = locked || submitting || hasQueuedReport || !effectiveHasCheckin || !selectedCategoryKey || !allPhotosReady;
  const isDirty = Boolean((selectedCategoryKey || selectedReasonId || hasUserEdited) && !locked && !hasQueuedReport);
  const photoRows = [
    {
      slot: "customer_house",
      cameraTitle: "Check-In Foto Rumah",
      label: "Foto Rumah",
      done: effectiveHasCheckin,
      entry: latestCheckin,
      icon: Camera2,
      testId: "unsuccess-photo-row-customer_house"
    },
    {
      slot: "fat_pole",
      cameraTitle: "FAT Pole",
      label: "FAT Pole",
      done: effectiveHasFatPole,
      entry: latestFatPole,
      icon: Radio,
      testId: "unsuccess-photo-row-fat_pole"
    },
    {
      slot: "fat_attenuation",
      cameraTitle: "Redaman FAT",
      label: "Redaman FAT",
      done: effectiveHasFatAttenuation,
      entry: latestFatAttenuation,
      icon: Gauge,
      testId: "unsuccess-photo-row-fat_attenuation"
    }
  ];
  return /* @__PURE__ */ jsxs17(
    WoStatusModalShell,
    {
      open,
      titleId: "modal-unsuccess-title",
      title: "STATUS WO UNSUCCESS",
      subtitle: `WO ${order.ticketCode || order.id} \u2022 ${order.customerName || "\u2014"}`,
      icon: /* @__PURE__ */ jsx18(AlertTriangle, { className: "w-4 h-4 text-status-cancel" }),
      submitting,
      isDirty,
      blockDismiss: cameraOpen,
      onClose,
      footer: /* @__PURE__ */ jsxs17("div", { className: "w-full space-y-2", children: [
        !allPhotosReady && !hasQueuedReport && /* @__PURE__ */ jsxs17(
          "p",
          {
            "data-testid": "unsuccess-missing-photos-hint",
            className: "text-[11px] font-semibold text-status-cancel text-center leading-snug",
            children: [
              "Foto kurang (",
              mandatoryFilled,
              "/3): ",
              missingPhotos.join(", ")
            ]
          }
        ),
        /* @__PURE__ */ jsx18(
          WoStatusModalFooter,
          {
            tone: "danger",
            submitting,
            hasQueuedReport,
            saveDisabled,
            saveIcon: /* @__PURE__ */ jsx18(AlertTriangle, { className: "w-4 h-4" }),
            saveDataTestId: "unsuccess-modal-save-btn",
            onCancel: onClose,
            onSave: handleSave
          }
        )
      ] }),
      children: [
        /* @__PURE__ */ jsxs17("div", { className: "space-y-2.5", children: [
          /* @__PURE__ */ jsxs17("div", { className: "flex items-center justify-between gap-2 px-3 py-2 rounded-[14px] bg-surface border border-border text-[11px] font-mono", children: [
            /* @__PURE__ */ jsx18("span", { className: "font-bold text-ink-secondary", children: "Syarat Foto Unsuccess" }),
            /* @__PURE__ */ jsxs17(
              Badge,
              {
                tone: allPhotosReady ? "done" : "cancel",
                "data-testid": "unsuccess-mandatory-photo-counter",
                children: [
                  "Wajib ",
                  mandatoryFilled,
                  "/3"
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsx18("div", { className: "space-y-2", children: photoRows.map((row) => {
            const Icon = row.icon;
            const isQueued = row.entry?.source === "queue";
            const queueStatus = row.entry?.source === "queue" ? row.entry.item.status : null;
            const statusLabel = isQueued ? queueStatus === "uploading" ? "Mengunggah\u2026" : queueStatus === "error" ? "Gagal" : "Menunggu" : row.done ? "Berhasil" : "Belum";
            const statusToneClass = isQueued ? queueStatus === "uploading" ? "text-primary" : queueStatus === "error" ? "text-status-cancel" : "text-status-pending" : row.done ? "text-status-done" : "text-status-cancel";
            const rowBorderClass = isQueued ? queueStatus === "error" ? "border-status-cancel-border bg-status-cancel-bg/45" : "border-status-pending-border bg-status-pending-bg/45" : row.done ? "border-status-done-border bg-status-done-bg/35" : "border-border bg-surface";
            const canTake = canCaptureSlot(row.slot);
            return /* @__PURE__ */ jsxs17(
              "div",
              {
                "data-testid": row.testId,
                className: `rounded-[14px] border px-2.5 py-2 flex items-center justify-between gap-2.5 ${rowBorderClass}`,
                children: [
                  /* @__PURE__ */ jsxs17("div", { className: "flex items-center gap-2.5 min-w-0", children: [
                    row.entry ? /* @__PURE__ */ jsx18("div", { className: "w-11 h-11 rounded-[10px] overflow-hidden border border-border shrink-0 bg-secondary", children: row.entry.source === "queue" ? /* @__PURE__ */ jsx18(
                      SignedEvidenceImage,
                      {
                        blob: row.entry.item.blob,
                        alt: `Foto ${row.label} (antrean offline)`,
                        className: "w-full h-full object-cover"
                      }
                    ) : /* @__PURE__ */ jsx18(
                      SignedEvidenceImage,
                      {
                        storagePath: row.entry.record.storagePath,
                        alt: `Foto ${row.label}`,
                        className: "w-full h-full object-cover"
                      }
                    ) }) : /* @__PURE__ */ jsx18("div", { className: "w-11 h-11 rounded-[10px] border border-dashed border-status-cancel-border bg-status-cancel-bg/50 text-status-cancel flex items-center justify-center shrink-0", children: /* @__PURE__ */ jsx18(Icon, { className: "w-4.5 h-4.5", strokeWidth: 1.85 }) }),
                    /* @__PURE__ */ jsxs17("div", { className: "min-w-0 space-y-0.5", children: [
                      /* @__PURE__ */ jsx18("p", { className: "text-[12.5px] font-bold text-ink truncate leading-tight", children: row.label }),
                      /* @__PURE__ */ jsx18("p", { className: `text-[11px] font-semibold leading-tight ${statusToneClass}`, children: statusLabel })
                    ] })
                  ] }),
                  !locked && !hasQueuedReport && /* @__PURE__ */ jsx18(
                    Button,
                    {
                      type: "button",
                      variant: row.done ? "secondary" : "warning",
                      size: "sm",
                      disabled: !canTake,
                      "aria-label": `${row.done ? "Ambil Ulang" : "Ambil Foto"} ${row.label}`,
                      "data-testid": `unsuccess-photo-btn-${row.slot}`,
                      onClick: () => openSlotCamera(row.slot, row.cameraTitle),
                      leftIcon: /* @__PURE__ */ jsx18(Camera2, { className: "w-3.5 h-3.5 shrink-0" }),
                      className: "shrink-0 whitespace-nowrap",
                      children: row.done ? "Ambil Ulang" : "Ambil Foto"
                    }
                  )
                ]
              },
              row.slot
            );
          }) })
        ] }),
        /* @__PURE__ */ jsxs17("div", { className: "space-y-2", children: [
          /* @__PURE__ */ jsx18("label", { className: "block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary", children: "Pilih Kategori Unsuccess *" }),
          /* @__PURE__ */ jsx18("div", { className: "grid grid-cols-1 gap-2", children: categoryKeys.map((key) => {
            const meta = UNSUCCESS_CATEGORY_META[key];
            const isSelected = selectedCategoryKey === key;
            const reasonCount = reasonsByCategory[key].length;
            return /* @__PURE__ */ jsxs17(
              "button",
              {
                type: "button",
                disabled: locked || submitting,
                "aria-pressed": isSelected,
                "data-testid": `unsuccess-option-${key}`,
                onClick: () => handleChooseCategory(key),
                className: `w-full min-h-[54px] px-3.5 py-3 rounded-[14px] border text-left flex items-start justify-between gap-3 transition-[background-color,border-color,color,box-shadow] duration-[150ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${isSelected ? meta.cardSelected : meta.cardIdle}`,
                children: [
                  /* @__PURE__ */ jsxs17("div", { className: "flex items-start gap-2.5 min-w-0", children: [
                    /* @__PURE__ */ jsx18(
                      "div",
                      {
                        className: `w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5 ${isSelected ? meta.iconSelected : meta.iconIdle}`,
                        children: renderCategoryIcon(key)
                      }
                    ),
                    /* @__PURE__ */ jsxs17("div", { className: "min-w-0", children: [
                      /* @__PURE__ */ jsxs17("div", { className: "text-xs font-extrabold leading-snug flex items-center gap-2 flex-wrap", children: [
                        /* @__PURE__ */ jsx18("span", { children: meta.title }),
                        /* @__PURE__ */ jsxs17(
                          "span",
                          {
                            className: `inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] border font-mono text-[9.5px] font-bold ${meta.badge}`,
                            children: [
                              /* @__PURE__ */ jsx18("span", { className: `w-1.5 h-1.5 rounded-full ${meta.dot}` }),
                              /* @__PURE__ */ jsxs17("span", { children: [
                                reasonCount,
                                " Alasan"
                              ] })
                            ]
                          }
                        )
                      ] }),
                      /* @__PURE__ */ jsx18("p", { className: "text-[11px] opacity-85 leading-snug mt-0.5", children: meta.description })
                    ] })
                  ] }),
                  /* @__PURE__ */ jsx18(
                    "div",
                    {
                      className: `w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-1 border ${isSelected ? meta.radioSelected : "border-border"}`,
                      children: isSelected && /* @__PURE__ */ jsx18(CheckCircle23, { className: "w-3.5 h-3.5" })
                    }
                  )
                ]
              },
              key
            );
          }) })
        ] }),
        selectedCategoryKey && activeCategoryMeta && /* @__PURE__ */ jsxs17("div", { className: "space-y-3 pt-2 border-t border-border", children: [
          /* @__PURE__ */ jsxs17("div", { className: "space-y-2", children: [
            /* @__PURE__ */ jsxs17("label", { className: "block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary", children: [
              "Reason WO (",
              activeCategoryMeta.title,
              ") *",
              droplistFromCache ? " (cache offline)" : ""
            ] }),
            activeReasons.length === 0 ? /* @__PURE__ */ jsxs17(
              "div",
              {
                "data-testid": "unsuccess-reason-empty-warning",
                className: "p-3 rounded-[14px] bg-status-pending-bg border border-status-pending-border text-xs text-status-pending",
                children: [
                  "Belum ada Reason WO aktif untuk status",
                  " ",
                  /* @__PURE__ */ jsx18("strong", { children: activeCategoryMeta.title }),
                  " di Setting Droplist."
                ]
              }
            ) : /* @__PURE__ */ jsx18(
              SearchableReasonDropdown,
              {
                reasons: activeReasons,
                selectedReasonId: effectiveSelectedReason?.id || selectedReasonId,
                selectedReasonName: effectiveSelectedReason?.reason,
                accentTone: activeCategoryMeta.dropdownTone,
                disabled: locked || submitting,
                placeholder: `-- Pilih Alasan ${activeCategoryMeta.title} (Level 2) --`,
                searchPlaceholder: "Cari alasan atau kategori pekerjaan...",
                dataTestId: "unsuccess-reason-dropdown",
                onSelectReason: (reason) => {
                  setSelectedReasonId(reason.id);
                  setHasUserEdited(true);
                  setFormError(null);
                  onUpdateDraft({ reasonId: reason.id });
                }
              }
            )
          ] }),
          selectedCategoryKey === "reschedule" && /* @__PURE__ */ jsxs17("div", { className: "space-y-1.5", children: [
            /* @__PURE__ */ jsx18(
              "label",
              {
                htmlFor: "unsuccess-reschedule-date",
                className: "block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary",
                children: "Tanggal Jadwal Ulang *"
              }
            ),
            /* @__PURE__ */ jsx18(
              "input",
              {
                id: "unsuccess-reschedule-date",
                type: "date",
                min: getTodayIsoWIB(),
                disabled: locked || submitting,
                value: draft.rescheduleDate,
                onChange: (e) => {
                  onUpdateDraft({ rescheduleDate: e.target.value });
                  setHasUserEdited(true);
                  if (formError) setFormError(null);
                },
                className: "w-full min-h-[44px] px-3 rounded-[10px] bg-surface border border-border text-xs font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-status-info disabled:opacity-60"
              }
            ),
            draft.rescheduleDate && /* @__PURE__ */ jsxs17("p", { className: "text-[11px] font-medium text-status-info tabular-nums", children: [
              "Dijadwalkan ulang ke: ",
              formatDateWIB(draft.rescheduleDate)
            ] })
          ] }),
          /* @__PURE__ */ jsxs17("div", { className: "space-y-1.5", children: [
            /* @__PURE__ */ jsxs17("div", { className: "flex items-center justify-between gap-2", children: [
              /* @__PURE__ */ jsx18(
                "label",
                {
                  htmlFor: "unsuccess-remarks-input",
                  className: "block text-[11px] font-mono uppercase tracking-wider font-bold text-ink-secondary",
                  children: "Remarks *"
                }
              ),
              /* @__PURE__ */ jsxs17("span", { className: "font-mono text-[10px] text-ink-muted tabular-nums", children: [
                draft.note.trim().length,
                " karakter"
              ] })
            ] }),
            /* @__PURE__ */ jsx18(
              "textarea",
              {
                id: "unsuccess-remarks-input",
                rows: 3,
                value: draft.note,
                disabled: locked || submitting,
                onChange: (e) => {
                  onUpdateDraft({ note: e.target.value });
                  setHasUserEdited(true);
                  if (formError) setFormError(null);
                },
                placeholder: "Masukkan keterangan penyebab atau kondisi pekerjaan...",
                className: `w-full px-3 py-2.5 rounded-[10px] bg-surface border border-border text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 resize-none disabled:opacity-60 ${activeCategoryMeta.focusRing}`
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ jsx18(WoStatusModalQueueNotices, { hasQueuedReport, isOnline }),
        visibleError && /* @__PURE__ */ jsx18(
          WoStatusModalErrorBanner,
          {
            message: visibleError,
            dataTestId: "unsuccess-form-error",
            onDismiss: dismissError
          }
        )
      ]
    }
  );
}

// src/components/installer/detail/WoLiveChatFab.tsx
import { MessageSquare } from "lucide-react";

// stub:live-chat-thread-stub
import React from "react";
function LiveChatThread(props) {
  return React.createElement("div", {
    "data-testid": "stub-livechat-thread",
    "data-compact": String(Boolean(props.compact)),
    "data-status-label": props.woStatusLabel || ""
  });
}

// src/components/chat/LiveChatFullviewOverlay.tsx
import { useEffect as useEffect12, useRef as useRef12, useState as useState14 } from "react";
import { createPortal as createPortal3 } from "react-dom";

// src/context/FullscreenChromeContext.tsx
import {
  createContext,
  useCallback as useCallback6,
  useContext,
  useEffect as useEffect11,
  useMemo as useMemo4,
  useState as useState13
} from "react";

// src/lib/tableBreakpoint.ts
var TABLE_BREAKPOINT_PX = 768;
var TABLE_DESKTOP_MEDIA_QUERY = `(min-width: ${TABLE_BREAKPOINT_PX}px)`;
var TABLE_MOBILE_MEDIA_QUERY = `(max-width: ${TABLE_BREAKPOINT_PX - 1}px)`;

// src/context/FullscreenChromeContext.tsx
import { jsx as jsx19 } from "react/jsx-runtime";
var noopRelease = () => {
};
var noopAcquire = () => noopRelease;
var noopSetHeight = () => {
};
var DEFAULT_CONTEXT = {
  fullscreenCount: 0,
  isFullscreen: false,
  isMobileViewport: false,
  isMobileFullscreen: false,
  bottomNavHeightPx: 0,
  acquireFullscreen: noopAcquire,
  setBottomNavHeightPx: noopSetHeight
};
var FullscreenChromeContext = createContext(DEFAULT_CONTEXT);
function useFullscreenChrome(active) {
  const { acquireFullscreen } = useContext(FullscreenChromeContext);
  useEffect11(() => {
    if (!active) return;
    const release = acquireFullscreen();
    return () => {
      release();
    };
  }, [active, acquireFullscreen]);
}

// src/components/chat/LiveChatFullviewOverlay.tsx
import { jsx as jsx20, jsxs as jsxs18 } from "react/jsx-runtime";
var liveChatHistorySeq = 0;
function getCurrentLiveChatMarker() {
  if (typeof window === "undefined") return null;
  const state = window.history.state;
  if (state && typeof state === "object" && "__moraLiveChatId" in state) {
    const val = state.__moraLiveChatId;
    return typeof val === "number" ? val : null;
  }
  return null;
}
function pushLiveChatMarker(markerId) {
  if (typeof window === "undefined") return;
  const base = window.history.state && typeof window.history.state === "object" ? { ...window.history.state } : {};
  window.history.pushState({ ...base, __moraLiveChatId: markerId }, "", window.location.href);
}
function LiveChatFullviewOverlay({
  open,
  ariaLabel,
  onClose,
  suspendEscape = false,
  sidePanelOnDesktop = true,
  disableHistory = false,
  children
}) {
  const onCloseRef = useRef12(onClose);
  const openRef = useRef12(open);
  const suspendEscapeRef = useRef12(suspendEscape);
  const pushedHistoryRef = useRef12(false);
  const closedViaPopRef = useRef12(false);
  const [viewportStyle, setViewportStyle] = useState14(null);
  const panelTransition = usePresenceTransition(open, 200);
  useFullscreenChrome(open);
  onCloseRef.current = onClose;
  openRef.current = open;
  suspendEscapeRef.current = suspendEscape;
  useEffect12(() => {
    if (!open || typeof document === "undefined" || typeof window === "undefined") return;
    if (window.innerWidth >= 768) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);
  useEffect12(() => {
    if (!open || typeof window === "undefined") {
      setViewportStyle(null);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) {
      setViewportStyle(null);
      return;
    }
    const syncViewport = () => {
      if (window.innerWidth >= 768) {
        setViewportStyle(null);
        return;
      }
      setViewportStyle({
        top: Math.max(0, Math.round(vv.offsetTop)),
        height: Math.max(240, Math.round(vv.height))
      });
    };
    syncViewport();
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
    };
  }, [open]);
  useEffect12(() => {
    if (!open || typeof window === "undefined") return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (e.defaultPrevented || suspendEscapeRef.current) return;
      if (typeof document !== "undefined" && document.querySelector(
        '[aria-label="Pratinjau foto LiveChat"], [aria-label="Foto Kamera LiveChat"]'
      )) {
        return;
      }
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);
  useEffect12(() => {
    if (!open || disableHistory || typeof window === "undefined") return;
    const markerId = ++liveChatHistorySeq;
    closedViaPopRef.current = false;
    pushedHistoryRef.current = true;
    pushLiveChatMarker(markerId);
    const handlePopState = () => {
      if (!openRef.current || !pushedHistoryRef.current) return;
      closedViaPopRef.current = true;
      pushedHistoryRef.current = false;
      onCloseRef.current();
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      const needsBack = pushedHistoryRef.current && !closedViaPopRef.current && getCurrentLiveChatMarker() === markerId;
      pushedHistoryRef.current = false;
      if (needsBack) {
        window.history.back();
      }
    };
  }, [open, disableHistory]);
  if (!panelTransition.shouldRender) return null;
  const inlineViewportClass = viewportStyle ? "" : "h-[100dvh]";
  const desktopPanelClass = sidePanelOnDesktop ? "md:inset-y-0 md:left-auto md:right-0 md:h-[100dvh] md:w-[420px] md:max-w-[95vw] md:border-l md:border-border md:shadow-2xl" : "";
  const overlay = /* @__PURE__ */ jsxs18("div", { className: "fixed inset-0 z-modal pointer-events-none", "aria-live": "polite", children: [
    sidePanelOnDesktop && /* @__PURE__ */ jsx20(
      "div",
      {
        "aria-hidden": "true",
        "data-state": panelTransition.dataState,
        onClick: panelTransition.isExiting ? void 0 : onClose,
        className: "overlay-backdrop hidden md:block fixed inset-0 bg-deep/20 pointer-events-auto"
      }
    ),
    /* @__PURE__ */ jsx20(
      "aside",
      {
        role: "dialog",
        "aria-modal": "true",
        "aria-label": ariaLabel,
        "data-testid": "livechat-fullview-panel",
        "data-state": panelTransition.dataState,
        style: viewportStyle ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` } : void 0,
        className: `drawer-panel-right pointer-events-auto fixed inset-x-0 top-0 ${inlineViewportClass} w-full ${desktopPanelClass} rounded-none bg-transparent flex flex-col overflow-hidden`,
        children: /* @__PURE__ */ jsx20("div", { className: "flex-1 min-h-0 flex flex-col bg-transparent", children })
      }
    )
  ] });
  return typeof document !== "undefined" ? createPortal3(overlay, document.body) : overlay;
}

// src/components/installer/detail/WoLiveChatFab.tsx
import { jsx as jsx21, jsxs as jsxs19 } from "react/jsx-runtime";
function WoLiveChatFab({
  unreadCount,
  onClick,
  hidden = false,
  bottomOffsetPx = 96,
  bottomNavOffsetPx = 0,
  desktopOnly = false
}) {
  if (hidden) return null;
  const safeUnread = Math.max(0, Math.floor(unreadCount));
  const label = safeUnread > 0 ? `Buka LiveChat WO (${safeUnread} pesan belum dibaca)` : "Buka LiveChat WO";
  const safeOffset = Math.max(12, Math.round(bottomOffsetPx)) + Math.max(0, Math.round(bottomNavOffsetPx));
  const positionStyle = desktopOnly ? {
    bottom: `calc(${safeOffset}px + 12px)`,
    right: "max(12px, calc(50% - 360px - 62px))"
  } : {
    bottom: `calc(${safeOffset}px + 12px)`
  };
  const buttonClass = desktopOnly ? "hidden md:flex fixed z-fab w-12 h-12 rounded-full bg-primary hover:bg-primary-hover active:scale-95 text-white shadow-[var(--shadow-tactile-primary)] items-center justify-center cursor-pointer transition-[transform,background-color,box-shadow] duration-[120ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none" : "fixed right-3 sm:right-5 z-fab w-13 h-13 rounded-full bg-primary hover:bg-primary-hover active:scale-95 text-white shadow-[var(--shadow-tactile-primary)] flex items-center justify-center cursor-pointer transition-[transform,background-color,box-shadow] duration-[120ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";
  return /* @__PURE__ */ jsxs19(
    "button",
    {
      type: "button",
      onClick,
      "aria-label": label,
      title: label,
      style: positionStyle,
      className: buttonClass,
      children: [
        /* @__PURE__ */ jsx21(MessageSquare, { className: desktopOnly ? "w-5 h-5" : "w-5.5 h-5.5", strokeWidth: 2 }),
        safeUnread > 0 && /* @__PURE__ */ jsx21(
          CounterBadge,
          {
            count: safeUnread,
            variant: "neon-danger",
            solidSurface: true,
            "aria-hidden": "true",
            className: "absolute -top-1 -right-1"
          }
        )
      ]
    }
  );
}
function WoLiveChatModal({
  open,
  woId,
  workOrder,
  onClose,
  onMessagesRead,
  onMessageSent
}) {
  if (!open) return null;
  const statusMeta = getWoStatusMeta(workOrder);
  return /* @__PURE__ */ jsx21(
    LiveChatFullviewOverlay,
    {
      open,
      ariaLabel: `LiveChat Work Order ${workOrder.ticketCode || woId}`,
      onClose,
      sidePanelOnDesktop: true,
      children: /* @__PURE__ */ jsx21(
        LiveChatThread,
        {
          woId,
          workOrder,
          isVisible: open,
          compact: true,
          woStatusLabel: statusMeta.label,
          woStatusClassName: statusMeta.className,
          onBack: onClose,
          onMessagesRead,
          onMessageSent
        }
      )
    }
  );
}

// src/components/chat/ChatHeader.tsx
import { ArrowLeft, Info, Moon, Sun } from "lucide-react";

// src/components/chat/chatUtils.ts
var GROUP_WINDOW_MS = 3 * 60 * 1e3;
var TIME_DIVIDER_GAP_MS = 30 * 60 * 1e3;
function getInitials(label) {
  const cleaned = (label || "").trim();
  if (!cleaned || cleaned === "\u2014") return "WO";
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

// src/components/chat/ChatHeader.tsx
import { Fragment as Fragment5, jsx as jsx22, jsxs as jsxs20 } from "react/jsx-runtime";
function ChatHeader({
  woId,
  workOrder,
  counterpartName,
  isOnline,
  compact = false,
  woStatusLabel,
  theme = "light",
  onToggleTheme,
  onBack,
  onOpenWoInfo
}) {
  const isDark = theme === "dark";
  const woNumber = workOrder?.ticketCode?.trim() || woId.slice(0, 8);
  const customerName = workOrder?.customerName?.trim() || "";
  const displayName = customerName || counterpartName || woNumber || "Percakapan WO";
  const statusLabel = woStatusLabel?.trim() || workOrder?.status?.trim() || "";
  return /* @__PURE__ */ jsx22(
    "header",
    {
      style: {
        backgroundColor: "var(--lc-header-bg)",
        color: "var(--lc-header-fg)",
        borderColor: "var(--lc-header-divider)"
      },
      className: `shrink-0 relative z-20 transition-colors duration-200 ${compact ? "pt-[env(safe-area-inset-top)]" : ""} ${isDark ? "border-b" : ""}`,
      children: /* @__PURE__ */ jsxs20("div", { className: "px-2.5 sm:px-4 py-2 flex items-center gap-2 min-w-0", children: [
        onBack && /* @__PURE__ */ jsx22(
          "button",
          {
            type: "button",
            onClick: onBack,
            "aria-label": compact ? "Tutup LiveChat" : "Kembali ke daftar percakapan",
            style: {
              backgroundColor: "var(--lc-header-btn-bg)",
              color: "var(--lc-header-fg)",
              borderColor: "var(--lc-header-btn-border)"
            },
            className: `${compact ? "inline-flex" : "inline-flex lg:hidden"} w-[44px] h-[44px] min-w-[44px] min-h-[44px] items-center justify-center rounded-full border shrink-0 cursor-pointer transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A0CFF]/50`,
            children: /* @__PURE__ */ jsx22(ArrowLeft, { className: "w-5 h-5", strokeWidth: 2 })
          }
        ),
        /* @__PURE__ */ jsxs20("div", { className: "relative shrink-0", "aria-hidden": "true", children: [
          /* @__PURE__ */ jsx22(
            "div",
            {
              style: {
                backgroundColor: "var(--lc-avatar-bg)",
                color: "var(--lc-avatar-fg)"
              },
              className: "w-10 h-10 rounded-full inline-flex items-center justify-center text-[13px] font-semibold font-display shadow-xs",
              children: getInitials(displayName)
            }
          ),
          isOnline && /* @__PURE__ */ jsx22(
            "span",
            {
              title: "Online",
              style: { borderColor: "var(--lc-header-bg)" },
              className: "absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2"
            }
          )
        ] }),
        /* @__PURE__ */ jsxs20("div", { className: "min-w-0 flex-1", children: [
          /* @__PURE__ */ jsx22(
            "h3",
            {
              className: "text-[15px] font-semibold font-display truncate leading-tight",
              title: displayName,
              children: displayName
            }
          ),
          /* @__PURE__ */ jsxs20(
            "p",
            {
              style: { color: "var(--lc-header-muted)" },
              className: "text-[12px] leading-tight mt-0.5 truncate",
              title: statusLabel ? `${woNumber} \u2022 ${statusLabel}` : woNumber,
              children: [
                /* @__PURE__ */ jsx22(
                  "span",
                  {
                    "data-testid": "livechat-wo-number",
                    className: "font-mono font-semibold tabular-nums",
                    children: woNumber
                  }
                ),
                statusLabel && /* @__PURE__ */ jsxs20(Fragment5, { children: [
                  /* @__PURE__ */ jsx22("span", { className: "mx-1.5", "aria-hidden": "true", children: "\u2022" }),
                  /* @__PURE__ */ jsx22(
                    "span",
                    {
                      "data-testid": "livechat-wo-status-badge",
                      className: "font-medium",
                      children: statusLabel
                    }
                  )
                ] })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ jsxs20("div", { className: "flex items-center gap-1.5 shrink-0", children: [
          onOpenWoInfo && /* @__PURE__ */ jsx22(
            "button",
            {
              type: "button",
              onClick: onOpenWoInfo,
              disabled: !workOrder,
              "aria-label": workOrder ? `Lihat informasi Work Order ${workOrder.ticketCode}` : "Informasi Work Order tidak tersedia",
              title: "Info Work Order",
              style: {
                backgroundColor: "var(--lc-header-btn-bg)",
                color: "var(--lc-header-fg)",
                borderColor: "var(--lc-header-btn-border)"
              },
              className: "w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A0CFF]/50",
              children: /* @__PURE__ */ jsx22(Info, { className: "w-5 h-5", strokeWidth: 2 })
            }
          ),
          onToggleTheme && /* @__PURE__ */ jsx22(
            "button",
            {
              type: "button",
              onClick: onToggleTheme,
              "aria-label": isDark ? "Ganti ke mode terang LiveChat" : "Ganti ke mode gelap LiveChat",
              "aria-pressed": isDark,
              title: isDark ? "Mode terang" : "Mode gelap",
              "data-testid": "livechat-theme-switch",
              style: {
                backgroundColor: "var(--lc-header-btn-bg)",
                color: "var(--lc-header-fg)",
                borderColor: "var(--lc-header-btn-border)"
              },
              className: "relative w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A0CFF]/50",
              children: /* @__PURE__ */ jsxs20("span", { className: "relative w-5 h-5 inline-flex items-center justify-center", children: [
                /* @__PURE__ */ jsx22(
                  Sun,
                  {
                    className: `lc-theme-icon w-5 h-5 absolute ${isDark ? "rotate-90 scale-75 opacity-0" : "rotate-0 scale-100 opacity-100"}`,
                    strokeWidth: 2
                  }
                ),
                /* @__PURE__ */ jsx22(
                  Moon,
                  {
                    className: `lc-theme-icon w-5 h-5 absolute ${isDark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-75 opacity-0"}`,
                    strokeWidth: 2
                  }
                )
              ] })
            }
          )
        ] })
      ] })
    }
  );
}

// src/components/installer/detail/WoActionFooter.tsx
import { Camera as Camera3, CheckCircle2 as CheckCircle24, Clock as Clock3, Lock, ScanBarcode, XCircle as XCircle2 } from "lucide-react";
import { jsx as jsx23, jsxs as jsxs21 } from "react/jsx-runtime";
function WoActionFooter({
  hasCheckin,
  checkinStatus,
  checkinSubmitting = false,
  hasFatPole,
  hasFatAttenuation,
  evidenceLoading = false,
  locked,
  hasQueuedReport = false,
  mandatoryFilled,
  mandatoryTotal,
  onCheckin,
  onScanBarcode,
  onCompleted,
  onUnsuccess,
  onBack,
  footerRef,
  mobileFullscreen = false,
  bottomOffsetPx = 0
}) {
  const effectiveCheckinStatus = checkinStatus ?? (hasCheckin ? "CHECKIN_CONFIRMED" : "NOT_CHECKED_IN");
  const isCheckinConfirmed = effectiveCheckinStatus === "CHECKIN_CONFIRMED";
  const isCheckinPending = effectiveCheckinStatus === "CHECKIN_PENDING";
  const isCheckinBusy = Boolean(evidenceLoading || checkinSubmitting || isCheckinPending);
  const mandatoryReady = typeof hasFatPole === "boolean" && typeof hasFatAttenuation === "boolean" ? isCheckinConfirmed && hasFatPole && hasFatAttenuation : mandatoryFilled >= mandatoryTotal;
  const completedEnabled = !evidenceLoading && isCheckinConfirmed && mandatoryReady;
  const safeBottomOffset = Math.max(0, Math.round(bottomOffsetPx));
  const footerClass = mobileFullscreen ? "absolute bottom-0 left-0 right-0 z-app-chrome bg-surface/95 backdrop-blur-sm border-t border-border pb-[max(10px,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]" : "sticky z-app-chrome bg-surface/95 backdrop-blur-sm border border-border rounded-[14px] pb-[10px] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]";
  const innerClass = mobileFullscreen ? "max-w-[720px] mx-auto px-3 sm:px-4 pt-[10px]" : "w-full px-3 sm:px-4 pt-[10px]";
  const scanButton = /* @__PURE__ */ jsx23(
    "button",
    {
      type: "button",
      onClick: onScanBarcode,
      "aria-label": "Scan barcode SN ONT",
      title: "Scan Barcode SN",
      className: "tactile-control w-[44px] h-[44px] rounded-[12px] inline-flex items-center justify-center shrink-0 cursor-pointer text-primary",
      children: /* @__PURE__ */ jsx23(ScanBarcode, { className: "w-[18px] h-[18px] text-primary", strokeWidth: 1.75 })
    }
  );
  const completedButton = completedEnabled ? /* @__PURE__ */ jsxs21(
    GlowButton,
    {
      type: "button",
      outerGlowColor: "#15803D",
      touchGlowGradient: GLOW_TOUCH_ON_DARK,
      onClick: onCompleted,
      contentClassName: "relative z-[2] inline-flex items-center justify-center gap-1.5",
      className: "flex-1 basis-0 min-w-0 h-[44px] px-2 sm:px-3 rounded-[12px] inline-flex items-center justify-center font-semibold text-[14px] whitespace-nowrap cursor-pointer bg-status-done hover:opacity-95 text-surface border border-status-done/40 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(21,128,61,0.32)]",
      children: [
        /* @__PURE__ */ jsx23(CheckCircle24, { className: "w-[18px] h-[18px] shrink-0", strokeWidth: 2 }),
        /* @__PURE__ */ jsx23("span", { children: "COMPLETED" })
      ]
    }
  ) : /* @__PURE__ */ jsxs21(
    "button",
    {
      type: "button",
      disabled: true,
      className: "flex-1 basis-0 min-w-0 h-[44px] px-2 sm:px-3 rounded-[12px] inline-flex items-center justify-center gap-1.5 font-semibold text-[14px] whitespace-nowrap bg-[#D1D5DB] text-[#6B7280] border border-transparent shadow-none cursor-not-allowed select-none",
      children: [
        /* @__PURE__ */ jsx23(CheckCircle24, { className: "w-[18px] h-[18px] shrink-0 text-[#6B7280]", strokeWidth: 2 }),
        /* @__PURE__ */ jsx23("span", { children: "COMPLETED" })
      ]
    }
  );
  const unsuccessButton = /* @__PURE__ */ jsxs21(
    GlowButton,
    {
      type: "button",
      outerGlowColor: "#BA1A1A",
      touchGlowGradient: GLOW_TOUCH_ON_DARK,
      onClick: onUnsuccess,
      contentClassName: "relative z-[2] inline-flex items-center justify-center gap-1.5",
      className: "flex-1 basis-0 min-w-0 h-[44px] px-2 sm:px-3 rounded-[12px] inline-flex items-center justify-center font-semibold text-[14px] whitespace-nowrap cursor-pointer bg-status-cancel hover:opacity-95 text-surface border border-status-cancel/40 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(186,26,26,0.32)]",
      children: [
        /* @__PURE__ */ jsx23(XCircle2, { className: "w-[18px] h-[18px] shrink-0", strokeWidth: 2 }),
        /* @__PURE__ */ jsx23("span", { children: "UNSUCCESS" })
      ]
    }
  );
  return /* @__PURE__ */ jsx23(
    "footer",
    {
      ref: footerRef,
      style: !mobileFullscreen ? { bottom: `${safeBottomOffset}px` } : void 0,
      className: footerClass,
      children: /* @__PURE__ */ jsx23("div", { className: innerClass, children: locked ? /* @__PURE__ */ jsxs21("div", { className: "flex items-center justify-between gap-3", children: [
        /* @__PURE__ */ jsxs21("p", { className: "text-[12px] font-semibold text-ink-secondary flex items-center gap-1.5 min-w-0", children: [
          /* @__PURE__ */ jsx23(Lock, { className: "w-4 h-4 shrink-0 text-primary", strokeWidth: 1.75 }),
          /* @__PURE__ */ jsx23("span", { className: "truncate", children: "WO sudah terkunci (tidak dapat diubah)." })
        ] }),
        /* @__PURE__ */ jsx23(Button, { variant: "secondary", size: "md", onClick: onBack, children: "Kembali" })
      ] }) : hasQueuedReport ? /* @__PURE__ */ jsxs21("div", { className: "flex items-center gap-2 min-h-[44px]", children: [
        isCheckinConfirmed && scanButton,
        /* @__PURE__ */ jsxs21("p", { className: "text-[12px] font-semibold text-primary flex items-center gap-1.5 min-w-0", children: [
          /* @__PURE__ */ jsx23(Clock3, { className: "w-4 h-4 shrink-0", strokeWidth: 1.75 }),
          /* @__PURE__ */ jsx23("span", { className: "truncate", children: "Laporan menunggu sinkron" })
        ] })
      ] }) : !isCheckinConfirmed ? /* @__PURE__ */ jsx23("div", { className: "flex items-center", "aria-busy": isCheckinBusy || void 0, children: /* @__PURE__ */ jsx23(
        Button,
        {
          variant: "primary",
          size: "md",
          fullWidth: true,
          loading: isCheckinBusy,
          loadingText: evidenceLoading ? "Memeriksa Check-In\u2026" : checkinSubmitting ? "Memverifikasi Check-In\u2026" : "Menunggu Konfirmasi\u2026",
          disabled: isCheckinBusy,
          onClick: onCheckin,
          "data-testid": "footer-checkin-btn",
          className: "w-full h-[44px] text-[14px] rounded-[12px]",
          leftIcon: /* @__PURE__ */ jsx23(Camera3, { className: "w-[18px] h-[18px]", strokeWidth: 1.75 }),
          children: "CHECK IN"
        }
      ) }) : /* @__PURE__ */ jsxs21("div", { className: "flex items-center gap-2", children: [
        scanButton,
        completedButton,
        unsuccessButton
      ] }) })
    }
  );
}

// src/components/installer/WatermarkCameraModal.tsx
import { useCallback as useCallback7, useEffect as useEffect13, useRef as useRef13, useState as useState15 } from "react";
import { Camera as Camera4, Check as Check2, RefreshCw, RotateCcw, X as X4 } from "lucide-react";

// src/lib/geo.ts
function formatCoords(lat, lng) {
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return "\u2014";
  }
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}
function formatAccuracy(accuracyM) {
  if (typeof accuracyM !== "number" || !Number.isFinite(accuracyM)) {
    return "\u2014";
  }
  return `\xB1${Math.round(accuracyM)} m`;
}

// src/components/installer/WatermarkCameraModal.tsx
import { Fragment as Fragment6, jsx as jsx24, jsxs as jsxs22 } from "react/jsx-runtime";
function drawWatermarkLines(ctx, width, height, lines) {
  const fontSize = Math.max(14, Math.round(width * 0.022));
  const lineHeight = Math.round(fontSize * 1.45);
  const padX = Math.max(14, Math.round(width * 0.025));
  const padY = Math.max(12, Math.round(fontSize * 0.9));
  const bandHeight = lines.length * lineHeight + padY * 2;
  const bandTop = height - bandHeight;
  const styles = getComputedStyle(document.documentElement);
  const inkWhite = styles.getPropertyValue("--color-card").trim() || "white";
  const secondaryText = styles.getPropertyValue("--color-secondary").trim() || "whitesmoke";
  ctx.fillStyle = "rgba(22, 13, 41, 0.8)";
  ctx.fillRect(0, bandTop, width, bandHeight);
  ctx.fillStyle = inkWhite;
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  lines.forEach((line, idx) => {
    const isPrimary = idx === 0;
    ctx.font = isPrimary ? `700 ${Math.round(fontSize * 1.05)}px system-ui, -apple-system, sans-serif` : `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = isPrimary ? inkWhite : secondaryText;
    ctx.fillText(line, padX, bandTop + padY + idx * lineHeight, width - padX * 2);
  });
}
function WatermarkCameraModal({
  open,
  title,
  woNumber,
  installerName,
  initialFacingMode = "environment",
  requireGps = false,
  headerPrefix = "WO",
  onCapture,
  onClose
}) {
  const videoRef = useRef13(null);
  const streamRef = useRef13(null);
  const watchIdRef = useRef13(null);
  const [facingMode, setFacingMode] = useState15(initialFacingMode);
  const [cameraError, setCameraError] = useState15(null);
  const [cameraReady, setCameraReady] = useState15(false);
  const [gpsFix, setGpsFix] = useState15(null);
  const [gpsError, setGpsError] = useState15(null);
  const [gpsLoading, setGpsLoading] = useState15(true);
  const [previewBlob, setPreviewBlob] = useState15(null);
  const [previewUrl, setPreviewUrl] = useState15(null);
  const [previewFix, setPreviewFix] = useState15(null);
  const [capturedAtIso, setCapturedAtIso] = useState15(null);
  const [nowTick, setNowTick] = useState15(() => (/* @__PURE__ */ new Date()).toISOString());
  useEffect13(() => {
    if (!open) return;
    setFacingMode(initialFacingMode);
  }, [initialFacingMode, open]);
  useEffect13(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setNowTick((/* @__PURE__ */ new Date()).toISOString());
    }, 1e3);
    return () => window.clearInterval(timer);
  }, [open]);
  const stopCamera = useCallback7(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);
  const stopGps = useCallback7(() => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);
  const startCamera = useCallback7(
    async (mode) => {
      stopCamera();
      setCameraError(null);
      setCameraReady(false);
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Kamera tidak tersedia atau browser tidak mendukung getUserMedia.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 }
          },
          audio: false
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (/permission|denied/i.test(msg)) {
          setCameraError("Izin kamera ditolak. Aktifkan izin kamera pada browser Anda.");
        } else {
          setCameraError("Tidak dapat membuka kamera perangkat. Tutup aplikasi lain yang memakai kamera.");
        }
      }
    },
    [stopCamera]
  );
  const startGpsWatch = useCallback7(() => {
    stopGps();
    setGpsError(null);
    setGpsLoading(true);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Geolocation tidak didukung pada perangkat ini.");
      setGpsLoading(false);
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          capturedAtIso: new Date(pos.timestamp || Date.now()).toISOString()
        });
        setGpsError(null);
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("Izin lokasi ditolak. Aktifkan GPS untuk watermark koordinat.");
        } else if (err.code === err.TIMEOUT) {
          setGpsError("Mencari sinyal GPS...");
        } else {
          setGpsError("Gagal membaca koordinat GPS.");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15e3,
        maximumAge: 0
      }
    );
  }, [stopGps]);
  useEffect13(() => {
    if (!open) {
      stopCamera();
      stopGps();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewBlob(null);
      setPreviewUrl(null);
      setPreviewFix(null);
      setCapturedAtIso(null);
      setCameraError(null);
      setGpsError(null);
      return;
    }
    if (!previewBlob) {
      void startCamera(facingMode);
    }
    startGpsWatch();
    return () => {
      stopCamera();
      stopGps();
    };
  }, [open, facingMode]);
  useEffect13(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);
  if (!open) return null;
  const handleShutter = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    if (requireGps && !gpsFix) {
      setGpsError("Tunggu koordinat GPS terbaca sebelum mengambil foto.");
      return;
    }
    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 960;
    const maxDim = 1280;
    const scale = srcW > maxDim || srcH > maxDim ? maxDim / Math.max(srcW, srcH) : 1;
    const outW = Math.round(srcW * scale);
    const outH = Math.round(srcH * scale);
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (facingMode === "user") {
      ctx.save();
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, outW, outH);
      ctx.restore();
    } else {
      ctx.drawImage(video, 0, 0, outW, outH);
    }
    const stampIso = (/* @__PURE__ */ new Date()).toISOString();
    const coordsText = gpsFix ? formatCoords(gpsFix.lat, gpsFix.lng) : "GPS tidak tersedia";
    const accText = gpsFix ? formatAccuracy(gpsFix.accuracyM) : "\u2014";
    const lines = [
      `${headerPrefix}: ${woNumber} \xB7 ${installerName || "Installer"}`,
      `Waktu: ${formatDateTimeWIB(stampIso)}`,
      `GPS: ${coordsText} \xB7 Akurasi: ${accText}`
    ];
    drawWatermarkLines(ctx, outW, outH, lines);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        const url = URL.createObjectURL(blob);
        setPreviewBlob(blob);
        setPreviewUrl(url);
        setPreviewFix(gpsFix ? { ...gpsFix, capturedAtIso: stampIso } : null);
        setCapturedAtIso(stampIso);
        stopCamera();
      },
      "image/jpeg",
      0.86
    );
  };
  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewBlob(null);
    setPreviewUrl(null);
    setPreviewFix(null);
    setCapturedAtIso(null);
    void startCamera(facingMode);
  };
  const handleConfirm = () => {
    if (!previewBlob) return;
    onCapture({
      blob: previewBlob,
      fix: previewFix,
      capturedAtIso: capturedAtIso || (/* @__PURE__ */ new Date()).toISOString()
    });
  };
  const toggleFacingMode = () => {
    setFacingMode((prev) => prev === "environment" ? "user" : "environment");
  };
  return /* @__PURE__ */ jsxs22(
    "div",
    {
      role: "dialog",
      "aria-modal": "true",
      "aria-label": title,
      className: "fixed inset-0 z-camera cam-dark-shell flex flex-col",
      children: [
        /* @__PURE__ */ jsx24("header", { className: "pt-[env(safe-area-inset-top)] cam-dark-header shrink-0", children: /* @__PURE__ */ jsxs22("div", { className: "max-w-4xl mx-auto h-16 px-4 flex items-center justify-between gap-3", children: [
          /* @__PURE__ */ jsxs22("div", { className: "min-w-0", children: [
            /* @__PURE__ */ jsx24("p", { className: "font-display text-[15px] font-semibold text-white leading-tight truncate", children: title }),
            /* @__PURE__ */ jsxs22("p", { className: "mt-0.5 text-[12px] text-[#DAB9FF]/80 truncate tabular-nums", children: [
              headerPrefix,
              " ",
              woNumber,
              " \xB7 ",
              installerName || "Installer"
            ] })
          ] }),
          /* @__PURE__ */ jsx24(
            "button",
            {
              type: "button",
              onClick: onClose,
              "aria-label": "Tutup kamera",
              className: "min-w-[44px] min-h-[44px] w-11 h-11 rounded-full cam-dark-btn flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#DAB9FF]",
              children: /* @__PURE__ */ jsx24(X4, { className: "w-5 h-5", strokeWidth: 1.85 })
            }
          )
        ] }) }),
        /* @__PURE__ */ jsx24("main", { className: "flex-1 min-h-0 p-2.5 sm:p-4 flex items-center justify-center overflow-hidden", children: /* @__PURE__ */ jsx24("div", { className: "relative w-full h-full max-w-4xl rounded-[20px] bg-[#0D0718] overflow-hidden cam-dark-viewport flex items-center justify-center", children: previewUrl ? /* @__PURE__ */ jsx24(
          "img",
          {
            src: previewUrl,
            alt: "Pratinjau foto ber-watermark",
            className: "w-full h-full object-contain bg-[#0D0718]"
          }
        ) : /* @__PURE__ */ jsxs22(Fragment6, { children: [
          /* @__PURE__ */ jsx24(
            "video",
            {
              ref: videoRef,
              playsInline: true,
              muted: true,
              autoPlay: true,
              className: `w-full h-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`
            }
          ),
          cameraError && /* @__PURE__ */ jsx24("div", { className: "absolute inset-0 bg-[#160D29]/95 flex flex-col items-center justify-center p-5 text-center", children: /* @__PURE__ */ jsxs22("div", { className: "cam-dark-surface rounded-[20px] p-6 max-w-sm w-full flex flex-col items-center gap-3", children: [
            /* @__PURE__ */ jsx24("div", { className: "w-12 h-12 rounded-full cam-dark-inset flex items-center justify-center text-[#DAB9FF]", children: /* @__PURE__ */ jsx24(Camera4, { className: "w-5 h-5", strokeWidth: 1.75 }) }),
            /* @__PURE__ */ jsx24("p", { className: "font-display text-[14px] font-semibold text-white leading-snug", children: cameraError }),
            /* @__PURE__ */ jsx24("p", { className: "text-[12px] text-[#DAB9FF]/70 leading-relaxed", children: "Kamera langsung wajib digunakan (tanpa unggah dari galeri)." }),
            /* @__PURE__ */ jsxs22(
              GlowButton,
              {
                type: "button",
                outerGlowColor: "#7135B5",
                onClick: () => void startCamera(facingMode),
                className: "mt-1 min-h-[44px] px-5 rounded-full cam-dark-shutter text-[13px] font-display font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer",
                children: [
                  /* @__PURE__ */ jsx24(RefreshCw, { className: "w-4 h-4", strokeWidth: 1.85 }),
                  /* @__PURE__ */ jsx24("span", { children: "Coba Buka Kamera Lagi" })
                ]
              }
            )
          ] }) }),
          !cameraError && /* @__PURE__ */ jsxs22("div", { className: "pointer-events-none absolute inset-x-2.5 bottom-2.5 sm:inset-x-4 sm:bottom-4 cam-dark-watermark rounded-[14px] px-3.5 py-2.5 text-[12px] leading-5 font-mono tabular-nums", children: [
            /* @__PURE__ */ jsxs22("p", { className: "font-display text-[12.5px] font-semibold text-white truncate", children: [
              headerPrefix,
              ": ",
              woNumber,
              " \xB7 ",
              installerName || "Installer"
            ] }),
            /* @__PURE__ */ jsx24("p", { className: "text-[#F5EEFF]/92 text-[11.5px]", children: formatDateTimeWIB(nowTick) }),
            /* @__PURE__ */ jsx24(
              "p",
              {
                className: `text-[11.5px] break-words ${gpsFix ? "text-[#DAB9FF]/95" : "text-[#FCD34D]"}`,
                children: gpsFix ? `GPS: ${formatCoords(gpsFix.lat, gpsFix.lng)} \xB7 ${formatAccuracy(gpsFix.accuracyM)}` : gpsError || (gpsLoading ? "Mengunci koordinat GPS..." : "GPS belum tersedia")
              }
            )
          ] })
        ] }) }) }),
        /* @__PURE__ */ jsx24("footer", { className: "px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] cam-dark-tray shrink-0", children: previewBlob ? /* @__PURE__ */ jsxs22("div", { className: "max-w-lg mx-auto grid grid-cols-2 gap-3", children: [
          /* @__PURE__ */ jsxs22(
            GlowButton,
            {
              type: "button",
              outerGlowColor: "#9D5CFF",
              onClick: handleRetake,
              className: "min-h-[50px] px-4 rounded-full cam-dark-btn text-[14px] font-display font-semibold text-[#F5EEFF] inline-flex items-center justify-center gap-2 cursor-pointer",
              children: [
                /* @__PURE__ */ jsx24(RotateCcw, { className: "w-4 h-4", strokeWidth: 1.85 }),
                /* @__PURE__ */ jsx24("span", { children: "Foto Ulang" })
              ]
            }
          ),
          /* @__PURE__ */ jsxs22(
            GlowButton,
            {
              type: "button",
              outerGlowColor: "#7135B5",
              onClick: handleConfirm,
              className: "min-h-[50px] px-4 rounded-full cam-dark-shutter text-[14px] font-display font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer",
              children: [
                /* @__PURE__ */ jsx24(Check2, { className: "w-4 h-4", strokeWidth: 2.2 }),
                /* @__PURE__ */ jsx24("span", { children: "Gunakan Foto" })
              ]
            }
          )
        ] }) : /* @__PURE__ */ jsxs22("div", { className: "max-w-lg mx-auto space-y-3", children: [
          requireGps && !gpsFix && /* @__PURE__ */ jsxs22("div", { className: "cam-dark-inset rounded-[14px] px-3.5 py-2 flex items-center justify-between gap-3 text-[12px] border-[#F5D8A8]/30", children: [
            /* @__PURE__ */ jsx24("p", { className: "text-[#FCD34D] leading-snug min-w-0", children: gpsError || (gpsLoading ? "Menunggu koordinat GPS sebelum foto dapat diambil." : "Koordinat GPS wajib didapat sebelum mengambil foto.") }),
            /* @__PURE__ */ jsx24(
              "button",
              {
                type: "button",
                onClick: startGpsWatch,
                className: "min-h-[40px] px-3.5 rounded-full cam-dark-btn text-[12px] text-white font-semibold whitespace-nowrap cursor-pointer shrink-0",
                children: "Coba Lagi"
              }
            )
          ] }),
          /* @__PURE__ */ jsxs22("div", { className: "flex items-center justify-between gap-3", children: [
            /* @__PURE__ */ jsx24(
              "button",
              {
                type: "button",
                onClick: toggleFacingMode,
                "aria-label": "Ganti kamera",
                className: "w-12 h-12 min-w-[48px] min-h-[48px] rounded-full cam-dark-btn flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#DAB9FF]",
                children: /* @__PURE__ */ jsx24(RefreshCw, { className: "w-5 h-5", strokeWidth: 1.85 })
              }
            ),
            /* @__PURE__ */ jsxs22(
              GlowButton,
              {
                type: "button",
                outerGlowColor: "#7135B5",
                onClick: handleShutter,
                disabled: !cameraReady || requireGps && !gpsFix,
                className: "flex-1 max-w-[270px] min-h-[56px] px-5 rounded-full cam-dark-shutter text-[14px] font-display font-semibold text-white inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-not-allowed",
                children: [
                  /* @__PURE__ */ jsx24("span", { className: "w-8 h-8 rounded-full border border-white/40 bg-white/15 flex items-center justify-center shrink-0", children: /* @__PURE__ */ jsx24(Camera4, { className: "w-4 h-4", strokeWidth: 2 }) }),
                  /* @__PURE__ */ jsx24("span", { className: "whitespace-nowrap", children: requireGps && !gpsFix ? "Menunggu GPS..." : "Ambil Foto" })
                ]
              }
            ),
            /* @__PURE__ */ jsxs22("div", { className: "min-w-[54px] h-11 px-2 rounded-[14px] cam-dark-inset flex flex-col items-center justify-center shrink-0", children: [
              /* @__PURE__ */ jsx24("span", { className: "text-[9.5px] font-display text-[#DAB9FF]/60 leading-none", children: "GPS" }),
              /* @__PURE__ */ jsx24("span", { className: "mt-0.5 text-[11px] font-mono tabular-nums text-[#F5EEFF]/90 leading-none", children: gpsFix ? formatAccuracy(gpsFix.accuracyM) : "..." })
            ] })
          ] })
        ] }) })
      ]
    }
  );
}
export {
  ChatHeader,
  SearchableReasonDropdown,
  WatermarkCameraModal,
  WoActionFooter,
  WoCompletedModal,
  WoLiveChatFab,
  WoLiveChatModal,
  WoUnsuccessModal,
  getUnsuccessResults,
  getWoStatusMeta,
  validateReportSubmission
};
