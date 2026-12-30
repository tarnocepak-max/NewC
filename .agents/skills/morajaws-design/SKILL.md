---
name: morajaws-design
description: "Use for designing, implementing, reviewing, or modifying MoraJaws UI, UX, visual styles, responsive layouts, motion, navigation, or operational workflows in NewC. Enforces the existing product design system and behavior."
---

# MoraJaws Design & UI Engineering Skill

## Purpose

Use this skill for every MoraJaws UI/UX task. The canonical design reference is `/design-spec.md`. Read it before changing shared visual language, motion, navigation, or workflows.

This is an implementation contract, not an instruction to redesign everything. Follow the requested scope and preserve behavior outside it.

## 1. Mandatory preflight

Before editing:
1. Confirm repository, branch, working tree, and latest commit.
2. Read `design-spec.md`, `src/index.css`, `src/config/navigation.ts`, and the exact target route/component.
3. Trace shared dependencies: contexts, hooks, API helpers, status mapping, Supabase calls, and tests.
4. Identify affected roles and viewport classes (desktop, tablet, narrow Android/mobile).
5. Record baseline and exact files expected to change.
6. If data/auth/RLS/RPC/Storage/migrations are involved, read the Supabase skill and inspect live schema and migration state first.

Do not implement from screenshots alone when source behavior is available.

## 2. Product constraints

MoraJaws is an operational WO platform. Optimize for scanability and reliable task completion, not decorative novelty.

The four roles are exactly `superadmin`, `dispatch`, `leader`, and `installer`. Do not invent a fifth operational role.

Role menu visibility is not backend authorization. Preserve server/API checks and RLS scope enforcement. Leader scope must never be widened by client filters or query parameters.

Keep these concepts separate:
- Report result.
- Verification decision (approve/revision).
- Dispatch outcome (Done/Pending/Cancelled/Reschedule).
- Current WO status.

Do not merge them into one field or label without an explicit product/data decision.

## 3. Visual rules

### Brand — Midnight
Use Midnight tokens from `src/index.css` (canonical reference: `/design-spec.md`):

Light:
- Deep / grad start `#0B1446` (`--color-deep`, `--color-brand-grad-start`)
- Primary / accent / grad end `#2747B8` (`--color-primary`, `--color-accent`, `--color-brand-grad-end`)
- Primary hover `#0B1446` (`--color-primary-hover`)
- Accent text `#0F52BA` (`--color-accent-text`)
- Soft lilac alias `#C7D4FF` (`--color-lilac-soft`), secondary alias `#506BC7` (`--color-lilac`)
- Primary soft `#E8EEF9` (`--color-primary-soft`)
- Tab underline indicator `#0891B2` (`--color-tab-indicator`, underline only)
- Focus outline `#2747B8` (`--color-focus-outline`, ≥6:1 across light surfaces)
- Input border `#6F7B91` (`--color-input-border`, ≥3:1 across light surfaces)
- Canvas `#F3F5F8`, Surface `#FFFFFF`, Ink `#111A33`, Muted `#4B566B`

Dark (`.dark`, `[data-theme="dark"]`):
- Grad start `#1B2A6B`, Primary / grad end `#2F56D0`, Brand button border `#8FA8FF`
- Accent / accent text `#8FA8FF`
- Focus outline `#8FA8FF` (`--color-focus-outline`, ≥5.7:1 across dark surfaces)
- Input border `#6E82AB` (`--color-input-border`, ≥3:1 across dark surfaces)
- Canvas `#090C15`, Card `#0E1320`, Surface `#182033`, Ink `#EEF2FA`, Muted `#AEB8CC`
- Disabled primary button text on `#AEB8CC`: `#111A33` (never white text)

Historical note: the pre-Midnight purple/lilac palette (`#160D29`, `#7135B5`, `#5E2A99`, `#A380FE`, `#DAB9FF`, `#F5EEFF`, `#F8F6FC`) has been superseded by Midnight.

Use semantic status tokens for Done, Pending, Cancelled, Info, Neutral. Reschedule remains distinct. Menu badges (`.menu-neon-badge` / `.menu-neon-dot`), `--neon-*` tokens, and logo remain protected. Never rely on color alone.

### Typography
- Plus Jakarta Sans for display/headings and body/UI (`--font-display`, `--font-sans`).
- JetBrains Mono for identifiers, technical values, and tabular numbers (`--font-mono`).
- Brand wordmark exception: `Montserrat` (self-hosted `400–800`) with `Poppins` (`800` only) as fallback for `public/brand/morajaws-logo-*.svg` and `MoraJawsBrand.tsx`. Do not redesign the logo.
- Lato and Red Hat Mono have been removed from app font loading.
- Root size 14px; use `font-variant-numeric: tabular-nums` for KPIs, table numbers, counters, coordinates, and timestamps.

