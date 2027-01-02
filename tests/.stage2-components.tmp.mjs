// <define:import.meta.env>
var define_import_meta_env_default = {};

// src/components/installer/detail/EvidenceLightboxModal.tsx
import { useCallback as useCallback8, useEffect as useEffect10, useMemo, useRef as useRef10, useState as useState12 } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  User,
  ZoomIn,
  ZoomOut
} from "lucide-react";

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
function buildGoogleMapsUrl(params) {
  if (typeof params.lat === "number" && typeof params.lng === "number" && Number.isFinite(params.lat) && Number.isFinite(params.lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${params.lat},${params.lng}`;
  }
  const query = [params.address, params.clusterName, params.area].map((s) => (s ?? "").trim()).filter(Boolean).join(", ");
  if (!query) return "https://www.google.com/maps";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

// src/components/ui/Button.tsx
import {
  forwardRef as forwardRef2,
  useCallback as useCallback2,
  useEffect as useEffect2,
  useRef as useRef2,
  useState as useState2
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
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";
import { Loader2 } from "lucide-react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var GLOW_NEUTRAL_COLOR = "#CBD5E1";
var GLOW_PRIMARY_COLOR = "var(--color-primary)";
var GLOW_SUCCESS_COLOR = "#15803D";
var GLOW_WARNING_COLOR = "#B45309";
var GLOW_DANGER_COLOR = "#BA1A1A";
var GLOW_TOUCH_ON_DARK = "radial-gradient(circle, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.28) 45%, rgba(255, 255, 255, 0) 72%)";
var GLOW_TOUCH_ON_LIGHT = "radial-gradient(circle, rgba(100, 116, 139, 0.26) 0%, rgba(100, 116, 139, 0.12) 45%, rgba(100, 116, 139, 0) 72%)";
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
        overlay,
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
  const inFlightRef = useRef2(false);
  const elRef = useRef2(null);
  const mergedRef = useCallback2(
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
  const [domDark, setDomDark] = useState2(false);
  const enableLiquid = liquidGlass && variant === "primary";
  const isDark = Boolean(themePref?.isDark) || domDark;
  useEffect2(() => {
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
  useEffect2(() => {
    const el = elRef.current;
    if (!enableLiquid || !el || isDark || isDisabled) return;
    const computedRadius = typeof window !== "undefined" ? Number.parseFloat(window.getComputedStyle(el).borderTopLeftRadius) : Number.NaN;
    const radius = Number.isFinite(computedRadius) ? computedRadius : void 0;
    return attachLiquidGlass(el, { bezel: 16, strength: 30, radius });
  }, [enableLiquid, isDark, isDisabled]);
  const liquidOverlay = enableLiquid && !isDark && !isDisabled ? /* @__PURE__ */ jsx2("span", { className: "mj-btn-liquid-fx", "aria-hidden": "true", children: /* @__PURE__ */ jsx2("span", { className: "mj-btn-liquid-glow" }) }) : void 0;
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
  const sharedClasses = `inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-outline disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`;
  if (useGlow) {
    const glowTheme = VARIANT_GLOW[variant];
    const gapClass = size === "sm" ? "gap-1.5" : "gap-2";
    return /* @__PURE__ */ jsx2(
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
        /* @__PURE__ */ jsx2(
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
  useCallback as useCallback3,
  useEffect as useEffect3,
  useImperativeHandle,
  useRef as useRef3,
  useState as useState3
} from "react";
import { jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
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
    const [morphState, setMorphState] = useState3("idle");
    const [showRetry, setShowRetry] = useState3(false);
    const stateRef = useRef3("idle");
    const inFlightRef = useRef3(false);
    const mountedRef = useRef3(true);
    const autoStartedRef = useRef3(false);
    const onSubmitRef = useRef3(onSubmit);
    const beforeSubmitRef = useRef3(beforeSubmit);
    const onDoneRef = useRef3(onDone);
    const onStateChangeRef = useRef3(onStateChange);
    const disabledRef = useRef3(disabled);
    onSubmitRef.current = onSubmit;
    beforeSubmitRef.current = beforeSubmit;
    onDoneRef.current = onDone;
    onStateChangeRef.current = onStateChange;
    disabledRef.current = disabled;
    useEffect3(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);
    useEffect3(() => {
      setShowRetry(false);
    }, [resetRetryKey]);
    const applyState = useCallback3((next) => {
      stateRef.current = next;
      if (mountedRef.current) {
        setMorphState(next);
      }
      onStateChangeRef.current?.(next);
    }, []);
    const run = useCallback3(async () => {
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
    useEffect3(() => {
      if (!autoStart || autoStartedRef.current) return;
      autoStartedRef.current = true;
      void run();
    }, [autoStart, run]);
    const computedAriaLabel = morphState === "loading" ? loadingLabel : morphState === "success" ? successLabel : morphState === "error" ? errorLabel : showRetry ? retryLabel : ariaLabelProp;
    const variantClass = VARIANT_CLASS[variant];
    const buttonClasses = ["lg-btn", variantClass, className].filter(Boolean).join(" ");
    const wrapClasses = ["lg-wrap", wrapperClassName].filter(Boolean).join(" ");
    return /* @__PURE__ */ jsx3("div", { className: wrapClasses, children: /* @__PURE__ */ jsxs3(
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
          /* @__PURE__ */ jsx3("span", { className: "lg-label", children: showRetry ? retryLabel : children }),
          /* @__PURE__ */ jsx3("span", { className: "lg-spin", "aria-hidden": "true" }),
          /* @__PURE__ */ jsxs3("svg", { className: "lg-icon", viewBox: "0 0 24 24", "aria-hidden": "true", children: [
            /* @__PURE__ */ jsx3("path", { className: "lg-ok", d: "M5 12.5l4.5 4.5L19 7.5" }),
            /* @__PURE__ */ jsx3("path", { className: "lg-no", d: "M7 7l10 10M17 7L7 17" })
          ] })
        ]
      }
    ) });
  }
);

// src/components/ui/Card.tsx
import { jsx as jsx4 } from "react/jsx-runtime";
var VARIANT_CLASSES2 = {
  default: "tactile-card",
  interactive: "tactile-card-interactive",
  selected: "tactile-card-selected",
  subtle: "bg-secondary/50 border border-border"
};
var PADDING_CLASSES = {
  none: "",
  sm: "p-3",
  md: "p-4",
  lg: "p-4 sm:p-5"
};
var RADIUS_CLASSES = {
  sm: "rounded-[14px]",
  md: "rounded-[18px]"
};
function Card({
  as = "div",
  variant = "default",
  padding = "md",
  radius = "md",
  className = "",
  children,
  ...rest
}) {
  const Tag = as;
  return /* @__PURE__ */ jsx4(
    Tag,
    {
      className: `${VARIANT_CLASSES2[variant]} ${RADIUS_CLASSES[radius]} ${PADDING_CLASSES[padding]} ${className}`,
      ...rest,
      children
    }
  );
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

// src/components/ui/Badge.tsx
import { jsx as jsx5, jsxs as jsxs4 } from "react/jsx-runtime";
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

// src/components/ui/Modal.tsx
import { useCallback as useCallback4, useEffect as useEffect5, useId, useRef as useRef5, useState as useState5 } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, X } from "lucide-react";

// src/hooks/usePresenceTransition.ts
import { useEffect as useEffect4, useRef as useRef4, useState as useState4 } from "react";

// src/lib/kpiMotion.ts
function prefersReducedMotion2() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// src/hooks/usePresenceTransition.ts
function usePresenceTransition(open, exitDurationMs = 220) {
  const [rendered, setRendered] = useState4(open);
  const timerRef = useRef4(null);
  useEffect4(() => {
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
import { jsx as jsx6, jsxs as jsxs5 } from "react/jsx-runtime";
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
  const [showDiscardConfirm, setShowDiscardConfirm] = useState5(false);
  const { shouldRender, dataState, isExiting } = usePresenceTransition(open, 200);
  const onCloseRef = useRef5(onClose);
  const isDirtyRef = useRef5(isDirty);
  const submittingRef = useRef5(submitting);
  const blockDismissRef = useRef5(blockDismiss);
  const openRef = useRef5(open);
  const markerIdRef = useRef5(null);
  const pushedHistoryRef = useRef5(false);
  const closedViaPopRef = useRef5(false);
  onCloseRef.current = onClose;
  isDirtyRef.current = isDirty;
  submittingRef.current = submitting;
  blockDismissRef.current = blockDismiss;
  openRef.current = open;
  useEffect5(() => {
    if (!open) {
      setShowDiscardConfirm(false);
    }
  }, [open]);
  useEffect5(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);
  const requestClose = useCallback4((source) => {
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
  const confirmDiscardClose = useCallback4(() => {
    if (submittingRef.current) return;
    setShowDiscardConfirm(false);
    onCloseRef.current();
  }, []);
  useEffect5(() => {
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
  useEffect5(() => {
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
  const modalContent = /* @__PURE__ */ jsx6(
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
      children: /* @__PURE__ */ jsxs5(
        "div",
        {
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": title && !hideHeader ? resolvedTitleId : void 0,
          "aria-label": ariaLabel || (hideHeader ? title : void 0),
          "data-state": dataState,
          onClick: (e) => e.stopPropagation(),
          className: `modal-panel relative w-full ${SIZE_CLASSES2[size]} ${tall ? "h-[88dvh] sm:h-[640px]" : ""} max-h-[90dvh] rounded-t-[20px] sm:rounded-[18px] bg-surface border border-border text-ink shadow-[0_24px_56px_-12px_rgba(11,20,70,0.28)] flex flex-col overflow-hidden`,
          children: [
            /* @__PURE__ */ jsx6("div", { className: "pt-2.5 pb-1 flex justify-center shrink-0 sm:hidden bg-surface", children: /* @__PURE__ */ jsx6("div", { className: "w-10 h-1 rounded-full bg-lilac-soft", "aria-hidden": "true" }) }),
            !hideHeader && /* @__PURE__ */ jsxs5("header", { className: "px-4 sm:px-5 py-3 border-b border-border bg-surface flex items-start justify-between gap-3 shrink-0", children: [
              /* @__PURE__ */ jsxs5("div", { className: "flex items-start sm:items-center gap-2.5 min-w-0 flex-1", children: [
                icon && /* @__PURE__ */ jsx6("div", { className: "w-9 h-9 rounded-[10px] bg-secondary border border-border flex items-center justify-center shrink-0", children: icon }),
                /* @__PURE__ */ jsxs5("div", { className: "min-w-0 flex-1", children: [
                  title && /* @__PURE__ */ jsx6(
                    "h2",
                    {
                      id: resolvedTitleId,
                      className: "font-display text-[15px] font-semibold leading-snug text-ink break-words",
                      children: title
                    }
                  ),
                  subtitle && /* @__PURE__ */ jsx6("p", { className: "text-[12px] text-ink-secondary leading-snug mt-0.5 break-words tabular-nums", children: subtitle })
                ] })
              ] }),
              /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-1.5 shrink-0", children: [
                headerRight,
                /* @__PURE__ */ jsx6(
                  Button,
                  {
                    variant: "secondary",
                    size: "icon",
                    disabled: submitting,
                    onClick: () => requestClose("x"),
                    "aria-label": "Tutup dialog",
                    className: "sm:min-w-[38px] sm:min-h-[38px]",
                    children: /* @__PURE__ */ jsx6(X, { className: "w-4 h-4", strokeWidth: 2 })
                  }
                )
              ] })
            ] }),
            showDiscardConfirm && /* @__PURE__ */ jsxs5(
              "div",
              {
                role: "alertdialog",
                "aria-label": discardTitle,
                className: "mx-4 sm:mx-5 mt-3 p-3.5 rounded-[14px] bg-status-pending-bg border border-status-pending-border space-y-3 shrink-0",
                children: [
                  /* @__PURE__ */ jsxs5("div", { className: "flex items-start gap-2.5", children: [
                    /* @__PURE__ */ jsx6(
                      AlertCircle,
                      {
                        className: "w-4 h-4 text-status-pending shrink-0 mt-0.5",
                        strokeWidth: 2
                      }
                    ),
                    /* @__PURE__ */ jsxs5("div", { className: "min-w-0 space-y-0.5", children: [
                      /* @__PURE__ */ jsx6("p", { className: "text-[13px] font-semibold text-status-pending", children: discardTitle }),
                      /* @__PURE__ */ jsx6("p", { className: "text-[12px] text-ink-secondary leading-snug", children: discardDescription })
                    ] })
                  ] }),
                  /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2", children: [
                    /* @__PURE__ */ jsx6(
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
                    /* @__PURE__ */ jsx6(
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
            /* @__PURE__ */ jsx6(
              "div",
              {
                className: `flex-1 min-h-0 overflow-y-auto overscroll-contain ${noBodyPadding ? "flex flex-col" : "px-4 sm:px-5 py-4 bg-background"}`,
                children
              }
            ),
            footer && /* @__PURE__ */ jsx6("footer", { className: "px-4 sm:px-5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-border bg-surface flex items-center justify-end gap-2 shrink-0", children: footer }),
            !footer && /* @__PURE__ */ jsx6("div", { className: "h-[env(safe-area-inset-bottom)] shrink-0 sm:hidden bg-surface" })
          ]
        }
      )
    }
  );
  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}

// src/components/ui/EmptyState.tsx
import { jsx as jsx7, jsxs as jsxs6 } from "react/jsx-runtime";

// src/components/ui/LoadingSkeleton.tsx
import { jsx as jsx8, jsxs as jsxs7 } from "react/jsx-runtime";
function LoadingSkeleton({
  variant = "card",
  count = 3,
  heightClass,
  className = "",
  ariaLabel = "Memuat data..."
}) {
  if (variant === "line") {
    return /* @__PURE__ */ jsx8("div", { role: "status", "aria-label": ariaLabel, className: `space-y-2 ${className}`, children: Array.from({ length: count }).map((_, idx) => /* @__PURE__ */ jsx8(
      "div",
      {
        className: `${heightClass || "h-4"} rounded-[8px] skeleton-shimmer ${idx === count - 1 && count > 1 ? "w-3/4" : "w-full"}`
      },
      idx
    )) });
  }
  if (variant === "block") {
    return /* @__PURE__ */ jsx8(
      "div",
      {
        role: "status",
        "aria-label": ariaLabel,
        className: `${heightClass || "h-[120px]"} w-full rounded-[14px] skeleton-shimmer ${className}`
      }
    );
  }
  if (variant === "list") {
    return /* @__PURE__ */ jsx8("div", { role: "status", "aria-label": ariaLabel, className: `space-y-2 ${className}`, children: Array.from({ length: count }).map((_, idx) => /* @__PURE__ */ jsxs7(
      "div",
      {
        className: "tactile-card rounded-[14px] p-3.5 space-y-2.5",
        children: [
          /* @__PURE__ */ jsxs7("div", { className: "flex items-center justify-between gap-3", children: [
            /* @__PURE__ */ jsx8("div", { className: "h-4 w-32 rounded-[6px] skeleton-shimmer" }),
            /* @__PURE__ */ jsx8("div", { className: "h-6 w-20 rounded-[8px] skeleton-shimmer" })
          ] }),
          /* @__PURE__ */ jsx8("div", { className: "h-4 w-48 rounded-[6px] skeleton-shimmer" }),
          /* @__PURE__ */ jsx8("div", { className: "h-3.5 w-36 rounded-[6px] skeleton-shimmer" })
        ]
      },
      idx
    )) });
  }
  return /* @__PURE__ */ jsx8("div", { role: "status", "aria-label": ariaLabel, className: `space-y-2.5 ${className}`, children: Array.from({ length: count }).map((_, idx) => /* @__PURE__ */ jsx8(
    "div",
    {
      className: `${heightClass || "h-[112px]"} w-full rounded-[14px] skeleton-shimmer border border-border/60`
    },
    idx
  )) });
}

// src/components/ui/ResponsiveTable.tsx
import { useState as useState9 } from "react";
import { ChevronDown as ChevronDown2 } from "lucide-react";

// src/lib/useHorizontalOverflow.ts
import { useCallback as useCallback5, useEffect as useEffect6, useRef as useRef6, useState as useState6 } from "react";

// src/components/ui/CollapsiblePanel.tsx
import {
  useEffect as useEffect8,
  useRef as useRef8,
  useState as useState8
} from "react";
import { ChevronDown } from "lucide-react";

// src/hooks/useSingleExpanded.ts
import { useCallback as useCallback6, useEffect as useEffect7, useRef as useRef7, useState as useState7 } from "react";
function useCollapsibleMotion(isOpen, options = {}) {
  const expandMs = options.expandMs ?? 220;
  const collapseMs = options.collapseMs ?? 170;
  const lazyMount = options.lazyMount ?? true;
  const [hasOpened, setHasOpened] = useState7(() => isOpen || !lazyMount);
  const [isAnimating, setIsAnimating] = useState7(false);
  const [settledOpen, setSettledOpen] = useState7(isOpen);
  const timerRef = useRef7(null);
  const prevOpenRef = useRef7(isOpen);
  useEffect7(() => {
    if (isOpen && !hasOpened) {
      setHasOpened(true);
    }
  }, [hasOpened, isOpen]);
  useEffect7(() => {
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
    if (prefersReducedMotion2()) {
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
  const handleTransitionEnd = useCallback6(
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

// src/components/ui/CollapsiblePanel.tsx
import { jsx as jsx9, jsxs as jsxs8 } from "react/jsx-runtime";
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
  const contentRef = useRef8(null);
  const [measuredHeight, setMeasuredHeight] = useState8(null);
  useEffect8(() => {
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
      if (prefersReducedMotion2()) {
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
    return /* @__PURE__ */ jsx9(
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
        children: /* @__PURE__ */ jsx9("div", { ref: contentRef, className: innerClassName, children: shouldRenderChildren ? children : null })
      }
    );
  }
  return /* @__PURE__ */ jsx9(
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
      children: /* @__PURE__ */ jsx9(
        "div",
        {
          className: `accordion-panel-inner ${allowOverflow ? "accordion-panel-inner-visible" : ""} ${innerClassName}`,
          children: shouldRenderChildren ? children : null
        }
      )
    }
  );
}
function CollapsibleCard({
  id,
  ariaLabel,
  title,
  subtitle,
  icon,
  metaRight,
  open,
  onToggle,
  containerRef,
  lazyMount = true,
  className = "",
  headerClassName = "",
  bodyClassName = "border-t border-border p-4 space-y-4",
  children
}) {
  const headerId = `${id}-trigger`;
  const panelId = `${id}-panel`;
  return /* @__PURE__ */ jsxs8(
    "section",
    {
      ref: containerRef,
      id,
      "aria-label": ariaLabel,
      "data-open": open ? "true" : "false",
      className: `collapsible-card tactile-card rounded-[18px] scroll-mt-[calc(70px+env(safe-area-inset-top)+1rem)] ${className}`,
      children: [
        /* @__PURE__ */ jsxs8(
          "button",
          {
            id: headerId,
            type: "button",
            "aria-expanded": open,
            "aria-controls": panelId,
            onClick: () => onToggle(!open),
            className: `collapsible-card-header w-full text-left cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-[18px] hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-focus-outline focus-visible:outline-offset-[-2px] ${open ? "rounded-b-none" : ""} ${headerClassName}`,
            children: [
              /* @__PURE__ */ jsxs8("div", { className: "flex items-start gap-2.5 min-w-0", children: [
                /* @__PURE__ */ jsx9("span", { className: "w-8 h-8 rounded-[10px] bg-selected text-primary flex items-center justify-center shrink-0 mt-0.5", children: icon }),
                /* @__PURE__ */ jsxs8("div", { className: "min-w-0 space-y-0.5", children: [
                  /* @__PURE__ */ jsx9("h2", { className: "font-display text-[15px] font-bold text-ink leading-snug", children: title }),
                  subtitle && /* @__PURE__ */ jsx9("div", { className: "text-[12px] text-ink-secondary leading-snug", children: subtitle })
                ] })
              ] }),
              /* @__PURE__ */ jsxs8("div", { className: "flex items-center gap-2 shrink-0 pt-0.5", children: [
                metaRight,
                /* @__PURE__ */ jsx9("span", { className: "w-7 h-7 rounded-[8px] flex items-center justify-center text-primary shrink-0", children: /* @__PURE__ */ jsx9(
                  ChevronDown,
                  {
                    "data-open": open ? "true" : "false",
                    className: "accordion-chevron w-4 h-4",
                    strokeWidth: 2,
                    "aria-hidden": "true"
                  }
                ) })
              ] })
            ]
          }
        ),
        /* @__PURE__ */ jsx9(
          CollapsiblePanel,
          {
            id: panelId,
            open,
            lazyMount,
            role: "region",
            ariaLabelledBy: headerId,
            children: /* @__PURE__ */ jsx9("div", { className: bodyClassName, children })
          }
        )
      ]
    }
  );
}

// src/components/ui/ResponsiveTable.tsx
import { jsx as jsx10, jsxs as jsxs9 } from "react/jsx-runtime";

// src/components/ui/SuccessMark.tsx
import { CheckCircle2 } from "lucide-react";
import { jsx as jsx11, jsxs as jsxs10 } from "react/jsx-runtime";

// src/components/ui/SlidingTabs.tsx
import {
  useCallback as useCallback7,
  useLayoutEffect,
  useRef as useRef9,
  useState as useState10
} from "react";
import { jsx as jsx12, jsxs as jsxs11 } from "react/jsx-runtime";

// src/components/ui/Tooltip.tsx
import { useId as useId2 } from "react";
import { Fragment as Fragment3, jsx as jsx13, jsxs as jsxs12 } from "react/jsx-runtime";

// src/components/ui/Neumorphic.tsx
import { jsx as jsx14, jsxs as jsxs13 } from "react/jsx-runtime";

// src/components/installer/SignedEvidenceImage.tsx
import { useEffect as useEffect9, useState as useState11 } from "react";
import { ImageOff } from "lucide-react";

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

// src/lib/reportResultKpi.ts
var REPORT_RESULT_VALUES = [
  "done",
  "pending",
  "cancel",
  "reschedule"
];
var REPORT_RESULT_SET = new Set(REPORT_RESULT_VALUES);

// src/lib/installerOps.ts
var EVIDENCE_SLOTS = [
  {
    slot: "fat_pole",
    label: "FAT Pole",
    description: "Foto tiang dan boks FAT dari depan dengan kode terlihat jelas.",
    requiredForDone: true
  },
  {
    slot: "fat_attenuation",
    label: "Redaman FAT",
    description: "Foto pengukuran OPM di port FAT.",
    requiredForDone: true
  },
  {
    slot: "fat_port",
    label: "Port FAT",
    description: "Foto sambungan patchcord/port yang digunakan pada FAT.",
    requiredForDone: false
  },
  {
    slot: "customer_install",
    label: "Instalasi Pelanggan",
    description: "Foto hasil pemasangan perangkat ONT/kabel di rumah pelanggan.",
    requiredForDone: false
  },
  {
    slot: "barcode_sn",
    label: "Barcode SN",
    description: "Foto stiker SN/MAC pada bagian belakang atau dus ONT.",
    requiredForDone: false
  },
  {
    slot: "opm",
    label: "OPM Rumah",
    description: "Foto hasil ukur redaman OPM di sisi pelanggan.",
    requiredForDone: false
  },
  {
    slot: "speedtest",
    label: "Speedtest",
    description: "Foto hasil speedtest beserta angka download, upload, dan ping.",
    requiredForDone: false,
    isSpeedtest: true
  },
  {
    slot: "kendala",
    label: "Foto Kendala",
    description: "Dokumentasi hambatan lapangan bila instalasi terkendala.",
    requiredForDone: false,
    isKendala: true
  }
];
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

// src/components/installer/SignedEvidenceImage.tsx
import { jsx as jsx15, jsxs as jsxs14 } from "react/jsx-runtime";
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
    return /* @__PURE__ */ jsx15("div", { className: `${className} bg-hover flex items-center justify-center text-[12px] text-ink-muted`, children: "Memuat foto..." });
  }
  if (failed || !src) {
    return /* @__PURE__ */ jsxs14("div", { className: `${className} bg-hover flex flex-col items-center justify-center gap-1 text-ink-muted text-[12px]`, children: [
      /* @__PURE__ */ jsx15(ImageOff, { className: "w-4 h-4", strokeWidth: 1.75 }),
      /* @__PURE__ */ jsx15("span", { children: "Foto belum tersedia" })
    ] });
  }
  return /* @__PURE__ */ jsx15(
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

// src/components/installer/detail/EvidenceLightboxModal.tsx
import { Fragment as Fragment4, jsx as jsx16, jsxs as jsxs15 } from "react/jsx-runtime";
function formatEvidenceCounter(index, total) {
  return `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
}
function getWrappedEvidenceIndex(currentIndex, delta, total) {
  if (total <= 0) return 0;
  return ((currentIndex + delta) % total + total) % total;
}
function EvidenceLightboxModal({
  open,
  label,
  entries,
  initialIndex = 0,
  entry = null,
  onIndexChange,
  onClose
}) {
  const list = useMemo(() => {
    if (entries && entries.length > 0) return entries;
    return entry ? [entry] : [];
  }, [entries, entry]);
  const [currentIndex, setCurrentIndex] = useState12(initialIndex);
  const [zoomed, setZoomed] = useState12(false);
  const currentIndexRef = useRef10(currentIndex);
  const listLengthRef = useRef10(list.length);
  const onIndexChangeRef = useRef10(onIndexChange);
  currentIndexRef.current = Math.max(0, Math.min(currentIndex, Math.max(0, list.length - 1)));
  listLengthRef.current = list.length;
  onIndexChangeRef.current = onIndexChange;
  useEffect10(() => {
    if (!open) return;
    const clamped = Math.max(0, Math.min(initialIndex, Math.max(0, list.length - 1)));
    currentIndexRef.current = clamped;
    setCurrentIndex(clamped);
    setZoomed(false);
  }, [initialIndex, list.length, open]);
  const navigateBy = useCallback8((delta) => {
    const total = listLengthRef.current;
    if (total <= 1) return;
    const next = getWrappedEvidenceIndex(currentIndexRef.current, delta, total);
    currentIndexRef.current = next;
    setZoomed(false);
    setCurrentIndex(next);
    onIndexChangeRef.current?.(next);
  }, []);
  useEffect10(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === "ArrowLeft" && listLengthRef.current > 1) {
        navigateBy(-1);
      } else if (event.key === "ArrowRight" && listLengthRef.current > 1) {
        navigateBy(1);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [navigateBy, open]);
  if (!open || list.length === 0) return null;
  const safeIndex = Math.max(0, Math.min(currentIndex, list.length - 1));
  const activeEntry = list[safeIndex];
  const hasMultiple = list.length > 1;
  const isQueue = activeEntry.source === "queue";
  const lat = isQueue ? activeEntry.item.lat : activeEntry.record.lat;
  const lng = isQueue ? activeEntry.item.lng : activeEntry.record.lng;
  const accuracyM = isQueue ? activeEntry.item.accuracyM : activeEntry.record.accuracyM;
  const createdAt = isQueue ? activeEntry.item.createdAt : activeEntry.record.createdAt;
  const meta = isQueue ? activeEntry.item.meta : activeEntry.record.meta;
  const capturedIso = meta && typeof meta.captured_at_iso === "string" ? meta.captured_at_iso : createdAt;
  const installerName = meta && typeof meta.installer_name === "string" ? meta.installer_name.trim() : "";
  const speedtest = meta?.speedtest && typeof meta.speedtest === "object" ? meta.speedtest : null;
  const hasCoords = typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng);
  const handlePrev = () => navigateBy(-1);
  const handleNext = () => navigateBy(1);
  const handleToggleZoom = () => setZoomed((prev) => !prev);
  const counterText = formatEvidenceCounter(safeIndex, list.length);
  const subtitleText = isQueue ? "Menunggu sinkronisasi offline" : "Tersimpan di server";
  return /* @__PURE__ */ jsx16(
    Modal,
    {
      open,
      onClose,
      title: label,
      subtitle: subtitleText,
      ariaLabel: `Pratinjau foto ${label}`,
      size: "xl",
      noBodyPadding: true,
      zIndexClass: "z-lightbox",
      headerRight: /* @__PURE__ */ jsx16(
        "span",
        {
          className: "mj-ev-lb-counter",
          "aria-label": `Foto ${safeIndex + 1} dari ${list.length}`,
          children: counterText
        }
      ),
      children: /* @__PURE__ */ jsxs15("div", { className: "mj-ev-lightbox-root", children: [
        /* @__PURE__ */ jsx16("div", { className: "mj-ev-lb-stage-wrap", children: /* @__PURE__ */ jsxs15("div", { className: "mj-ev-lb-stage", children: [
          /* @__PURE__ */ jsx16("div", { "data-zoomed": zoomed ? "true" : void 0, className: "mj-ev-lb-canvas", children: /* @__PURE__ */ jsx16(
            "button",
            {
              type: "button",
              onClick: handleToggleZoom,
              "aria-pressed": zoomed,
              "aria-label": zoomed ? `Perkecil foto ${label}` : `Perbesar foto ${label}`,
              "data-zoomed": zoomed ? "true" : void 0,
              className: "mj-ev-lb-zoom-trigger",
              children: isQueue ? /* @__PURE__ */ jsx16(
                SignedEvidenceImage,
                {
                  blob: activeEntry.item.blob,
                  alt: `Foto ${label} (${safeIndex + 1} dari ${list.length})`,
                  className: zoomed ? "w-full max-w-none h-auto object-contain shrink-0" : "w-full max-h-[52dvh] sm:max-h-[56dvh] object-contain"
                }
              ) : /* @__PURE__ */ jsx16(
                SignedEvidenceImage,
                {
                  storagePath: activeEntry.record.storagePath,
                  alt: `Foto ${label} (${safeIndex + 1} dari ${list.length})`,
                  className: zoomed ? "w-full max-w-none h-auto object-contain shrink-0" : "w-full max-h-[52dvh] sm:max-h-[56dvh] object-contain"
                }
              )
            }
          ) }),
          hasMultiple && /* @__PURE__ */ jsxs15(Fragment4, { children: [
            /* @__PURE__ */ jsx16(
              "button",
              {
                type: "button",
                onClick: handlePrev,
                "aria-label": "Foto sebelumnya",
                className: "mj-ev-lb-nav-side left-3",
                children: /* @__PURE__ */ jsx16(ChevronLeft, { className: "w-5 h-5", strokeWidth: 2 })
              }
            ),
            /* @__PURE__ */ jsx16(
              "button",
              {
                type: "button",
                onClick: handleNext,
                "aria-label": "Foto berikutnya",
                className: "mj-ev-lb-nav-side right-3",
                children: /* @__PURE__ */ jsx16(ChevronRight, { className: "w-5 h-5", strokeWidth: 2 })
              }
            )
          ] })
        ] }) }),
        /* @__PURE__ */ jsxs15("div", { className: "mj-ev-lb-toolbar", children: [
          hasMultiple && /* @__PURE__ */ jsxs15(
            "button",
            {
              type: "button",
              onClick: handlePrev,
              "aria-label": "Foto sebelumnya",
              className: "mj-ev-lb-btn mj-ev-lb-nav-mobile",
              children: [
                /* @__PURE__ */ jsx16(ChevronLeft, { className: "w-4 h-4 shrink-0", strokeWidth: 2 }),
                /* @__PURE__ */ jsx16("span", { className: "hidden min-[380px]:inline", children: "Prev" })
              ]
            }
          ),
          /* @__PURE__ */ jsxs15("div", { className: "flex items-center gap-2 min-w-0", children: [
            /* @__PURE__ */ jsxs15(
              "button",
              {
                type: "button",
                onClick: handleToggleZoom,
                "aria-pressed": zoomed,
                "aria-label": zoomed ? "Perkecil foto" : "Perbesar foto",
                className: "mj-ev-lb-btn",
                children: [
                  zoomed ? /* @__PURE__ */ jsx16(ZoomOut, { className: "w-4 h-4 shrink-0", strokeWidth: 1.85 }) : /* @__PURE__ */ jsx16(ZoomIn, { className: "w-4 h-4 shrink-0", strokeWidth: 1.85 }),
                  /* @__PURE__ */ jsx16("span", { children: zoomed ? "Normal" : "Perbesar" })
                ]
              }
            ),
            /* @__PURE__ */ jsx16("span", { className: "hidden sm:inline-block font-mono text-[11.5px] font-semibold text-ink-secondary tabular-nums px-1", children: zoomed ? "175%" : "100%" })
          ] }),
          hasMultiple && /* @__PURE__ */ jsxs15(Fragment4, { children: [
            /* @__PURE__ */ jsx16("span", { className: "hidden sm:inline-block text-[11.5px] text-ink-secondary tabular-nums", children: "Gunakan tombol panah kiri / kanan untuk navigasi" }),
            /* @__PURE__ */ jsxs15(
              "button",
              {
                type: "button",
                onClick: handleNext,
                "aria-label": "Foto berikutnya",
                className: "mj-ev-lb-btn mj-ev-lb-nav-mobile",
                children: [
                  /* @__PURE__ */ jsx16("span", { className: "hidden min-[380px]:inline", children: "Next" }),
                  /* @__PURE__ */ jsx16(ChevronRight, { className: "w-4 h-4 shrink-0", strokeWidth: 2 })
                ]
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ jsxs15("div", { className: "mj-ev-lb-meta space-y-2 text-[12px]", children: [
          /* @__PURE__ */ jsxs15("div", { className: "flex items-center justify-between gap-3 flex-wrap", children: [
            /* @__PURE__ */ jsxs15("div", { className: "flex items-center gap-2 text-ink tabular-nums min-w-0", children: [
              /* @__PURE__ */ jsx16(Clock, { className: "w-3.5 h-3.5 text-primary shrink-0", strokeWidth: 1.75 }),
              /* @__PURE__ */ jsx16("span", { className: "truncate", children: capturedIso ? formatDateTimeWIB(capturedIso) : "Waktu tidak tercatat" })
            ] }),
            installerName && /* @__PURE__ */ jsxs15("div", { className: "flex items-center gap-1.5 text-ink-secondary min-w-0", children: [
              /* @__PURE__ */ jsx16(User, { className: "w-3.5 h-3.5 text-primary shrink-0", strokeWidth: 1.75 }),
              /* @__PURE__ */ jsx16("span", { className: "truncate", children: installerName })
            ] })
          ] }),
          /* @__PURE__ */ jsxs15("div", { className: "flex items-center justify-between gap-2 flex-wrap", children: [
            /* @__PURE__ */ jsxs15("div", { className: "flex items-center gap-2 text-ink-secondary font-mono text-[11.5px] tabular-nums min-w-0", children: [
              /* @__PURE__ */ jsx16(MapPin, { className: "w-3.5 h-3.5 text-primary shrink-0", strokeWidth: 1.75 }),
              /* @__PURE__ */ jsx16("span", { className: "truncate", children: hasCoords ? `${formatCoords(lat, lng)} \xB7 ${formatAccuracy(accuracyM)}` : "GPS tidak tersedia" })
            ] }),
            hasCoords && /* @__PURE__ */ jsxs15(
              "a",
              {
                href: buildGoogleMapsUrl({ lat, lng }),
                target: "_blank",
                rel: "noreferrer",
                className: "min-h-[44px] sm:min-h-[32px] px-2 -my-1.5 sm:my-0 rounded-[8px] text-[11.5px] font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap",
                children: [
                  /* @__PURE__ */ jsx16("span", { children: "Buka Maps" }),
                  /* @__PURE__ */ jsx16(ExternalLink, { className: "w-3 h-3", strokeWidth: 2 })
                ]
              }
            )
          ] }),
          speedtest && /* @__PURE__ */ jsxs15("div", { className: "pt-2 border-t border-border/80 flex items-center gap-3 font-mono text-[11.5px] text-primary font-semibold tabular-nums flex-wrap", children: [
            /* @__PURE__ */ jsxs15("span", { children: [
              "DL ",
              speedtest.download_mbps ?? "\u2014",
              " Mbps"
            ] }),
            /* @__PURE__ */ jsx16("span", { "aria-hidden": "true", className: "text-lilac-soft", children: "\xB7" }),
            /* @__PURE__ */ jsxs15("span", { children: [
              "UL ",
              speedtest.upload_mbps ?? "\u2014",
              " Mbps"
            ] }),
            /* @__PURE__ */ jsx16("span", { "aria-hidden": "true", className: "text-lilac-soft", children: "\xB7" }),
            /* @__PURE__ */ jsxs15("span", { children: [
              "Ping ",
              speedtest.ping_ms ?? "\u2014",
              " ms"
            ] })
          ] })
        ] })
      ] })
    }
  );
}

// src/components/installer/detail/WoCheckinCard.tsx
import { AlertCircle as AlertCircle3, Camera, CheckCircle2 as CheckCircle23, Clock as Clock3 } from "lucide-react";

// src/components/installer/detail/woDetailUtils.ts
function formatClockTimer(startIso, nowMs) {
  if (!startIso) return "00:00:00";
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return "00:00:00";
  const diffSec = Math.max(0, Math.floor((nowMs - startMs) / 1e3));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor(diffSec % 3600 / 60);
  const secs = diffSec % 60;
  return [hours, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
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

// src/components/installer/detail/PhotoUploadStatus.tsx
import { AlertCircle as AlertCircle2, CheckCircle2 as CheckCircle22, Clock as Clock2, Loader2 as Loader23, RefreshCw } from "lucide-react";
import { Fragment as Fragment5, jsx as jsx17, jsxs as jsxs16 } from "react/jsx-runtime";
function resolvePhotoUploadStatus(entry) {
  if (entry.source === "remote") return "success";
  if (entry.item.status === "uploading") return "uploading";
  if (entry.item.status === "error") return "error";
  return "waiting";
}
function getPhotoUploadStatusLabel(status) {
  switch (status) {
    case "uploading":
      return "Mengunggah\u2026";
    case "success":
      return "Berhasil";
    case "error":
      return "Gagal";
    case "waiting":
    default:
      return "Menunggu";
  }
}
function PhotoUploadStatus({
  entry,
  caption,
  isOnline = true,
  syncing = false,
  onRetry,
  compact = false,
  className = ""
}) {
  const status = resolvePhotoUploadStatus(entry);
  const label = getPhotoUploadStatusLabel(status);
  const errorText = entry.source === "queue" ? entry.item.lastError : null;
  const toneClass = status === "success" ? "text-status-done" : status === "uploading" ? "text-primary" : status === "error" ? "text-status-cancel" : "text-status-pending";
  return /* @__PURE__ */ jsxs16(
    "div",
    {
      className: `flex items-center justify-between gap-2 min-w-0 ${compact ? "px-2 py-1 text-[10.5px]" : "px-2.5 py-1.5 text-[11px]"} ${className}`,
      children: [
        /* @__PURE__ */ jsxs16("div", { className: "min-w-0 flex items-center gap-1.5 flex-wrap", children: [
          /* @__PURE__ */ jsxs16("span", { className: `inline-flex items-center gap-1 font-semibold shrink-0 ${toneClass}`, children: [
            status === "uploading" && /* @__PURE__ */ jsx17(Loader23, { className: "w-3 h-3 animate-spin motion-reduce:animate-none shrink-0", strokeWidth: 2, "aria-hidden": "true" }),
            status === "success" && /* @__PURE__ */ jsx17(CheckCircle22, { className: "w-3 h-3 shrink-0", strokeWidth: 2, "aria-hidden": "true" }),
            status === "error" && /* @__PURE__ */ jsx17(AlertCircle2, { className: "w-3 h-3 shrink-0", strokeWidth: 2, "aria-hidden": "true" }),
            status === "waiting" && /* @__PURE__ */ jsx17(Clock2, { className: "w-3 h-3 shrink-0", strokeWidth: 2, "aria-hidden": "true" }),
            /* @__PURE__ */ jsx17("span", { children: label })
          ] }),
          caption && /* @__PURE__ */ jsxs16(Fragment5, { children: [
            /* @__PURE__ */ jsx17("span", { "aria-hidden": "true", className: "text-border", children: "\xB7" }),
            /* @__PURE__ */ jsx17("span", { className: "text-ink-secondary truncate tabular-nums", children: caption })
          ] }),
          status === "error" && errorText && !compact && /* @__PURE__ */ jsx17("span", { className: "w-full text-[10.5px] text-status-cancel/90 truncate", title: errorText, children: errorText })
        ] }),
        status === "error" && onRetry && /* @__PURE__ */ jsxs16(
          "button",
          {
            type: "button",
            disabled: !isOnline || syncing,
            onClick: (e) => {
              e.stopPropagation();
              onRetry();
            },
            className: "btn-press inline-flex items-center gap-1 shrink-0 min-h-[28px] px-2 rounded-[7px] border border-status-cancel-border bg-status-cancel-bg text-status-cancel text-[11px] font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap",
            children: [
              /* @__PURE__ */ jsx17(
                RefreshCw,
                {
                  className: `w-3 h-3 ${syncing ? "animate-spin motion-reduce:animate-none" : ""}`,
                  strokeWidth: 2,
                  "aria-hidden": "true"
                }
              ),
              /* @__PURE__ */ jsx17("span", { children: syncing ? "Mengirim\u2026" : "Coba Lagi" })
            ]
          }
        )
      ]
    }
  );
}

// src/components/installer/detail/WoCheckinCard.tsx
import { jsx as jsx18, jsxs as jsxs17 } from "react/jsx-runtime";
function WoCheckinCard({
  hasCheckin,
  checkinStatus,
  checkinSubmitting = false,
  checkinStartIso,
  nowMs,
  entries,
  evidenceLoading,
  evidenceError,
  locked,
  isOnline = true,
  syncing = false,
  onRetrySync,
  onOpenCheckinCamera
}) {
  const latestEntry = getLatestCheckinEntry(entries);
  const effectiveStatus = checkinStatus ?? (hasCheckin ? "CHECKIN_CONFIRMED" : "NOT_CHECKED_IN");
  const isConfirmed = effectiveStatus === "CHECKIN_CONFIRMED";
  const isPending = effectiveStatus === "CHECKIN_PENDING";
  const isFailed = effectiveStatus === "CHECKIN_FAILED";
  const buttonBusy = Boolean(checkinSubmitting || isPending);
  return /* @__PURE__ */ jsxs17(
    Card,
    {
      as: "section",
      "aria-label": "Check-In Foto Rumah Pelanggan",
      padding: "md",
      radius: "md",
      className: "space-y-3.5",
      children: [
        /* @__PURE__ */ jsxs17("div", { className: "flex items-start justify-between gap-3", children: [
          /* @__PURE__ */ jsxs17("div", { className: "min-w-0 space-y-0.5", children: [
            /* @__PURE__ */ jsx18("h2", { className: "font-display text-[15px] font-semibold text-ink", children: "Check-In Foto Rumah" }),
            /* @__PURE__ */ jsx18("p", { className: "text-[12.5px] text-ink-secondary leading-relaxed", children: "Ambil foto tampak depan rumah pelanggan langsung dari kamera aplikasi (watermark & GPS otomatis, tanpa galeri)." })
          ] }),
          isConfirmed ? /* @__PURE__ */ jsx18(CheckCircle23, { className: "w-5 h-5 text-status-done shrink-0 mt-0.5", strokeWidth: 2 }) : isFailed ? /* @__PURE__ */ jsx18(AlertCircle3, { className: "w-5 h-5 text-status-cancel shrink-0 mt-0.5", strokeWidth: 2 }) : /* @__PURE__ */ jsx18(Clock3, { className: "w-5 h-5 text-status-pending shrink-0 mt-0.5", strokeWidth: 2 })
        ] }),
        isConfirmed && /* @__PURE__ */ jsxs17("div", { className: "rounded-[12px] bg-status-done-bg border border-status-done-border px-3 py-2 flex items-center justify-between gap-2 text-[12.5px] text-status-done", children: [
          /* @__PURE__ */ jsx18("span", { className: "font-semibold", children: "Check-In aktif" }),
          /* @__PURE__ */ jsxs17("span", { className: "font-code font-bold tabular-nums", children: [
            "Durasi ",
            formatWorkDuration(checkinStartIso, nowMs)
          ] })
        ] }),
        isPending && /* @__PURE__ */ jsx18(
          "div",
          {
            "data-testid": "checkin-pending-banner",
            className: "rounded-[12px] bg-status-pending-bg border border-status-pending-border px-3 py-2 text-[12.5px] text-status-pending font-medium",
            children: "Check-in sedang diunggah atau menunggu konfirmasi server. Bagian laporan tetap terkunci sampai terkonfirmasi."
          }
        ),
        isFailed && /* @__PURE__ */ jsx18(
          "div",
          {
            "data-testid": "checkin-failed-banner",
            className: "rounded-[12px] bg-status-cancel-bg border border-status-cancel-border px-3 py-2 text-[12.5px] text-status-cancel font-medium",
            children: "Check-in gagal dikonfirmasi server. Coba kirim ulang foto antrean atau ambil ulang foto Check-in."
          }
        ),
        !locked && /* @__PURE__ */ jsx18(
          Button,
          {
            variant: isConfirmed ? "secondary" : "primary",
            liquidGlass: true,
            size: "lg",
            fullWidth: true,
            loading: buttonBusy,
            loadingText: checkinSubmitting ? "Memverifikasi Check-In\u2026" : "Menunggu Konfirmasi\u2026",
            disabled: buttonBusy,
            onClick: onOpenCheckinCamera,
            leftIcon: /* @__PURE__ */ jsx18(Camera, { className: "w-4.5 h-4.5", strokeWidth: 1.75 }),
            children: isConfirmed ? "Ambil Ulang Foto Check-In" : isFailed ? "Ambil Ulang Foto Check-In" : "CHECK IN Sekarang"
          }
        ),
        evidenceLoading && /* @__PURE__ */ jsx18(LoadingSkeleton, { variant: "block", heightClass: "h-28", ariaLabel: "Memuat foto check-in..." }),
        evidenceError && /* @__PURE__ */ jsx18("p", { className: "text-[12px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[10px] px-3 py-2", children: evidenceError }),
        latestEntry && /* @__PURE__ */ jsx18("div", { className: "pt-1", children: latestEntry.source === "queue" ? /* @__PURE__ */ jsxs17(
          "div",
          {
            "data-testid": "checkin-latest-photo",
            className: "rounded-[14px] border border-status-pending-border bg-status-pending-bg overflow-hidden",
            children: [
              /* @__PURE__ */ jsx18(
                SignedEvidenceImage,
                {
                  blob: latestEntry.item.blob,
                  alt: "Foto check-in antrean offline",
                  className: "w-full h-44 object-cover"
                }
              ),
              /* @__PURE__ */ jsx18(
                PhotoUploadStatus,
                {
                  entry: latestEntry,
                  isOnline,
                  syncing,
                  onRetry: onRetrySync,
                  caption: `${formatDateTimeWIB(
                    typeof latestEntry.item.meta?.captured_at_iso === "string" ? latestEntry.item.meta.captured_at_iso : latestEntry.item.createdAt
                  )} \xB7 ${formatCoords(latestEntry.item.lat, latestEntry.item.lng)} (${formatAccuracy(
                    latestEntry.item.accuracyM
                  )})`
                }
              )
            ]
          },
          latestEntry.item.id
        ) : /* @__PURE__ */ jsxs17(
          "div",
          {
            "data-testid": "checkin-latest-photo",
            className: "rounded-[14px] border border-border bg-secondary/60 overflow-hidden",
            children: [
              /* @__PURE__ */ jsx18(
                SignedEvidenceImage,
                {
                  storagePath: latestEntry.record.storagePath,
                  alt: "Foto check-in rumah pelanggan",
                  className: "w-full h-44 object-cover"
                }
              ),
              /* @__PURE__ */ jsx18(
                PhotoUploadStatus,
                {
                  entry: latestEntry,
                  caption: `${latestEntry.record.createdAt || typeof latestEntry.record.meta?.captured_at_iso === "string" ? formatDateTimeWIB(
                    typeof latestEntry.record.meta?.captured_at_iso === "string" ? latestEntry.record.meta.captured_at_iso : latestEntry.record.createdAt || ""
                  ) : "Baru saja"} \xB7 ${formatCoords(latestEntry.record.lat, latestEntry.record.lng)} (${formatAccuracy(
                    latestEntry.record.accuracyM
                  )})`
                }
              )
            ]
          },
          latestEntry.record.id
        ) })
      ]
    }
  );
}

// src/components/installer/detail/WoEvidenceSection.tsx
import { useState as useState13 } from "react";
import {
  Activity,
  AlertTriangle,
  Cable,
  Camera as Camera2,
  CheckCircle2 as CheckCircle24,
  Clock as Clock4,
  Gauge,
  Home,
  Radio,
  ScanBarcode,
  Wifi,
  ZoomIn as ZoomIn2
} from "lucide-react";
import { Fragment as Fragment6, jsx as jsx19, jsxs as jsxs18 } from "react/jsx-runtime";
function getSlotIcon(slot) {
  switch (slot) {
    case "fat_pole":
      return Radio;
    case "fat_attenuation":
      return Gauge;
    case "fat_port":
      return Cable;
    case "customer_install":
      return Home;
    case "barcode_sn":
      return ScanBarcode;
    case "opm":
      return Activity;
    case "speedtest":
      return Wifi;
    case "kendala":
      return AlertTriangle;
    default:
      return Camera2;
  }
}
function getEntryCaption(entry) {
  if (entry.source === "queue") return "Antrean offline";
  const sp = entry.record.meta?.speedtest && typeof entry.record.meta.speedtest === "object" ? entry.record.meta.speedtest : null;
  if (sp) {
    return `DL ${sp.download_mbps ?? "\u2014"} \xB7 UL ${sp.upload_mbps ?? "\u2014"} \xB7 ${sp.ping_ms ?? "\u2014"}ms`;
  }
  return entry.record.createdAt ? formatDateTimeWIB(entry.record.createdAt) : "Tersimpan";
}
function WoEvidenceSection({
  slotItemsMap,
  hasCheckin,
  mandatoryFilled,
  mandatoryTotal,
  totalFilled,
  totalSlots,
  draft,
  locked,
  isOnline = true,
  syncing = false,
  onRetrySync,
  onUpdateDraft,
  onOpenCamera,
  onScrollToCheckin,
  open: controlledOpen,
  onToggleOpen
}) {
  const [internalOpen, setInternalOpen] = useState13(true);
  const isOpen = controlledOpen ?? internalOpen;
  const handleToggle = (nextOpen) => {
    if (onToggleOpen) onToggleOpen(nextOpen);
    else setInternalOpen(nextOpen);
  };
  const [lightbox, setLightbox] = useState13(null);
  const requiredSlots = EVIDENCE_SLOTS.filter((d) => d.requiredForDone);
  const optionalSlots = EVIDENCE_SLOTS.filter((d) => !d.requiredForDone && !d.isKendala);
  const kendalaSlots = EVIDENCE_SLOTS.filter((d) => d.isKendala);
  const mandatoryReady = mandatoryFilled >= mandatoryTotal;
  const totalPct = totalSlots > 0 ? Math.min(100, Math.round(totalFilled / totalSlots * 100)) : 0;
  const mandatoryChecklist = [
    {
      key: "checkin",
      label: "Check-In Rumah",
      done: hasCheckin,
      onClick: onScrollToCheckin
    },
    ...requiredSlots.map((def) => ({
      key: def.slot,
      label: def.label,
      done: (slotItemsMap.get(def.slot)?.length ?? 0) > 0,
      onClick: locked ? void 0 : () => onOpenCamera(def.slot, def.label)
    }))
  ];
  const renderSlotCard = (def, spanFull = false) => {
    const entries = slotItemsMap.get(def.slot) ?? [];
    const filled = entries.length > 0;
    const primaryEntry = entries[0] ?? null;
    const extraEntries = entries.slice(1);
    const queuedCount = entries.filter((e) => e.source === "queue").length;
    const Icon = getSlotIcon(def.slot);
    const cardTone = def.isKendala ? filled ? "border-status-pending-border bg-status-pending-bg/70" : "border-border bg-secondary/45" : def.requiredForDone ? filled ? "border-status-done-border bg-status-done-bg/60" : "border-status-cancel-border bg-status-cancel-bg/60" : filled ? "border-status-done-border bg-status-done-bg/45" : "border-border bg-secondary/45";
    const iconTone = def.isKendala ? "bg-status-pending-bg border-status-pending-border text-status-pending" : def.requiredForDone ? filled ? "bg-status-done-bg border-status-done-border text-status-done" : "bg-status-cancel-bg border-status-cancel-border text-status-cancel" : filled ? "bg-status-done-bg border-status-done-border text-status-done" : "bg-selected border-lilac-soft text-primary";
    const statusText = def.requiredForDone ? filled ? `Wajib \xB7 ${entries.length} foto` : "Wajib \xB7 Belum" : def.isKendala ? filled ? `Kendala \xB7 ${entries.length} foto` : "Kendala \xB7 Opsional" : filled ? `Terisi \xB7 ${entries.length} foto` : "Opsional";
    const statusColor = def.requiredForDone ? filled ? "text-status-done" : "text-status-cancel" : def.isKendala ? "text-status-pending" : filled ? "text-status-done" : "text-ink-secondary";
    return /* @__PURE__ */ jsxs18(
      "article",
      {
        className: `rounded-[14px] border p-3 flex flex-col justify-between gap-2.5 transition-colors min-w-0 ${cardTone} ${spanFull ? "sm:col-span-2" : ""}`,
        children: [
          /* @__PURE__ */ jsxs18("div", { className: "space-y-2.5", children: [
            /* @__PURE__ */ jsxs18("div", { className: "flex items-start gap-2.5 min-w-0", children: [
              /* @__PURE__ */ jsx19(
                "span",
                {
                  className: `w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 mt-0.5 ${iconTone}`,
                  children: /* @__PURE__ */ jsx19(Icon, { className: "w-4 h-4", strokeWidth: 1.75 })
                }
              ),
              /* @__PURE__ */ jsxs18("div", { className: "min-w-0 flex-1 space-y-0.5", children: [
                /* @__PURE__ */ jsxs18("div", { className: "flex items-center justify-between gap-1.5", children: [
                  /* @__PURE__ */ jsx19("h3", { className: "text-[13px] font-bold text-ink leading-snug truncate", children: def.label }),
                  filled ? /* @__PURE__ */ jsx19(
                    CheckCircle24,
                    {
                      className: `w-4 h-4 shrink-0 ${def.isKendala ? "text-status-pending" : "text-status-done"}`,
                      strokeWidth: 2
                    }
                  ) : null
                ] }),
                /* @__PURE__ */ jsxs18("div", { className: "flex items-center gap-1.5 flex-wrap text-[11px] font-semibold tabular-nums", children: [
                  /* @__PURE__ */ jsx19("span", { className: statusColor, children: statusText }),
                  queuedCount > 0 && /* @__PURE__ */ jsxs18(Fragment6, { children: [
                    /* @__PURE__ */ jsx19("span", { "aria-hidden": "true", className: "text-lilac-soft", children: "\xB7" }),
                    /* @__PURE__ */ jsxs18("span", { className: "text-status-pending inline-flex items-center gap-0.5", children: [
                      /* @__PURE__ */ jsx19(Clock4, { className: "w-3 h-3", strokeWidth: 2 }),
                      /* @__PURE__ */ jsxs18("span", { children: [
                        queuedCount,
                        " antrean"
                      ] })
                    ] })
                  ] })
                ] }),
                /* @__PURE__ */ jsx19("p", { className: "text-[11.5px] text-ink-secondary leading-snug", children: def.description })
              ] })
            ] }),
            def.isSpeedtest && /* @__PURE__ */ jsxs18("div", { className: "pt-2.5 border-t border-border space-y-1.5", children: [
              /* @__PURE__ */ jsxs18("div", { className: "grid grid-cols-3 gap-2", children: [
                /* @__PURE__ */ jsxs18("label", { className: "block space-y-1", children: [
                  /* @__PURE__ */ jsx19("span", { className: "text-[11px] font-medium text-ink-secondary", children: "Download" }),
                  /* @__PURE__ */ jsxs18("div", { className: "relative", children: [
                    /* @__PURE__ */ jsx19(
                      "input",
                      {
                        type: "number",
                        inputMode: "decimal",
                        step: "0.1",
                        min: "0",
                        disabled: locked,
                        value: draft.speedtestDownload,
                        onChange: (e) => onUpdateDraft({ speedtestDownload: e.target.value }),
                        placeholder: "0",
                        className: "neu-input w-full min-h-[44px] sm:min-h-[40px] pl-2.5 pr-11 text-[13px] font-mono tabular-nums"
                      }
                    ),
                    /* @__PURE__ */ jsx19("span", { className: "pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-ink-muted", children: "Mbps" })
                  ] })
                ] }),
                /* @__PURE__ */ jsxs18("label", { className: "block space-y-1", children: [
                  /* @__PURE__ */ jsx19("span", { className: "text-[11px] font-medium text-ink-secondary", children: "Upload" }),
                  /* @__PURE__ */ jsxs18("div", { className: "relative", children: [
                    /* @__PURE__ */ jsx19(
                      "input",
                      {
                        type: "number",
                        inputMode: "decimal",
                        step: "0.1",
                        min: "0",
                        disabled: locked,
                        value: draft.speedtestUpload,
                        onChange: (e) => onUpdateDraft({ speedtestUpload: e.target.value }),
                        placeholder: "0",
                        className: "neu-input w-full min-h-[44px] sm:min-h-[40px] pl-2.5 pr-11 text-[13px] font-mono tabular-nums"
                      }
                    ),
                    /* @__PURE__ */ jsx19("span", { className: "pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-ink-muted", children: "Mbps" })
                  ] })
                ] }),
                /* @__PURE__ */ jsxs18("label", { className: "block space-y-1", children: [
                  /* @__PURE__ */ jsx19("span", { className: "text-[11px] font-medium text-ink-secondary", children: "Ping" }),
                  /* @__PURE__ */ jsxs18("div", { className: "relative", children: [
                    /* @__PURE__ */ jsx19(
                      "input",
                      {
                        type: "number",
                        inputMode: "numeric",
                        step: "1",
                        min: "0",
                        disabled: locked,
                        value: draft.speedtestPing,
                        onChange: (e) => onUpdateDraft({ speedtestPing: e.target.value }),
                        placeholder: "0",
                        className: "neu-input w-full min-h-[44px] sm:min-h-[40px] pl-2.5 pr-7 text-[13px] font-mono tabular-nums"
                      }
                    ),
                    /* @__PURE__ */ jsx19("span", { className: "pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-ink-muted", children: "ms" })
                  ] })
                ] })
              ] }),
              /* @__PURE__ */ jsx19("p", { className: "text-[11px] text-ink-secondary", children: "Isi angka speedtest sebelum menekan tombol Foto agar ikut tersimpan di metadata bukti." })
            ] }),
            primaryEntry ? /* @__PURE__ */ jsxs18("div", { className: "space-y-2.5", children: [
              (() => {
                const isPrimaryQueue = primaryEntry.source === "queue";
                const primaryStatus = resolvePhotoUploadStatus(primaryEntry);
                const isPrimaryActive = lightbox?.slot === def.slot && lightbox?.index === 0;
                const primaryStateClass = primaryStatus === "error" ? "mj-ev-frame-error" : isPrimaryQueue ? "mj-ev-frame-queue" : "";
                return /* @__PURE__ */ jsxs18(
                  "div",
                  {
                    "data-active": isPrimaryActive ? "true" : void 0,
                    className: `mj-ev-frame mj-ev-frame-primary ${primaryStateClass}`,
                    children: [
                      /* @__PURE__ */ jsx19(
                        "button",
                        {
                          type: "button",
                          onClick: () => setLightbox({ slot: def.slot, label: def.label, entries, index: 0 }),
                          "aria-label": `Lihat foto utama ${def.label}`,
                          "aria-current": isPrimaryActive ? "true" : void 0,
                          className: "mj-ev-frame-btn text-left",
                          children: /* @__PURE__ */ jsx19("span", { className: "mj-ev-frame-media", children: isPrimaryQueue ? /* @__PURE__ */ jsx19(
                            SignedEvidenceImage,
                            {
                              blob: primaryEntry.item.blob,
                              alt: `Foto ${def.label} menunggu sinkron`,
                              className: `w-full object-cover ${spanFull ? "h-40 sm:h-44" : "h-32 sm:h-36"}`
                            }
                          ) : /* @__PURE__ */ jsx19(
                            SignedEvidenceImage,
                            {
                              storagePath: primaryEntry.record.storagePath,
                              alt: `Foto ${def.label}`,
                              className: `w-full object-cover ${spanFull ? "h-40 sm:h-44" : "h-32 sm:h-36"}`
                            }
                          ) })
                        }
                      ),
                      /* @__PURE__ */ jsxs18("div", { className: "mj-ev-frame-status flex items-center justify-between gap-1 min-w-0", children: [
                        /* @__PURE__ */ jsx19(
                          PhotoUploadStatus,
                          {
                            entry: primaryEntry,
                            caption: primaryEntry.source === "remote" ? getEntryCaption(primaryEntry) : void 0,
                            isOnline,
                            syncing,
                            onRetry: onRetrySync,
                            className: "flex-1 min-w-0"
                          }
                        ),
                        primaryStatus !== "error" && /* @__PURE__ */ jsx19("span", { "aria-hidden": "true", className: "mj-ev-zoom-cue mr-1", children: /* @__PURE__ */ jsx19(ZoomIn2, { className: "w-3.5 h-3.5", strokeWidth: 1.9 }) })
                      ] })
                    ]
                  }
                );
              })(),
              extraEntries.length > 0 && /* @__PURE__ */ jsx19("div", { className: `grid gap-2 ${spanFull ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-3"}`, children: extraEntries.map((entry, idx) => {
                const realIndex = idx + 1;
                const isQueue = entry.source === "queue";
                const visualStatus = resolvePhotoUploadStatus(entry);
                const isExtraActive = lightbox?.slot === def.slot && lightbox?.index === realIndex;
                const extraStateClass = visualStatus === "error" ? "mj-ev-frame-error" : isQueue ? "mj-ev-frame-queue" : "";
                return /* @__PURE__ */ jsxs18(
                  "div",
                  {
                    "data-active": isExtraActive ? "true" : void 0,
                    className: `mj-ev-frame mj-ev-frame-thumb ${extraStateClass}`,
                    children: [
                      /* @__PURE__ */ jsx19(
                        "button",
                        {
                          type: "button",
                          onClick: () => setLightbox({
                            slot: def.slot,
                            label: def.label,
                            entries,
                            index: realIndex
                          }),
                          "aria-label": `Lihat foto ${def.label} ke-${realIndex + 1}`,
                          "aria-current": isExtraActive ? "true" : void 0,
                          className: "mj-ev-frame-btn",
                          children: /* @__PURE__ */ jsx19("span", { className: "mj-ev-frame-media", children: isQueue ? /* @__PURE__ */ jsx19(
                            SignedEvidenceImage,
                            {
                              blob: entry.item.blob,
                              alt: `Foto ${def.label} ${realIndex + 1} antrean`,
                              className: "w-full h-14 min-h-[44px] object-cover"
                            }
                          ) : /* @__PURE__ */ jsx19(
                            SignedEvidenceImage,
                            {
                              storagePath: entry.record.storagePath,
                              alt: `Foto ${def.label} ${realIndex + 1}`,
                              className: "w-full h-14 min-h-[44px] object-cover"
                            }
                          ) })
                        }
                      ),
                      /* @__PURE__ */ jsx19(
                        PhotoUploadStatus,
                        {
                          entry,
                          compact: true,
                          isOnline,
                          syncing,
                          onRetry: onRetrySync,
                          className: "mj-ev-frame-status"
                        }
                      )
                    ]
                  },
                  isQueue ? entry.item.id : entry.record.id
                );
              }) })
            ] }) : locked ? /* @__PURE__ */ jsx19("div", { className: "h-24 rounded-[10px] border border-dashed border-border bg-surface/65 flex items-center justify-center text-[11.5px] text-ink-secondary", children: "Belum ada foto" }) : /* @__PURE__ */ jsxs18(
              "button",
              {
                type: "button",
                onClick: () => onOpenCamera(def.slot, def.label),
                className: `w-full h-24 rounded-[10px] border border-dashed flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${def.requiredForDone ? "border-status-cancel-border bg-surface/85 hover:bg-status-cancel-bg text-status-cancel" : def.isKendala ? "border-status-pending-border bg-surface/85 hover:bg-status-pending-bg text-status-pending" : "border-lilac-soft bg-surface/85 hover:bg-selected/60 text-primary"}`,
                children: [
                  /* @__PURE__ */ jsx19(Camera2, { className: "w-5 h-5", strokeWidth: 1.75 }),
                  /* @__PURE__ */ jsxs18("span", { className: "text-[12px] font-semibold", children: [
                    "Ambil Foto ",
                    def.label
                  ] })
                ]
              }
            )
          ] }),
          !locked && /* @__PURE__ */ jsx19(
            Button,
            {
              type: "button",
              variant: def.requiredForDone && !filled ? "primary" : "secondary",
              size: "sm",
              fullWidth: true,
              leftIcon: /* @__PURE__ */ jsx19(Camera2, { className: "w-3.5 h-3.5 shrink-0", strokeWidth: 1.75 }),
              onClick: () => onOpenCamera(def.slot, def.label),
              children: filled ? "Tambah Foto" : "Buka Kamera"
            }
          )
        ]
      },
      def.slot
    );
  };
  return /* @__PURE__ */ jsxs18(Fragment6, { children: [
    /* @__PURE__ */ jsxs18(
      CollapsibleCard,
      {
        id: "section-evidence",
        ariaLabel: "Bukti Foto Fisik",
        title: "Bukti Foto Fisik",
        subtitle: "Ambil foto langsung dari kamera aplikasi (watermark & GPS otomatis, tanpa galeri). Ketuk foto untuk pratinjau lightbox.",
        icon: /* @__PURE__ */ jsx19(Camera2, { className: "w-4 h-4", strokeWidth: 1.75 }),
        metaRight: /* @__PURE__ */ jsxs18(
          "span",
          {
            className: `font-mono text-[12px] font-bold tabular-nums shrink-0 whitespace-nowrap ${mandatoryReady ? "text-status-done" : "text-status-pending"}`,
            children: [
              mandatoryFilled,
              "/",
              mandatoryTotal,
              " Wajib"
            ]
          }
        ),
        open: isOpen,
        onToggle: handleToggle,
        lazyMount: true,
        bodyClassName: "border-t border-border p-4 space-y-4",
        children: [
          /* @__PURE__ */ jsxs18("div", { className: "space-y-3 pb-3 border-b border-border", children: [
            /* @__PURE__ */ jsxs18("div", { className: "space-y-1.5", children: [
              /* @__PURE__ */ jsxs18("div", { className: "flex items-center justify-between text-[11.5px] tabular-nums", children: [
                /* @__PURE__ */ jsx19("span", { className: "font-medium text-ink-secondary", children: "Kelengkapan seluruh slot foto" }),
                /* @__PURE__ */ jsxs18("span", { className: "font-mono font-bold text-primary", children: [
                  totalFilled,
                  "/",
                  totalSlots,
                  " (",
                  totalPct,
                  "%)"
                ] })
              ] }),
              /* @__PURE__ */ jsx19(
                "div",
                {
                  role: "progressbar",
                  "aria-valuenow": totalPct,
                  "aria-valuemin": 0,
                  "aria-valuemax": 100,
                  "aria-label": "Kelengkapan foto bukti",
                  className: "h-2 rounded-full bg-secondary border border-border overflow-hidden",
                  children: /* @__PURE__ */ jsx19(
                    "svg",
                    {
                      className: "w-full h-full block",
                      viewBox: "0 0 100 8",
                      preserveAspectRatio: "none",
                      "aria-hidden": "true",
                      children: /* @__PURE__ */ jsx19(
                        "rect",
                        {
                          x: "0",
                          y: "0",
                          width: totalPct,
                          height: "8",
                          rx: "4",
                          className: mandatoryReady ? "fill-status-done" : "fill-primary"
                        }
                      )
                    }
                  )
                }
              )
            ] }),
            /* @__PURE__ */ jsx19("div", { className: "grid grid-cols-3 gap-2", children: mandatoryChecklist.map((item) => {
              const content = /* @__PURE__ */ jsxs18(Fragment6, { children: [
                item.done ? /* @__PURE__ */ jsx19(CheckCircle24, { className: "w-3.5 h-3.5 text-status-done shrink-0", strokeWidth: 2 }) : /* @__PURE__ */ jsx19(Clock4, { className: "w-3.5 h-3.5 text-status-pending shrink-0", strokeWidth: 2 }),
                /* @__PURE__ */ jsx19("span", { className: "truncate", children: item.label })
              ] });
              const cls = `min-h-[44px] sm:min-h-[38px] px-2 rounded-[10px] border text-[11px] font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors ${item.done ? "bg-status-done-bg border-status-done-border text-status-done" : "bg-status-pending-bg border-status-pending-border text-status-pending"}`;
              return item.onClick ? /* @__PURE__ */ jsx19(
                "button",
                {
                  type: "button",
                  onClick: item.onClick,
                  className: `${cls} cursor-pointer hover:opacity-90`,
                  children: content
                },
                item.key
              ) : /* @__PURE__ */ jsx19("div", { className: cls, children: content }, item.key);
            }) })
          ] }),
          /* @__PURE__ */ jsxs18("div", { className: "space-y-2.5", children: [
            /* @__PURE__ */ jsxs18("div", { className: "flex items-center justify-between gap-2", children: [
              /* @__PURE__ */ jsx19("h3", { className: "text-[12px] font-bold text-primary", children: "Wajib untuk Completed" }),
              /* @__PURE__ */ jsxs18("span", { className: "text-[11px] font-mono tabular-nums text-ink-secondary", children: [
                requiredSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length,
                "/",
                requiredSlots.length
              ] })
            ] }),
            /* @__PURE__ */ jsx19("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch", children: requiredSlots.map((def) => renderSlotCard(def)) })
          ] }),
          /* @__PURE__ */ jsxs18("div", { className: "space-y-2.5 pt-3 border-t border-border", children: [
            /* @__PURE__ */ jsxs18("div", { className: "flex items-center justify-between gap-2", children: [
              /* @__PURE__ */ jsx19("h3", { className: "text-[12px] font-bold text-primary", children: "Dokumentasi Instalasi (Opsional)" }),
              /* @__PURE__ */ jsxs18("span", { className: "text-[11px] font-mono tabular-nums text-ink-secondary", children: [
                optionalSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length,
                "/",
                optionalSlots.length
              ] })
            ] }),
            /* @__PURE__ */ jsx19("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch", children: optionalSlots.map((def) => renderSlotCard(def, Boolean(def.isSpeedtest))) })
          ] }),
          kendalaSlots.length > 0 && /* @__PURE__ */ jsxs18("div", { className: "space-y-2.5 pt-3 border-t border-border", children: [
            /* @__PURE__ */ jsxs18("div", { className: "flex items-center justify-between gap-2", children: [
              /* @__PURE__ */ jsx19("h3", { className: "text-[12px] font-bold text-status-pending", children: "Dokumentasi Kendala" }),
              /* @__PURE__ */ jsxs18("span", { className: "text-[11px] font-mono tabular-nums text-ink-secondary", children: [
                kendalaSlots.filter((s) => (slotItemsMap.get(s.slot)?.length ?? 0) > 0).length,
                "/",
                kendalaSlots.length
              ] })
            ] }),
            /* @__PURE__ */ jsx19("div", { className: "grid grid-cols-1 gap-2.5", children: kendalaSlots.map((def) => renderSlotCard(def, true)) })
          ] })
        ]
      }
    ),
    /* @__PURE__ */ jsx19(
      EvidenceLightboxModal,
      {
        open: Boolean(lightbox),
        label: lightbox?.label ?? "",
        entries: lightbox?.entries ?? [],
        initialIndex: lightbox?.index ?? 0,
        onIndexChange: (nextIndex) => setLightbox((prev) => prev ? { ...prev, index: nextIndex } : prev),
        onClose: () => setLightbox(null)
      }
    )
  ] });
}

// src/components/installer/detail/WoTechnicalSection.tsx
import { useState as useState14 } from "react";
import {
  Activity as Activity2,
  Package,
  ScanBarcode as ScanBarcode2,
  SlidersHorizontal,
  X as X2
} from "lucide-react";
import { jsx as jsx20, jsxs as jsxs19 } from "react/jsx-runtime";
function WoTechnicalSection({
  draft,
  locked,
  draftSaving = false,
  draftSavedAt = null,
  draftError = null,
  onUpdateDraft,
  onOpenScanner
}) {
  const filledCount = [
    draft.snOnt.trim(),
    draft.opmDbm.trim(),
    draft.materials.trim()
  ].filter(Boolean).length;
  const draftLabel = draftError ? draftError : draftSaving ? "Menyimpan draft..." : draftSavedAt ? `Draft tersimpan \xB7 ${formatDateTimeWIB(draftSavedAt)}` : "Draft tersimpan otomatis di perangkat.";
  const [open, setOpen] = useState14(true);
  return /* @__PURE__ */ jsxs19(
    CollapsibleCard,
    {
      id: "section-technical",
      ariaLabel: "Technical Information",
      title: "Technical Information",
      subtitle: /* @__PURE__ */ jsxs19("span", { className: "block space-y-0.5", children: [
        /* @__PURE__ */ jsx20("span", { className: "block", children: "Data perangkat ONT, redaman, dan material." }),
        /* @__PURE__ */ jsx20(
          "span",
          {
            className: `block text-[11px] tabular-nums leading-snug ${draftError ? "text-status-cancel font-medium" : "text-ink-muted"}`,
            children: draftLabel
          }
        )
      ] }),
      icon: /* @__PURE__ */ jsx20(SlidersHorizontal, { className: "w-4 h-4", strokeWidth: 1.75 }),
      metaRight: /* @__PURE__ */ jsxs19("span", { className: "font-mono text-[12px] font-bold text-primary tabular-nums shrink-0 whitespace-nowrap", children: [
        filledCount,
        "/3 terisi"
      ] }),
      open,
      onToggle: setOpen,
      lazyMount: true,
      bodyClassName: "border-t border-border p-4 space-y-4",
      children: [
        /* @__PURE__ */ jsxs19("div", { className: "grid grid-cols-1 sm:grid-cols-[1.45fr_1fr] gap-3.5 items-start", children: [
          /* @__PURE__ */ jsxs19("div", { className: "space-y-1.5 min-w-0", children: [
            /* @__PURE__ */ jsxs19(
              "label",
              {
                htmlFor: "wo-sn-ont",
                className: "flex items-center gap-1.5 text-[12.5px] font-semibold text-ink",
                children: [
                  /* @__PURE__ */ jsx20(ScanBarcode2, { className: "w-3.5 h-3.5 text-primary shrink-0", strokeWidth: 1.75 }),
                  /* @__PURE__ */ jsx20("span", { children: "SN / MAC ONT" })
                ]
              }
            ),
            /* @__PURE__ */ jsxs19("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsxs19("div", { className: "relative flex-1 min-w-0", children: [
                /* @__PURE__ */ jsx20(
                  "input",
                  {
                    id: "wo-sn-ont",
                    type: "text",
                    autoCapitalize: "characters",
                    autoCorrect: "off",
                    spellCheck: false,
                    disabled: locked,
                    value: draft.snOnt,
                    onChange: (e) => onUpdateDraft({ snOnt: e.target.value }),
                    placeholder: "Scan barcode / ketik manual",
                    className: "neu-input w-full min-h-[44px] pl-3 pr-9 text-[13.5px] font-mono"
                  }
                ),
                !locked && draft.snOnt && /* @__PURE__ */ jsx20(
                  "button",
                  {
                    type: "button",
                    onClick: () => onUpdateDraft({ snOnt: "" }),
                    "aria-label": "Hapus SN ONT",
                    className: "absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[8px] text-ink-secondary hover:bg-selected hover:text-primary flex items-center justify-center cursor-pointer transition-colors",
                    children: /* @__PURE__ */ jsx20(X2, { className: "w-3.5 h-3.5", strokeWidth: 2 })
                  }
                )
              ] }),
              !locked && /* @__PURE__ */ jsx20(
                Button,
                {
                  type: "button",
                  variant: "primary",
                  liquidGlass: true,
                  size: "md",
                  onClick: onOpenScanner,
                  leftIcon: /* @__PURE__ */ jsx20(ScanBarcode2, { className: "w-4 h-4 shrink-0", strokeWidth: 1.75 }),
                  className: "shrink-0",
                  children: "Scan"
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ jsxs19("div", { className: "space-y-1.5 min-w-0", children: [
            /* @__PURE__ */ jsxs19(
              "label",
              {
                htmlFor: "wo-opm-dbm",
                className: "flex items-center gap-1.5 text-[12.5px] font-semibold text-ink",
                children: [
                  /* @__PURE__ */ jsx20(Activity2, { className: "w-3.5 h-3.5 text-primary shrink-0", strokeWidth: 1.75 }),
                  /* @__PURE__ */ jsx20("span", { children: "Redaman OPM" })
                ]
              }
            ),
            /* @__PURE__ */ jsxs19("div", { className: "relative", children: [
              /* @__PURE__ */ jsx20(
                "input",
                {
                  id: "wo-opm-dbm",
                  type: "text",
                  inputMode: "decimal",
                  disabled: locked,
                  value: draft.opmDbm,
                  onChange: (e) => onUpdateDraft({ opmDbm: e.target.value }),
                  placeholder: "Contoh: -18.5",
                  className: "neu-input w-full min-h-[44px] pl-3 pr-14 text-[13.5px] font-mono tabular-nums"
                }
              ),
              /* @__PURE__ */ jsx20("span", { className: "pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-mono font-semibold text-ink-secondary", children: "dBm" })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxs19("div", { className: "space-y-1.5 pt-1 border-t border-border", children: [
          /* @__PURE__ */ jsxs19(
            "label",
            {
              htmlFor: "wo-materials",
              className: "flex items-center gap-1.5 text-[12.5px] font-semibold text-ink pt-2",
              children: [
                /* @__PURE__ */ jsx20(Package, { className: "w-3.5 h-3.5 text-primary shrink-0", strokeWidth: 1.75 }),
                /* @__PURE__ */ jsx20("span", { children: "Material" })
              ]
            }
          ),
          /* @__PURE__ */ jsx20(
            "textarea",
            {
              id: "wo-materials",
              rows: 3,
              disabled: locked,
              value: draft.materials,
              onChange: (e) => onUpdateDraft({ materials: e.target.value }),
              placeholder: "Contoh: Dropcore 100m, 2x fast connector, 1x rosette...",
              className: "neu-input w-full px-3 py-2.5 text-[13.5px]"
            }
          ),
          /* @__PURE__ */ jsx20("p", { className: "text-[11px] text-ink-secondary", children: "Panjang dropcore dapat dicantumkan langsung pada kolom ini." })
        ] })
      ]
    }
  );
}

// src/components/installer/detail/WoCheckoutResultSection.tsx
import { useCallback as useCallback9, useState as useState16 } from "react";
import {
  CheckCircle2 as CheckCircle26,
  ClipboardCheck,
  Clock as Clock5,
  Save
} from "lucide-react";

// src/components/installer/SignaturePad.tsx
import { memo, useEffect as useEffect11, useRef as useRef11, useState as useState15 } from "react";
import { CheckCircle2 as CheckCircle25, PenTool, RotateCcw } from "lucide-react";
import { Fragment as Fragment7, jsx as jsx21, jsxs as jsxs20 } from "react/jsx-runtime";
var SignaturePad = memo(function SignaturePad2({ existingBlob, disabled = false, onChange }) {
  const canvasRef = useRef11(null);
  const drawingRef = useRef11(false);
  const hasStrokeRef = useRef11(false);
  const lastEmittedBlobRef = useRef11(null);
  const [hasSignature, setHasSignature] = useState15(Boolean(existingBlob));
  const [previewUrl, setPreviewUrl] = useState15(null);
  useEffect11(() => {
    if (existingBlob && existingBlob === lastEmittedBlobRef.current) {
      setHasSignature(true);
      return;
    }
    if (!existingBlob) {
      lastEmittedBlobRef.current = null;
      hasStrokeRef.current = false;
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setHasSignature(false);
      return;
    }
    const url = URL.createObjectURL(existingBlob);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setHasSignature(true);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [existingBlob]);
  const initCanvasBackground = (canvas) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#1F1638";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  };
  useEffect11(() => {
    const canvas = canvasRef.current;
    if (!canvas || previewUrl) return;
    initCanvasBackground(canvas);
  }, [previewUrl]);
  const getPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: (e.clientX - rect.left) / rect.width * canvas.width,
      y: (e.clientY - rect.top) / rect.height * canvas.height
    };
  };
  const handlePointerDown = (e) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getPoint(e);
    if (!pt) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    hasStrokeRef.current = true;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
  };
  const handlePointerMove = (e) => {
    if (disabled || !drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getPoint(e);
    if (!pt) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };
  const exportBlob = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokeRef.current) return;
    canvas.toBlob((blob) => {
      if (blob) {
        lastEmittedBlobRef.current = blob;
        setHasSignature(true);
        onChange(blob);
      }
    }, "image/png");
  };
  const handlePointerUp = (e) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    exportBlob();
  };
  const handleClear = () => {
    if (disabled) return;
    hasStrokeRef.current = false;
    lastEmittedBlobRef.current = null;
    setHasSignature(false);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    onChange(null);
    const canvas = canvasRef.current;
    if (canvas) {
      initCanvasBackground(canvas);
    }
  };
  return /* @__PURE__ */ jsxs20("div", { className: "space-y-2", children: [
    /* @__PURE__ */ jsxs20("div", { className: "flex items-center justify-between gap-2", children: [
      /* @__PURE__ */ jsxs20("div", { className: "flex items-center gap-1.5 min-w-0", children: [
        /* @__PURE__ */ jsx21(PenTool, { className: "w-3.5 h-3.5 text-primary shrink-0", strokeWidth: 1.75 }),
        /* @__PURE__ */ jsx21("span", { className: "text-[12.5px] font-semibold text-ink truncate", children: "Tanda Tangan Pelanggan" })
      ] }),
      !disabled && /* @__PURE__ */ jsx21(
        Button,
        {
          type: "button",
          variant: "secondary",
          size: "sm",
          onClick: handleClear,
          disabled: !hasSignature,
          leftIcon: /* @__PURE__ */ jsx21(RotateCcw, { className: "w-3.5 h-3.5 shrink-0", strokeWidth: 1.75 }),
          children: "Ulangi"
        }
      )
    ] }),
    previewUrl ? /* @__PURE__ */ jsxs20("div", { className: "border border-status-done-border rounded-[12px] bg-surface overflow-hidden", children: [
      /* @__PURE__ */ jsx21(
        "img",
        {
          src: previewUrl,
          alt: "Tanda tangan pelanggan",
          className: "w-full h-[180px] object-contain bg-surface"
        }
      ),
      /* @__PURE__ */ jsxs20("p", { className: "px-3 py-2 border-t border-status-done-border bg-status-done-bg text-[11.5px] font-medium text-status-done flex items-center gap-1.5", children: [
        /* @__PURE__ */ jsx21(CheckCircle25, { className: "w-3.5 h-3.5 shrink-0", strokeWidth: 2 }),
        /* @__PURE__ */ jsx21("span", { children: disabled ? "Tanda tangan pelanggan tersimpan." : "Tanda tangan dimuat dari draft. Tekan Ulangi untuk menggambar baru." })
      ] })
    ] }) : /* @__PURE__ */ jsxs20(
      "div",
      {
        className: `border rounded-[12px] bg-surface overflow-hidden ${disabled ? "border-dashed border-border opacity-60" : hasSignature ? "border-status-done-border" : "border-dashed border-lilac-soft"}`,
        children: [
          /* @__PURE__ */ jsx21(
            "canvas",
            {
              ref: canvasRef,
              width: 640,
              height: 260,
              onPointerDown: handlePointerDown,
              onPointerMove: handlePointerMove,
              onPointerUp: handlePointerUp,
              onPointerCancel: handlePointerUp,
              className: `w-full h-[180px] block touch-none bg-surface ${disabled ? "cursor-not-allowed" : "cursor-crosshair"}`
            }
          ),
          /* @__PURE__ */ jsx21(
            "p",
            {
              className: `px-3 py-2 border-t text-[11.5px] flex items-center gap-1.5 ${hasSignature && !disabled ? "border-status-done-border bg-status-done-bg text-status-done font-medium" : "border-border bg-secondary/60 text-ink-secondary"}`,
              children: hasSignature && !disabled ? /* @__PURE__ */ jsxs20(Fragment7, { children: [
                /* @__PURE__ */ jsx21(CheckCircle25, { className: "w-3.5 h-3.5 shrink-0", strokeWidth: 2 }),
                /* @__PURE__ */ jsx21("span", { children: "Tanda tangan tercatat (PNG). Anda dapat melanjutkan goresan atau tekan Ulangi." })
              ] }) : disabled ? /* @__PURE__ */ jsx21("span", { children: "Tidak ada tanda tangan pelanggan (hanya baca)." }) : /* @__PURE__ */ jsx21("span", { children: "Minta pelanggan menandatangani di area putih di atas menggunakan jari atau stylus." })
            }
          )
        ]
      }
    )
  ] });
});

// src/components/installer/detail/WoCheckoutResultSection.tsx
import { Fragment as Fragment8, jsx as jsx22, jsxs as jsxs21 } from "react/jsx-runtime";
function WoCheckoutResultSection({
  draft,
  hasCheckin,
  checkinStartIso,
  nowMs,
  mandatoryFilled,
  mandatoryTotal,
  locked,
  hasQueuedReport = false,
  submitting,
  draftSaving = false,
  draftSavedAt = null,
  draftError = null,
  onUpdateDraft,
  onSaveDraft
}) {
  const mandatoryReady = mandatoryFilled >= mandatoryTotal;
  const readinessItems = [
    {
      label: "Foto Wajib",
      ok: mandatoryReady,
      value: `${mandatoryFilled}/${mandatoryTotal}`
    },
    {
      label: "Catatan",
      ok: Boolean(draft.note.trim()),
      value: draft.note.trim() ? "Terisi" : "Wajib"
    },
    {
      label: "Tanda Tangan",
      ok: Boolean(draft.signatureBlob),
      value: draft.signatureBlob ? "Terisi" : "Opsional"
    }
  ];
  const draftStatusText = draftError ? draftError : draftSaving ? "Menyimpan draft ke perangkat..." : draftSavedAt ? `Draft terakhir disimpan \xB7 ${formatDateTimeWIB(draftSavedAt)}` : "Draft belum disimpan manual \u2014 tersimpan otomatis di perangkat.";
  const [open, setOpen] = useState16(true);
  const handleSignatureChange = useCallback9(
    (blob) => onUpdateDraft({
      signatureBlob: blob,
      signatureUpdatedAt: blob ? (/* @__PURE__ */ new Date()).toISOString() : null
    }),
    [onUpdateDraft]
  );
  return /* @__PURE__ */ jsxs21(
    CollapsibleCard,
    {
      id: "section-result",
      ariaLabel: "Check-Out dan Tanda Tangan",
      title: "Check-Out & Tanda Tangan",
      subtitle: /* @__PURE__ */ jsxs21(Fragment8, { children: [
        "Lengkapi catatan laporan dan tanda tangan pelanggan, lalu simpan draft. Kirim laporan melalui tombol",
        " ",
        /* @__PURE__ */ jsx22("strong", { children: "COMPLETED" }),
        " atau ",
        /* @__PURE__ */ jsx22("strong", { children: "UNSUCCESS" }),
        " di bilah bawah."
      ] }),
      icon: /* @__PURE__ */ jsx22(ClipboardCheck, { className: "w-4 h-4", strokeWidth: 1.75 }),
      open,
      onToggle: setOpen,
      lazyMount: true,
      bodyClassName: "border-t border-border p-4 space-y-4",
      children: [
        hasCheckin && /* @__PURE__ */ jsxs21("div", { className: "rounded-[12px] bg-secondary/60 border border-border px-3.5 py-2.5 flex items-center justify-between gap-3", children: [
          /* @__PURE__ */ jsxs21("div", { className: "min-w-0 space-y-0.5", children: [
            /* @__PURE__ */ jsx22("p", { className: "text-[11px] font-semibold text-ink-secondary", children: "Ringkasan Sesi Kerja" }),
            /* @__PURE__ */ jsxs21(
              "p",
              {
                className: `text-[12px] font-semibold tabular-nums ${mandatoryReady ? "text-status-done" : "text-status-pending"}`,
                children: [
                  "Foto wajib ",
                  mandatoryFilled,
                  "/",
                  mandatoryTotal,
                  " \xB7",
                  " ",
                  mandatoryReady ? "Lengkap" : "Belum lengkap"
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsxs21("div", { className: "text-right shrink-0", children: [
            /* @__PURE__ */ jsx22("p", { className: "text-[11px] font-semibold text-ink-secondary", children: "Durasi" }),
            /* @__PURE__ */ jsx22("p", { className: "font-mono text-[17px] font-bold text-primary tabular-nums leading-tight", children: formatClockTimer(checkinStartIso, nowMs) })
          ] })
        ] }),
        /* @__PURE__ */ jsxs21("label", { className: "block space-y-1.5", children: [
          /* @__PURE__ */ jsx22("span", { className: "block text-[12.5px] font-semibold text-ink", children: "Catatan Laporan (Wajib)" }),
          /* @__PURE__ */ jsx22(
            "textarea",
            {
              rows: 3,
              disabled: locked,
              value: draft.note,
              onChange: (e) => onUpdateDraft({ note: e.target.value }),
              placeholder: "Ringkasan hasil instalasi, kendala lapangan, atau konfirmasi pelanggan...",
              className: "w-full px-3 py-2.5 rounded-[10px] border border-border bg-secondary/45 text-[13.5px] text-ink focus:border-primary disabled:opacity-60"
            }
          )
        ] }),
        /* @__PURE__ */ jsxs21("div", { className: "pt-3 border-t border-border space-y-1.5", children: [
          /* @__PURE__ */ jsx22(
            SignaturePad,
            {
              existingBlob: draft.signatureBlob,
              disabled: locked,
              onChange: handleSignatureChange
            }
          ),
          draft.signatureUpdatedAt && /* @__PURE__ */ jsxs21("p", { className: "text-[11px] text-ink-secondary tabular-nums", children: [
            "Diperbarui \xB7 ",
            formatDateTimeWIB(draft.signatureUpdatedAt)
          ] })
        ] }),
        /* @__PURE__ */ jsx22("div", { className: "pt-3 border-t border-border grid grid-cols-3 gap-3 text-[11.5px]", children: readinessItems.map((item) => /* @__PURE__ */ jsxs21("div", { className: "min-w-0 space-y-0.5", children: [
          /* @__PURE__ */ jsx22("p", { className: "text-ink-secondary truncate", children: item.label }),
          /* @__PURE__ */ jsxs21(
            "p",
            {
              className: `font-semibold tabular-nums flex items-center gap-1 ${item.ok ? "text-status-done" : item.value === "Opsional" ? "text-ink-secondary" : "text-status-pending"}`,
              children: [
                item.ok ? /* @__PURE__ */ jsx22(CheckCircle26, { className: "w-3.5 h-3.5 shrink-0", strokeWidth: 2 }) : /* @__PURE__ */ jsx22(Clock5, { className: "w-3.5 h-3.5 shrink-0", strokeWidth: 2 }),
                /* @__PURE__ */ jsx22("span", { className: "truncate", children: item.value })
              ]
            }
          )
        ] }, item.label)) }),
        !locked && hasQueuedReport && /* @__PURE__ */ jsxs21("div", { className: "rounded-[12px] border border-lilac-soft bg-selected/55 px-3 py-2.5 text-[12.5px] font-semibold text-primary flex items-center gap-2", children: [
          /* @__PURE__ */ jsx22(Clock5, { className: "w-4 h-4 shrink-0 text-primary", strokeWidth: 2 }),
          /* @__PURE__ */ jsx22("span", { children: "Laporan sudah berada di antrean sinkronisasi offline." })
        ] }),
        !locked && /* @__PURE__ */ jsxs21("div", { className: "space-y-2", children: [
          /* @__PURE__ */ jsx22(
            Button,
            {
              type: "button",
              variant: "soft",
              size: "lg",
              fullWidth: true,
              loading: draftSaving,
              disabled: submitting,
              onClick: onSaveDraft,
              leftIcon: /* @__PURE__ */ jsx22(Save, { className: "w-4 h-4 shrink-0 text-primary", strokeWidth: 1.9 }),
              children: "Simpan Draft"
            }
          ),
          /* @__PURE__ */ jsx22(
            "p",
            {
              className: `text-[11px] tabular-nums text-center sm:text-right ${draftError ? "text-status-cancel font-medium" : "text-ink-muted"}`,
              children: draftStatusText
            }
          )
        ] })
      ]
    }
  );
}
export {
  EvidenceLightboxModal,
  WoCheckinCard,
  WoCheckoutResultSection,
  WoEvidenceSection,
  WoTechnicalSection,
  formatEvidenceCounter,
  getWrappedEvidenceIndex
};
