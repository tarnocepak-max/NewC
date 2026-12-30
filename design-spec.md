# MoraJaws Design Specification

> Dokumentasi implementasi aktual UI, visual system, motion, dan workflow aplikasi MoraJaws. Rekomendasi/guardrail tidak boleh dianggap sebagai fitur yang sudah diimplementasikan.
>
> **Repository:** `tarnocepak-max/NewC` · **Branch:** `main`  
> **Tree SHA audited:** `cec643b1cc51c043c444d5d246c601a5a580a12d`  
> **Audit date:** 2026-12-29 · **Product mode:** Operate

## 1. Product and experience principles

MoraJaws adalah platform operasional FTTH untuk pengelolaan Work Order (WO), penugasan teknisi, kehadiran, bukti lapangan, verifikasi, Dispatch outcome, monitoring, dan komunikasi WO.

Prioritas UX:
- Operational clarity: WO, status, owner, jadwal, dan next action terbaca cepat.
- Role-aware operation: empat role dengan menu dan data sesuai otorisasi.
- Field reliability: kamera, GPS, koneksi, antrean upload, dan status server dibedakan.
- Traceability: keputusan dan perubahan operasional mempertahankan actor/time/context.
- Responsive utility: workflow utama dapat digunakan di desktop dan ponsel.

## 2. Visual identity and tokens

Source of truth: `src/index.css`.

### 2.1 Brand palette — Midnight (Tahap 1)

**Terang (Light)**

| Token | Value | Role |
|---|---|---|
| `--color-deep` / `--color-brand-grad-start` | `#0B1446` | Deep midnight / gradient start & primary hover |
| `--color-primary` / `--color-accent` / `--color-brand-grad-end` | `#2747B8` | Primary/accent solid, gradient end, focus |
| `--color-primary-hover` / `--color-accent-hover` | `#0B1446` | Hover primary |
| `--color-accent-text` | `#0F52BA` | Teks aksen / tautan |
| `--color-primary-soft` | `#E8EEF9` | Soft selected surface |
| `--color-silver` | `#D9DEE8` | Permukaan silver / aksen netral |
| `--color-lilac` | `#506BC7` | Secondary midnight accent (legacy alias) |
| `--color-lilac-soft` | `#C7D4FF` | Soft border/highlight (legacy alias) |
| `--color-tab-indicator` | `#0891B2` | Cyan hanya untuk garis indikator tab underline |
| `--color-canvas` / `--color-background` | `#F3F5F8` | Light app canvas |
| `--color-surface` / `--color-card` | `#FFFFFF` | Card/panel |
| `--color-hover` | `#E4EAF4` | Hover surface |
| `--color-selected` | `#DBE4F5` | Selected surface |
| `--color-line` / `--color-border` | `#D5DAE3` | Divider/outline kartu (dekoratif) |
| `--color-focus-outline` | `#2747B8` | Indikator focus-visible (≥6:1 di semua permukaan terang) |
| `--color-input-border` | `#6F7B91` | Batas input dasar & `.neu-input` (≥3:1 di semua permukaan terang) |
| `--color-ink` | `#111A33` | Main text |
| `--color-ink-secondary` / `--color-ink-muted` | `#4B566B` | Supporting / muted text |

**Gelap (Dark — `.dark`, `[data-theme="dark"]`)**

| Token | Value | Role |
|---|---|---|
| `--color-brand-grad-start` | `#1B2A6B` | Gradasi tombol & tab aktif (awal) |
| `--color-brand-grad-end` / `--color-primary` | `#2F56D0` | Gradasi tombol & tab aktif (akhir), fill solid tombol putih |
| `--color-brand-btn-border` | `#8FA8FF` | Garis tepi 1px tombol & tab aktif |
| `--color-accent` / `--color-accent-text` | `#8FA8FF` | Teks aksen (≥7:1 di latar/kartu/permukaan) |
| `--color-background` / `--color-canvas` | `#090C15` | Dark app canvas |
| `--color-card` | `#0E1320` | Card/panel |
| `--color-surface` | `#182033` | Elevated surface / header |
| `--color-line` / `--color-border` | `#2B354D` | Divider/outline kartu |
| `--color-focus-outline` | `#8FA8FF` | Indikator focus-visible (≥5.7:1 di semua permukaan gelap) |
| `--color-input-border` | `#6E82AB` | Batas input dasar & `.neu-input` (≥3:1 di semua permukaan gelap) |
| `--color-ink` | `#EEF2FA` | Main text |
| `--color-ink-secondary` / `--color-ink-muted` | `#AEB8CC` | Supporting / muted text (teks disabled primary gelap: `#111A33`) |