### Surface
Reuse tactile card/control/menu classes and radius/shadow tokens. Prefer deliberate depth and subtle inset highlights over generic flat admin UI. Avoid unnecessary gradients, glows, borders, and decorative labels.

Liquid Glass is selective; use it only where floating/layered affordance makes sense. Keep readable fallback when backdrop-filter/refraction is unsupported.

### Existing loading exception
The Loading Screen currently uses a 13-bar pulse palette with teal and magenta/pink alongside purple. This is a localized existing animation, not permission to spread those accents into normal app UI. Do not recolor it during unrelated work.

### Theme
Per-user light/dark preference exists. Do not assume light-only behavior. Preserve theme tokens and preference persistence.

## 4. Motion rules

Use shared tokens in `src/index.css`; do not invent timings per page:
- Press 120ms; fast 150ms; base 180ms.
- Toast 220ms; overlay 240ms.
- Expand 220ms / collapse 170ms.
- Nested expand 190ms / collapse 160ms.
- KPI count 700ms; shimmer 1600ms; morph 260ms.

Easing:
- Entry `cubic-bezier(0.16, 1, 0.3, 1)`.
- Standard `cubic-bezier(0.22, 1, 0.36, 1)`.
- Exit `cubic-bezier(0.4, 0, 1, 1)`.

Rules:
1. Reuse `CollapsiblePanel`, `SlidingTabs`, and KPI motion helpers.
2. Prefer transform/opacity for frequent interactions.
3. Use RAF + refs for continuous animation; never cause React state updates every frame.
4. Bound delta time/velocity; cancel RAF/listeners/observers on unmount.
5. Avoid gesture conflicts with scrolling; keep drag-cancel threshold and clean pointer state.
6. Respect `prefers-reduced-motion` while retaining visible state feedback.
7. Never claim 60fps without representative physical Android testing.

Installer Glass Navigation reference:
- Spring stiffness 340; damping 26.
- Max frame delta 32ms.
- Max tilt 1.6 degrees.
- Horizontal stretch max 8.5%; vertical squash max 3.6%.
- Pointer move cancel threshold 12px.
Keep these unless a measured issue justifies a deliberate change.

## 5. Responsive and accessibility rules

- Inspect desktop, tablet, and narrow mobile separately.
- LiveChat currently uses mobile <=767px and desktop >=1024px; do not assume tablet is equivalent to either.
- Account for safe areas, virtual keyboard, scroll containers, fixed bottom nav, and modal stacking.
- Keep mobile touch targets >=44px; camera/nav controls commonly need 48px or larger.
- Use semantic controls, accessible names, focus-visible styles, disabled/busy states.
- Keep keyboard support for tabs (ArrowLeft/ArrowRight/Home/End).
- Closed collapsible content must not remain keyboard-focusable; preserve `aria-hidden`/`inert`.
- Do not communicate errors, freshness, or status only through color or animation.

## 6. Functional workflow rules

### Installer
- Preserve attendance gate and server-confirmed attendance.
- Check-in requires camera/GPS as configured; do not bypass GPS requirements.
- Check-in must be server-confirmed before report submission.
- New report requires check-in, FAT pole evidence, and FAT attenuation evidence.
- Preserve watermark context, evidence slot, timestamp, GPS accuracy, signature, barcode/ONT scan, and draft behavior.
- Distinguish local queued uploads/reports from server-confirmed records.
- Retry must not create duplicates or delete pending data before confirmation.

### Dispatch / verification
- Preserve verification queue, QC checklist, evidence location review, approve/revision, and independent Dispatch outcome.
- Do not map report result directly to final WO status unless canonical operation explicitly does so.
- Preserve actor, timestamp, note, and audit history.

### Leader
- Preserve contractor/area scope from authoritative profile/scope records.
- Client filters may narrow results, never broaden authorization.
- Verify server/RLS behavior when changing queries or actions.

### Superadmin
- Preserve administrative access according to current menu definitions and backend policies.
- Sensitive actions require confirmation, server validation, and audit trail.

### LiveChat
- Preserve per-WO scope, inbox/thread state, read receipts, realtime refresh, mobile full-view, attachment validation, and Storage behavior.
- Message body, attachment upload, category, and read state are distinct operations with independent failure handling.
- Never trust client-supplied sender identity or WO access scope.

