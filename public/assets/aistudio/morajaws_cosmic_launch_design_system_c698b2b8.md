---
name: "MoraJaws Cosmic Launch"
description: "Unified cinematic Cosmic Launch loading design system with Iridescent Oil Slick 3D typography, atmospheric solar spotlight, and minimal Pulse Bars."
---

## Overview

MoraJaws Cosmic Launch is a unified, mobile-first loading experience for session validation and attendance verification. It evokes a futuristic technology system launching through a deep navy cosmic atmosphere, illuminated by purple-magenta nebulae, pink-orange solar light rays, a dark futuristic skyline, and reflective water. The brand identity pairs the original MoraJaws rocket mark directly beside the 3D Oil Slick Canvas wordmark over open cosmic space, keeping the interface minimal, calm, and free of decorative clutter.

## Colors

The palette anchors on deep cosmic navy surfaces (`#0F1227`, `#090C21`) contrasted with luminous iridescent violet (`#D5BAFF`), electric cyan (`#5BD6EE`), and warm pink-orange solar accents (`#FFB1C6`, `#FFAE52`).

- **Primary:** Iridescent violet for brand highlights, active pulse bars, and luminous accents.
- **Secondary:** Electric cyan for thin-film specular highlights and pulse bar shimmer.
- **Tertiary:** Pink-orange solar horizon glow for atmospheric light scattering and water reflections.

```yaml
colors:
  solar-gold: "#FFAE52"
  nebula-magenta: "#F5B8FF"
  oil-cyan: "#6EE7FF"
  light:
    primary: "#5811AF"
    on-primary: "#FFFFFF"
    primary-container: "#7136C8"
    on-primary-container: "#DFC9FF"
    secondary: "#006877"
    on-secondary: "#FFFFFF"
    tertiary: "#870343"
    on-tertiary: "#FFFFFF"
    background: "#FBF8FF"
    on-background: "#171A2F"
    surface: "#FBF8FF"
    on-surface: "#171A2F"
    surface-variant: "#E9DFF2"
    on-surface-variant: "#4B4453"
    outline: "#7C7485"
  dark:
    primary: "#D5BAFF"
    on-primary: "#42008A"
    primary-container: "#7136C8"
    on-primary-container: "#DFC9FF"
    secondary: "#5BD6EE"
    on-secondary: "#00363F"
    tertiary: "#FFB1C6"
    on-tertiary: "#650030"
    background: "#0F1227"
    on-background: "#DFE0FE"
    surface: "#0F1227"
    surface-container-lowest: "#090C21"
    surface-container-low: "#171A2F"
    surface-container: "#1B1E34"
    surface-container-high: "#26283F"
    on-surface: "#DFE0FE"
    surface-variant: "#4B4453"
    on-surface-variant: "#CDC3D6"
    outline: "#968D9F"
```

## Typography

**Montserrat** (ExtraBold 800) powers the 3D Oil Slick Canvas wordmark and primary brand presence, while **Montserrat** (Medium 500 / Regular 400) renders clean, legible Indonesian loading status copy beneath the wordmark. **Space Mono** is available for subtle technical fallback if ever needed, though loading screens remain minimal.

```yaml
typography:
  display-lg:
    fontFamily: "Montserrat"
    fontSize: 48px
    fontWeight: 800
    lineHeight: 54px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Montserrat"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Montserrat"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.2px
  body-md:
    fontFamily: "Montserrat"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 22px
    letterSpacing: 0.1px
  body-sm:
    fontFamily: "Montserrat"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.15px
  label-md:
    fontFamily: "Space Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.4px
```

## Layout & Spacing

Mobile-first full-screen composition (`360x800` to `412x915`) scaling cleanly to desktop (`1280x1024+`) with safe-area awareness (`env(safe-area-inset-*)`) and zero horizontal overflow. The brand lockup (Rocket SVG directly beside the 3D Oil Slick wordmark) sits centered in the open cosmic sky, with the dynamic loading status directly beneath the wordmark and the horizontal Pulse Bars beneath the status.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Depth is achieved purely through atmospheric layering rather than UI cards or glass containers: deep cosmic backdrop, multi-depth drifting nebula, upward-launching rocket with controlled bloom, futuristic city silhouette, animated water reflections, and soft volumetric solar spotlight rays. The logo and 3D typography float directly in the atmosphere with no enclosing box, card, pill, or glassmorphism container.

## Shapes

UI elements use soft, minimal pill and rounded bar geometry for the Pulse Bars (`9999px` capsule tips) while keeping the overall canvas frameless and organic.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

All motion is continuous, seamless, and GPU-friendly at 60 FPS:
- **Live Wallpaper:** Slow multi-depth nebula drift, subtle twinkling stars, smooth upward rocket trajectory with luminous exhaust bloom, and gentle horizontal water ripples.
- **3D Typography:** Expensive distance-field bevel and extrusion are rasterized once into an offscreen canvas; only the iridescent specular sweep animates per frame.
- **Pulse Bars:** 13 vertical bars with staggered smooth vertical scaling and soft iridescent glow.
- **Accessibility:** Respects `prefers-reduced-motion` and pauses loops when `document.hidden` is true.

```yaml
motion:
  pulse-bar:
    duration: 1400ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 0.2, 1)
  shimmer-sweep:
    duration: 5200ms
    delay: 0ms
    timingFunction: linear
  status-fade:
    duration: 350ms
    delay: 0ms
    timingFunction: ease-out
```

## Voice & Content Strategy

Copy is concise, calm, and written in natural Indonesian (`Memeriksa sesi pengguna...`, `Menghubungkan sistem...`, `Memeriksa absensi...`, `Memastikan status kehadiran hari ini...`). Never show decorative telemetry (`CORE INIT.`, `SYNC WIB // DIGITAL CORE.`), fake percentages, or redundant status badges.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Loading** → `@components/loading.html` — `loading-linear`, `loading-linear-2`, `loading-circular`, `loading-circular-2`, `loading-meter`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Do's and Don'ts

- **Do** place the original MoraJaws rocket SVG directly beside the 3D Oil Slick Canvas wordmark.
- **Do** cache the 960x330 distance-field bevel rasterization once and animate only the reflection/shimmer layer.
- **Do** use Pulse Bars (11-15 vertical bars) as the sole primary loading indicator.
- **Don't** wrap the logo or typography in a box, card, pill, or glass container.
- **Don't** use circular spinners, three-dot loaders, fake percentages, or conventional progress bars.
- **Don't** display `CORE INIT.`, `SYNC WIB // DIGITAL CORE.`, or decorative telemetry labels.