Logo (`public/brand/*`, `MoraJawsBrand.tsx`), badge menu (`.menu-neon-badge` / `.menu-neon-dot`), dan warna status tidak diubah pada Tahap 1.

### 2.2 Semantic status palette

| Token | Value | Meaning |
|---|---|---|
| status-done | `#15803D` | Done/completed |
| status-pending | `#B45309` | Pending/waiting |
| status-cancel | `#BA1A1A` | Cancelled/failed |
| status-info | `#2563EB` | Informational |
| status-neutral | `#64748B` | Neutral/unknown |

Reschedule adalah outcome terpisah dan harus tetap berbeda secara visual dari Done, Pending, dan Cancelled. Gunakan status resolver/`woStatus` yang ada; jangan menciptakan warna berbeda per halaman.

### 2.3 Typography

- Display/headings: Plus Jakarta Sans (`--font-display: "Plus Jakarta Sans", system-ui, sans-serif`).
- Body/UI: Plus Jakarta Sans (`--font-sans: "Plus Jakarta Sans", system-ui, sans-serif`).
- Technical values/codes (WO Number, Customer ID, GPS coordinates, timestamp, identifier): JetBrains Mono (`--font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`).
- Glass UI aliases: `--mj-font-glass-sans` merujuk ke `var(--font-sans)` dan `--mj-font-glass-mono` merujuk ke `var(--font-mono)` (single source of truth).
- Brand wordmark exception: SVG wordmark (`public/brand/morajaws-logo-*.svg`) dan `MoraJawsBrand.tsx` menggunakan `Montserrat` (self-hosted lokal `400–800`) dengan fallback `Poppins` (weight `800` saja di `index.html`). Jangan mengubah desain logo.
- Lato dan Red Hat Mono sudah dihapus dari pemuatan font aplikasi.
- Root size: 14px.
- Gunakan `font-variant-numeric: tabular-nums` untuk KPI, angka tabel, counter, koordinat, dan timestamp.

### 2.4 Shape, tactile depth, elevation

Radius tokens: card 18px, small card 14px, control 10px, badge 8px.

Tactile surface family menggunakan inset top highlight, border halus, dan layered shadow:
- `tactile-card`: raised surface default.
- `tactile-card-interactive`: hover/pressed interaction.
- `tactile-card-selected`: selected outline/elevation.
- `tactile-control`: tactile control feedback.
- `tactile-menu`: elevated menu layer.

Gunakan depth untuk menunjukkan hierarki dan affordance. Hindari shadow berat pada semua elemen.

### 2.5 Theme

Repository memiliki preferensi light/dark per-user melalui `ThemePreferenceContext`. Default awal adalah light; preferensi dimuat dan disimpan melalui Supabase, cache lokal per-user, serta sinkronisasi lintas tab. Jangan mengasumsikan aplikasi light-only atau menambah tema ketiga tanpa keputusan produk.

### 2.6 Liquid Glass

Liquid Glass adalah material khusus, bukan treatment default semua panel.

Implementasi paling eksplisit: Installer floating bottom navigation.
- Translucent multi-stop white gradient.
- `backdrop-filter: blur(12px) saturate(180%)`.
- Transparent border dan inset highlights.
- Active lens midnight (`#0B1446` → `#2747B8` terang; `#1B2A6B` → `#2F56D0` + border `#8FA8FF` gelap) with internal highlight and subtle cool edge sheen.
- Enhancement refraction/dispersion Chromium melalui `liquidGlass.js`; pertahankan fallback CSS yang terbaca.

Sumber: `src/components/installer/InstallerFloatingGlassNav.tsx`, `glassNavMotion.ts`, `liquid-glass.css`, `liquidGlass.js`.

## 3. Layout and responsive rules