### Map and attendance
- Presence and coordinate freshness are separate signals.
- Never label a stale last-known coordinate as live.
- Validate latitude/longitude and escape strings rendered into Leaflet HTML.
- Use WIB boundaries for attendance and operational date filters.

## 7. Supabase and backend safety

When a task touches Supabase:
1. Read the installed Supabase skill and verify current docs/changelog when API behavior is involved.
2. Inspect connected schema, RLS policies, RPC definitions/grants, Storage policies, and migration history.
3. Treat Git migration files and applied DB migrations as separate facts.
4. Never assume Git migrations have been applied.
5. Never run destructive SQL or production data mutations for a visual-only task.
6. Migrations must be additive/non-destructive unless explicitly approved.
7. Never expose service-role keys or privileged credentials in browser code.
8. Validate role/scope server-side; RLS remains a security boundary.
9. Test affected RPC/API behavior and inspect errors, rate limits, and timeouts.

Current advisor findings are documented in `design-spec.md`. Do not blindly revoke SECURITY DEFINER grants: inspect intended callers and function bodies first.

## 8. Failure and edge-case requirements

Every affected flow must account for:
- Loading, empty, error, offline, stale, and permission-denied states.
- Network timeout and retry.
- Duplicate taps/submissions and idempotency.
- Partial upload success and retry.
- Camera/GPS permission denial, GPS timeout, inaccurate location, orientation changes.
- Realtime reconnect, duplicate events, and missed events.
- Large datasets, pagination boundaries, null/legacy schema values, malformed user input.
- Rapid expand/collapse and unmount during animation.
- Reduced motion and low-end mobile GPU limitations.

Never present optimistic/local state as server-confirmed success.

## 9. Implementation workflow

1. **Read:** inspect current source and design spec.
2. **Plan:** state exact files and behavior in scope; identify what must not change.
3. **Implement:** reuse shared primitives/tokens; avoid broad refactors.
4. **Test:** run focused tests, then relevant project test/lint/build scripts where feasible.
5. **Verify UI:** inspect desktop and mobile browser/device behavior. If unavailable, state the limitation; never fabricate results.
6. **Review:** accessibility, responsive overflow, motion cleanup, permissions, data state, regression risk.
7. **Report:** list changed files, tests actually run, observed results, remaining limitations, and commit/branch only if confirmed.

Never claim test pass, browser verification, 60fps, deployment, migration application, or GitHub commit unless actually executed and confirmed.

## 10. Change boundaries

For visual-only tasks:
- Do not modify schema, RLS, RPC, API contracts, role scope, workflow semantics, or production data.
- Do not replace shared components with one-off implementations.
- Do not add dependencies without clear need and compatibility check.

For functional tasks:
- Keep UI and backend behavior consistent.
- Add/update tests for status mapping, scope, retry/idempotency, and edge cases.
- Preserve backward compatibility for stored data and URL deep links unless explicitly requested.

## 11. Source-of-truth references

- `/design-spec.md` — visual/motion/functional specification.
- `src/index.css` — tokens/global interaction styles.
- `src/config/navigation.ts` — role menu definitions.
- `src/context/AuthContext.tsx` — role/profile resolution.
- `src/components/AppShell.tsx` — shell/navigation.
- `src/components/installer/InstallerFloatingGlassNav.tsx`, `glassNavMotion.ts` — Liquid Glass motion.
- `src/components/ui/CollapsiblePanel.tsx` — expand/collapse.
- `src/components/ui/SlidingTabs.tsx` — tabs.
- `src/lib/verificationOps.ts`, `src/lib/woStatus.ts` — verification/status behavior.
- `src/lib/installerOps.ts` — installer evidence/report queue.
- `src/lib/useRealtimeTables.ts` — Supabase Realtime.
- `supabase/migrations/` — schema evolution; compare with live migration history.

## Completion checklist

- [ ] Scope and baseline recorded.
- [ ] Existing tokens/components reused.
- [ ] Four-role navigation and backend scope preserved.
- [ ] Report result, verification decision, Dispatch outcome, and WO status remain distinct.
- [ ] Mobile/tablet/desktop behavior checked.
- [ ] Reduced motion and keyboard behavior checked.
- [ ] Loading/error/offline/stale/retry states checked.
- [ ] Supabase schema/RLS/migration drift checked if relevant.
- [ ] Tests run and reported accurately.
- [ ] No unsupported performance/security claims.
