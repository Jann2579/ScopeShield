---
name: "ScopeShiel - Calm Intake Design System"
description: "Light, calm, trustworthy step-by-step intake form design system for ScopeShiel, built on airy sky-blue surfaces, crisp white cards, and clear semantic status indicators."
---

## Overview

ScopeShiel is a calm, trustworthy, and friendly web app for freelancers that turns vague client project requests into clear, structured briefs. Inspired by focused step-by-step intake forms, every screen presents one focused task inside a generous white card floating over an airy light-blue canvas.

The visual language pairs **Minimalism** with **Tactile Paper Craft**: crisp 1px sky-tinted borders, soft ambient shadows, 12px–16px rounded corners, and an origami-inspired brand mark of clasped hands releasing a butterfly.

## Colors

The palette is strictly light-mode, anchored in calm sky blues and high-legibility deep slate-navy ink (`#12324A`). Status colors are always paired with both an icon and a text label—never color alone.

- **Primary (`#1E73BE`):** Used for primary action buttons, active stepper indicators, and key interactive links, paired with `#FFFFFF` text.
- **Surfaces (`#F3F9FE`, `#FFFFFF`, `#E4F2FC`, `#CBE6F8`):** `#F3F9FE` forms the calm page background; `#FFFFFF` cards sit above it with a 1px `#D6E8F7` border; `#E4F2FC` and `#CBE6F8` highlight callouts, progress tracks, and secondary badges.
- **Ink (`#12324A`):** Deep navy-slate for all headings and body text, with muted slate (`#4A6B82`) for helper captions and disabled states.
- **Semantic Statuses:** Confirmed green (`#1E8A5A`), Unclear amber (`#B7791F`), and Missing red (`#C0392B`), each paired with soft tinted containers for accessible pill badges.

```yaml
colors:
  primary: "#1E73BE"
  on-primary: "#FFFFFF"
  primary-hover: "#165C99"
  on-primary-hover: "#FFFFFF"
  primary-container: "#E4F2FC"
  on-primary-container: "#12324A"
  secondary-container: "#CBE6F8"
  on-secondary-container: "#12324A"
  background: "#F3F9FE"
  on-background: "#12324A"
  surface: "#FFFFFF"
  on-surface: "#12324A"
  surface-subtle: "#E4F2FC"
  on-surface-subtle: "#12324A"
  surface-accent: "#CBE6F8"
  on-surface-accent: "#12324A"
  on-surface-muted: "#4A6B82"
  outline: "#A8CCE8"
  outline-variant: "#D6E8F7"
  confirmed: "#1E8A5A"
  on-confirmed: "#0C0C0C"
  confirmed-container: "#E8F6EF"
  on-confirmed-container: "#145E3D"
  unclear: "#B7791F"
  on-unclear: "#1F1F1F"
  unclear-container: "#FEF5E7"
  on-unclear-container: "#7A4F10"
  missing: "#C0392B"
  on-missing: "#FFFFFF"
  missing-container: "#FDEDEB"
  on-missing-container: "#8B241A"
  butterfly-accent: "#F5C451"
  on-butterfly-accent: "#12324A"
```

## Typography

**Poppins** provides a friendly, rounded geometric voice for the "ScopeShiel" wordmark, step headings, and button labels. **Commissioner** delivers warm, clean legibility at 16px for all body copy, form inputs, and generated briefs. **Spline Sans Mono** is reserved for structured snippet previews or AI/rules metadata when needed.

```yaml
typography:
  display-md:
    fontFamily: "Poppins"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 44px
    letterSpacing: -0.5px
  display-md-mobile:
    fontFamily: "Poppins"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Poppins"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Poppins"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Poppins"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Poppins"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Commissioner"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Poppins"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Poppins"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
```

## Layout & Spacing

ScopeShiel uses a centered single-column intake layout (`max-width: 760px`) on desktop and a fluid full-width layout with `16px` horizontal padding on mobile. Generous internal card padding (`24px` on mobile, `32px`–`40px` on desktop) and an 8px spacing scale keep every screen calm and uncluttered.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 40px
  section: 48px
```

## Elevation & Depth

Hierarchy relies on crisp **1px `#D6E8F7` borders** paired with **soft ambient sky-tinted shadows** (`0 8px 24px -4px rgba(18, 50, 74, 0.06), 0 2px 6px -1px rgba(18, 50, 74, 0.04)`). Cards never stack more than two levels deep, and nested callouts use flat `#E4F2FC` or `#CBE6F8` tonal fills without extra shadows.

## Shapes

Generous rounded corners reinforce the friendly, approachable feel: `16px` (`rounded-lg`) for primary intake cards, `12px` (`rounded-md`) for buttons, inputs, and inner callout blocks, and `9999px` (`rounded-full`) for status pills, stepper nodes, and the AI/Rules mode badge.

```yaml
rounded:
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is gentle and reassuring. Interactive hover/focus transitions complete in `150ms`. The opening splash screen animates the origami clasped hands opening upward and the butterfly lifting over `2.5s` before fading smoothly into Step 1. All animations respect `prefers-reduced-motion: reduce`, falling back to a static logo and progress bar.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  splash-reveal:
    duration: 2500ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Calm, clear, encouraging, and practical—never pushy or filled with jargon.
- **Capitalisation:** Sentence case for all headings, labels, tooltips, and buttons (e.g., "New request", "Analyze request", "Copy client email").
- **Button labels:** Action-oriented verb phrases ("Analyze request", "Back", "Next: Review", "Copy brief").
- **Status & feedback:** Always pair status color with an icon and clear text label (`Confirmed`, `Unclear`, `Missing`). Error banners explain what happened in plain language and offer a direct retry action.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Stepper** → `@components/stepper.html` — `stepper-standard`, `stepper-invalid`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