### App shell
- `src/App.tsx`: route selection, auth/session gates, pending WO chat/verification deep links, global providers.
- `src/components/AppShell.tsx`: responsive chrome, role-aware sidebar, floating top bar, notifications, Installer navigation.
- Sidebar groups adalah accordion berdasarkan role. Saved menu preferences dapat mengurutkan/menyembunyikan item yang memang diizinkan untuk role tersebut; Settings Superadmin dipaksa terlihat.
- Sidebar default terbuka pada desktop-width dan tertutup pada layar lebih sempit.
- Escape menutup sidebar pada layout sempit yang mendukungnya.
- Installer bottom navigation terpisah dari desktop sidebar.

### Breakpoints and mobile
- Logika yang diamati memakai mobile <=767px dan desktop >=1024px pada LiveChat. Rentang di antaranya harus diuji sebagai tablet.
- Perhitungkan safe-area, virtual keyboard, scroll container, fixed bottom nav, dan modal stacking.
- Installer bottom-nav height diukur via ResizeObserver agar konten tidak tertutup.
- LiveChat berpindah dari inbox/thread split view ke full-screen thread pada mobile.
- Installer WO detail dapat memakai mobile full-view dengan header/footer tetap dan konten yang scroll secara independen.
- Responsive table dapat berubah menjadi card layout.
- Touch target minimal 44px pada kontrol yang relevan; aksi kamera memakai target lebih besar.

### Z-index scale

Didefinisikan di `src/index.css`: sticky cell 10, sticky header 20, table popover 30, app chrome 40, FAB 50, chrome popover 60, drawer 70, modal 80, lightbox 90, camera 100, stacked alert 110.

Jangan menambahkan z-index arbitrer sebelum memeriksa skala bersama.

## 4. Motion and interaction system

### Shared motion tokens

| Token | Duration |
|---|---:|
| press | 120ms |
| fast | 150ms |
| base | 180ms |
| toast | 220ms |
| overlay | 240ms |
| expand | 220ms |
| collapse | 170ms |
| nested expand | 190ms |
| nested collapse | 160ms |
| KPI count | 700ms |
| shimmer | 1600ms |
| morph | 260ms |

Easing: entry `cubic-bezier(0.16, 1, 0.3, 1)`; standard `cubic-bezier(0.22, 1, 0.36, 1)`; exit `cubic-bezier(0.4, 0, 1, 1)`.

### Shared patterns

| Pattern | Behavior | Source |
|---|---|---|
| Tactile card hover | Approx. 2px lift, stronger shadow/border | `src/index.css` |
| Tactile card press | Approx. 1px press, scale 0.992 | `src/index.css` |
| Control press | Scale 0.97, inset feedback | `src/index.css` |
| Expand/collapse | CSS Grid `0fr ↔ 1fr`, asymmetric open/close | `CollapsiblePanel.tsx`, `useSingleExpanded` |
| Sliding tabs | Active underline/pill indicator moves via transform | `SlidingTabs.tsx` |
| KPI count-up | Cubic ease-out, 700ms | `AnimatedCount.tsx`, `kpiMotion.ts` |
| Installer active lens | Damped spring, restrained squash/stretch and tilt | `InstallerFloatingGlassNav.tsx`, `glassNavMotion.ts` |
| Loading | Cosmic canvas, brand lockup, live status, 13 pulse bars | `MoraJawsLoadingScreen.tsx` |

### Installer Glass Navigation physics

Current `glassNavMotion.ts` constants:
- Spring stiffness 340; damping 26.
- Maximum frame delta 32ms.
- Maximum tilt 1.6 degrees.
- Horizontal stretch capped at 8.5%; vertical squash capped at 3.6%.

The component uses refs and requestAnimationFrame for per-frame transforms rather than React state renders per frame. ResizeObserver recalculates slot geometry. Pointer movement threshold is 12px to distinguish tap from drag/scroll. Release feedback uses a short spring-like scale sequence.

### Expand/collapse policy

`CollapsiblePanel` is the shared primitive:
- Default open/close 220ms / 170ms.
- Nested open/close 190ms / 160ms.
- Lazy-mount after first open by default.
- Preserve mounted content/state unless `unmountOnCollapse` is explicitly enabled.
- Optional unmount after close animation for stateless or lifted-state content.
- `aria-hidden` and `inert` while closed.
- Optional ResizeObserver measured-height fallback.
- Reduced-motion and rapid-toggle/interruption handling.

