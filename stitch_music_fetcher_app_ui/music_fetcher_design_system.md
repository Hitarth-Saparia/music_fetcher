---
name: "music_fetcher — Gradient Wave"
description: "Minimal, airy frosted-glass mobile design system with flowing sky-blue gradient waves, heavy grotesk headlines, and crisp black pill actions."
---

## Overview

`music_fetcher` is a minimal, high-craft mobile audio utility for fetching YouTube and Spotify links into tagged MP3s with embedded cover art. The interface pairs an airy, sunlit atmosphere—soft blurred sky-blue gradient waves dissolving into pure white—with heavy editorial grotesk typography and translucent frosted-glass surfaces. Every screen prioritizes breathing room, single-focus hierarchy, and Apple/Linear-grade tactile clarity.

## Colors

The palette anchors on pure white surfaces and flowing sky-blue waves (`#6BBFF2` to `#8ED0F7`) contrasted against deep ink-black interactive pills (`#09090B`) and dark gray body copy (`#43474B`). Semantic source badges (YouTube red, Spotify green) appear only when a link source is detected.

```yaml
colors:
  sky-wave: "#38BDF8"
  sky-wave-start: "#38BDF8"
  sky-wave-end: "#38BDF8"
  sky-tint: "#E0F2FE"
  youtube-badge: "#DC2626"
  spotify-badge: "#15803D"
  light:
    primary: "#000000"
    on-primary: "#FFFFFF"
    primary-container: "#38BDF8"
    on-primary-container: "#002B3D"
    secondary: "#456275"
    on-secondary: "#FFFFFF"
    secondary-container: "#E0F2FE"
    on-secondary-container: "#004C6C"
    surface: "#FFFFFF"
    on-surface: "#000000"
    surface-variant: "#F1F4F8"
    on-surface-variant: "#43474B"
    outline: "#6F7880"
    outline-variant: "#DBE4EC"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
  dark:
    primary: "#FFFFFF"
    on-primary: "#000000"
    primary-container: "#0B1220"
    on-primary-container: "#38BDF8"
    secondary: "#A8C8E0"
    on-secondary: "#0B1220"
    secondary-container: "#13263A"
    on-secondary-container: "#E0F2FE"
    surface: "#0B1220"
    surface-navy: "#0B1220"
    on-surface: "#FFFFFF"
    surface-variant: "#121B2B"
    on-surface-variant: "#B8C4D4"
    outline: "#7A8699"
    outline-variant: "#263244"
    error: "#FFB4AB"
    on-error: "#690005"
```

## Typography

A single grotesk sans-serif family (**Inter**) drives both bold editorial headlines (weight 700, `-0.05em` tight tracking) and clean, legible body copy (weight 400–500). **JetBrains Mono** supports the `music_fetcher` wordmark and technical metadata such as bitrate chips.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -2.2px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -1.6px
  headline-md:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -1.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.25px
  body-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: -0.1px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: -0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: -0.3px
```

## Layout & Spacing

Mobile-first single-column layout (`390px` frame) with generous horizontal page margins (`24px`) and deliberate vertical breathing room (`24px`–`32px` section gaps). Components sit on a strict `4px` / `8px` spatial grid. Bottom navigation docks cleanly above the safe area with generous tap targets.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Depth is achieved through **Frosted Glassmorphism** over the flowing sky-blue gradient wave backdrop: cards and floating bars use white at 60% opacity (`bg-white/60`), `backdrop-blur-xl`, a crisp subtle white/translucent hairline rim (`border border-white/80`), and an ultra-soft ambient shadow (`0 12px 36px -12px rgba(0, 76, 108, 0.12)`). Primary pill buttons sit flat in solid ink-black (`#09090B`) for sharp figure-ground contrast.

## Shapes

Generous, friendly curvature balances the heavy editorial typography. Frosted-glass cards use a `24px` radius (`rounded-xl`), inner chips and segmented controls step down to `12px` (`rounded-md`), and primary inputs, action buttons, and badges use full pill geometry (`rounded-full`).

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 16px
  lg: 20px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel crisp and weightless. Button presses and chip selections respond within `120ms` with subtle scale/opacity feedback, while toggle switches and source detection badges transition smoothly over `200ms` using `cubic-bezier(0.2, 0, 0, 1)`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Direct, minimal, and effortless—no marketing fluff or filler.
- **Capitalisation:** Sentence case for headlines, subtext, toggles, and notes; lowercase `music_fetcher` for the brand wordmark.
- **Action labels:** Short imperative verbs (`Fetch`, `Paste`).
- **Empty & helper copy:** Calm, concise guidance (`Paste a link to begin`, `Saves to Music folder`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Toggle** → `@components/toggle.html` — `toggle-standard`, `toggle-label`, `toggle-description`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