Use one policy for heavy WO details, evidence, reports, and chat sections. Do not create a second accordion engine.

### Reduced motion

Reduced-motion handling exists in Installer Glass Navigation, Loading Screen, SlidingTabs, and CollapsiblePanel via shared helpers. New motion must check `prefers-reduced-motion`; retain state feedback while reducing non-essential spring, parallax, shimmer, and interpolation.

### Loading screen exception

The loading screen uses 13 pulse bars with theme-specific colors, animated brand lockup, and cosmic canvas. Its current pulse palette contains teal and magenta/pink alongside purple. This is a localized loading treatment—not permission to introduce those colors into ordinary app controls, dashboards, or status badges. Do not recolor this component during unrelated tasks.

## 5. Navigation and role model

Role identifiers in `src/config/navigation.ts` and `AuthContext.tsx`:
- `superadmin`
- `dispatch`
- `leader`
- `installer`

Role menus are defined in `ROLE_MENUS`, `ROLE_MENU_SLOTS`, and `ROLE_SIDEBAR_STRUCTURE`. Menu preferences only affect allowed menu IDs; they do not grant permissions.

Functional menu groups visible in the app:
- Dashboard/WO: Dashboard, Tiket WO, Overdue, Form Sameday, Assign, Reassign, Import.
- Field operations: Tugas Saya, Attendance, Jadwal, Management Installer, Monitoring & Rekap.
- Quality/Dispatch: Verifikasi, Laporan, SLA.
- Communication: LiveChat, WhatsApp.
- Geo/partner: Peta, Kontraktor & Basecamp, Basecamp.
- Administration: Kelola Staff, Kuota, Profil, Settings, Database, Audit Log, Login Log, Sync Status (role-gated).

Exact access must be read from current role menu definitions and backend authorization. Never infer access from page existence or menu visibility alone.

## 6. Functional behavior map

### Dashboard and KPI
Operational summary cards and clickable KPI drill-down; animated numeric count; freshness indicator; progress comparison; optional donut/progress slots. Loading, error, null-data, and stale/fresh presentation must remain distinct. Never hardcode sample KPI values in production.

### Work Orders
Search/filter/sort/paginate WO; select visible columns; Excel export; desktop table/mobile card presentation; deep-link into WO context where supported. Preserve shared status normalization and schema mapping.

### Assignment
Assign unassigned WO to contractor/installer and reassign existing WO. Respect quota, contractor/area scope, and server-side permission checks.

### Installer task flow
- Four buckets: Untouch, Progress, Verifikasi, Closed.
- WO detail includes summary, customer location, technical data, evidence, check-in, report, and WO chat.
- Single-expanded interaction in task list.
- Check-in must be server-confirmed before report submission.
- Mandatory evidence for new reports includes check-in, FAT pole, and FAT attenuation images.
- Camera watermark context includes WO, installer, time, and GPS details when required.
- Barcode scanner can populate ONT serial number; signature capture is supported.
- Offline upload/report queue persists locally and retries; queued is not server-confirmed.

### Attendance
Attendance gate can block portal entry until attendance requirements are met. Clock-in/out uses camera selfie and GPS; server time is authoritative. Camera permission, GPS missing/poor accuracy, offline, upload failure, and save-in-progress must have distinct states. Monitoring can include staff attendance, leave, online presence, and latest installer location subject to role/scope.

### Verification and Dispatch outcome
- Verification queue and WO detail.
- Evidence slots include customer house, FAT/pole, attenuation; evidence geo points can be inspected.
- QC checklist covers house photo, FAT photo, attenuation photo, location match, and technical data.
- Review decision is approve or revision.
- Dispatch outcome is separate: Done, Pending, Cancelled, Reschedule.
- Preserve distinction between report result, verification decision, and final WO status.
- Migration source includes `wo_dispatch_outcomes` and RPC changes; verify live DB before assuming all Git migrations are deployed.

### Reporting
Searchable/filterable report and decision views plus Excel export in reporting areas. Date handling uses WIB helpers. KPI/report queries must use canonical outcome/status normalization.

### Monitoring map
Leaflet map with installer latest locations, evidence/photo points, and basecamps. Filters include date range, contractor, area, installer, search, and visible layer groups. Presence and GPS freshness are different signals; never label stale coordinates as live. Validate coordinates and escape marker labels before rendering Leaflet HTML.

### LiveChat
Conversation list grouped by WO, search, unread-only filter, WO thread, read state, Supabase Realtime refresh, and mobile full-view thread. New conversation searches eligible WO and applies chat scope. Current repo includes attachment/category support in message schema/client; inspect validation and Storage policies before changing upload behavior. Message send, attachment upload, and read receipt are separate operations with independent failure/retry states.

### Profile and preferences
Profile includes account identity, avatar, password action, and theme preference. Theme is per-user and synchronized with Supabase plus local cache. Never expose service credentials in client code.

## 7. Data architecture and Supabase contract

### Connected project snapshot

Project ref: `ghxkjuxdhrpnwhacnkmd` · region `ap-northeast-1` · PostgreSQL 17.12.

All inspected public tables reported RLS enabled. Tables observed:
`profiles`, `contractors`, `leader_scopes`, `work_orders`, `reports`, `evidence`, `verifications`, `wo_dispatch_outcomes`, `wo_events`, `attendance`, `leaves`, `installer_locations`, `messages`, `message_reads`, `notifications`, `audit_logs`, `settings`, `droplists`, `basecamps`, `login_rate_limits`, `user_preferences`.

Confirmed schema facts:
- `profiles.role` enum: superadmin, dispatch, leader, installer.
- `work_orders.status` enum includes unassigned, assigned, on_progress, waiting_verification, revision, approved, pending, cancelled, done, reschedule.
- `reports.result` enum includes done, pending, reschedule, cancel.
- `verifications.decision` accepts approve/revision.
- `wo_dispatch_outcomes` stores Dispatch outcome separately.
- `evidence` stores WO, installer, kind/slot, storage path, coordinates, accuracy, timestamp, metadata.
- `messages` includes attachments JSONB and category; `message_reads` tracks read state.

### Realtime, storage, time
- `src/lib/useRealtimeTables.ts` subscribes to Supabase `postgres_changes` and debounces refresh (default 350ms); it explicitly does not use `setInterval` polling.
- Signed URLs are used for protected evidence/avatar objects.
- Local offline queue and Supabase-confirmed records must remain visually distinct.
- Realtime events may duplicate, delay, or be missed during reconnect; refresh handlers must be idempotent and recover from authoritative queries.
- Operational date boundaries/display use Asia/Jakarta/WIB helpers.
- Do not use browser-local timezone implicitly for appointment, attendance, or KPI boundaries.
- Server-side attendance time is authoritative; client timestamp is supporting capture context.

## 8. Accessibility and input contracts

- Visible focus: 2px primary outline with offset in base CSS.
- SlidingTabs supports ArrowLeft/ArrowRight/Home/End keyboard navigation and focus movement.
- Collapsed content uses `aria-hidden` and `inert`.
- Use semantic controls, accessible names, focus-visible, disabled/busy states, and readable status labels.
- Never communicate operational state by color alone.
- Respect 44px touch targets where specified; camera/nav actions commonly use 48px+.
- Camera/GPS prompts need actionable error text, not icon/color alone.

## 9. UI engineering guardrails

1. Inspect current component, route, tokens, and shared helper before editing.
2. Preserve workflow semantics, route/query behavior, role access, Supabase contracts, and status mapping unless explicitly changed.
3. Menu visibility is not authorization; server/API/RLS are authoritative.
4. Reuse existing tokens, tactile primitives, motion helpers, and shared controls.
5. Keep midnight as core identity (`#0B1446` / `#2747B8` / `#0F52BA` terang; `#1B2A6B` / `#2F56D0` / `#8FA8FF` gelap). Use cyan `#0891B2` only for the tab underline indicator. Do not spread teal/pink loading accents into standard product surfaces.
6. Glass effects are selective and need legible fallback surfaces.
7. Animate transform/opacity where practical; avoid repeated layout reads/writes in animation loops.
8. Avoid React rerenders every animation frame; use refs/RAF for continuous motion.
9. Do not unmount user-entered state on collapse unless explicitly intended.
10. Distinguish queued, uploaded, saved, server-confirmed, and failed states.
11. Design loading/empty/error/offline/stale/permission-denied states.
12. Do not claim 60fps without measurement on representative Android hardware.
13. Do not modify schema/data or add migrations for visual-only tasks.

## 10. Audit findings and limitations

This was a source-level UI review plus connected Supabase metadata/advisor inspection, not a full browser/device test.

Verified in source:
- Shared design tokens and motion timings centralized in `src/index.css`.
- Installer nav uses spring physics, RAF/ref transforms, pointer guard, and reduced-motion detection.
- CollapsiblePanel provides lazy mount, optional unmount, inert/aria-hidden, measured-height fallback, and reduced motion.
- SlidingTabs supports keyboard navigation and ResizeObserver measurement.
- Loading screen uses cosmic canvas, brand lockup, live status, 13 pulse bars, retry/offline/timeout states.
- Supabase Realtime hook uses postgres_changes with 350ms debounce by default.
- Test script includes installer nav, mandatory check-in, upload retry, WO flow, KPI motion, loading, theme preference, Dispatch outcome, and related regression tests. Tests were not run in this audit.

UI validation limitations:
- Screenshot fixtures under `.verify-screenshots/` were removed during repository cleanup; no browser automation, device execution, or pixel-diff was performed.
- No FPS, memory, battery, GPU, or low-end Android measurements were taken.
- Accessibility observations are source-level patterns, not WCAG 2.2 certification.

Supabase advisor snapshot (observed 2026-12-28):
- Security: `login_rate_limits` has RLS but no policy; mutable search_path findings for `today_wib` and `enforce_attendance_server_time`; SECURITY DEFINER execute-grant findings for multiple RPCs; leaked-password protection disabled.
- Performance: 21 unindexed foreign-key findings; 17 auth/RLS initplan findings; 9 multiple-permissive-policy findings; 3 indexes reported unused at snapshot time.
- Do not blindly revoke SECURITY DEFINER grants; inspect intended callers and function bodies first.

Migration drift:
- Git contains migrations through `20261229_03_fix_verify_report_dispatch_id.sql`.
- Connected Supabase migration-history endpoint returned only `20261226201020 / verification_summary`.
- Reconcile this discrepancy before schema changes. Do not infer that every Git migration is applied or apply migrations from this document automatically.

These are backend follow-ups, not permission to change production schema during a design task.

## 11. Source map

- `src/index.css` — tokens, surface/elevation, motion, z-index, focus.
- `src/App.tsx` — route/state composition and auth gates.
- `src/components/AppShell.tsx` — responsive chrome/navigation.
- `src/config/navigation.ts` — role menus/path access.
- `src/context/AuthContext.tsx` — Supabase session/profile/role.
- `src/context/ThemePreferenceContext.tsx` — per-user theme.
- `src/components/installer/InstallerFloatingGlassNav.tsx` — glass nav.
- `src/components/installer/glassNavMotion.ts` — spring/geometry.
- `src/components/installer/WatermarkCameraModal.tsx` — camera/GPS watermark capture.
- `src/components/installer/InstallerWoFlow.tsx` — Installer WO detail flow.
- `src/components/ui/CollapsiblePanel.tsx` — expand/collapse.
- `src/components/ui/SlidingTabs.tsx` — tabs.
- `src/components/kpi/KpiCard.tsx`, `src/lib/kpiMotion.ts` — KPI/motion.
- `src/components/MoraJawsLoadingScreen.tsx` — loading.
- `src/pages/InstallerTasksPage.tsx` — Installer task buckets.
- `src/pages/VerificationPage.tsx`, `src/lib/verificationOps.ts` — verification/Dispatch outcomes.
- `src/pages/AttendancePage.tsx`, `src/components/AttendanceGate.tsx` — attendance.
- `src/pages/MapPage.tsx` — map.
- `src/pages/LiveChatPage.tsx` — chat.
- `src/lib/useRealtimeTables.ts` — Realtime.
- `supabase/migrations/` — schema/workflow history.
- `tests/` — regression tests.

---

**Maintenance:** Update this spec when shared tokens, motion primitives, role navigation, data contracts, or core workflows change. Keep observed implementation separate from proposed behavior.
