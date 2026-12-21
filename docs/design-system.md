# OCULA Design System

Source of truth for every screen. Colours follow the Clinical Vision guide (updated 1 Dec 2026);
layout and type started from the register page and the ui-ux-pro-max search (Minimalism & Swiss).

## Context

Optical clinic management for MRB Clinic (Pasay, Taguig). Trustworthy, calm, clean.

- Patient side (`/me/*`, public pages): mostly phones. One column, 44px+ touch targets, short forms.
- Staff and doctor side (`/staff/*`, `/doctor/*`): dense data (tables, exams, queues), mostly desktop and tablet.

## Colors

Live values are the `@theme` tokens in `src/index.css`; `.dark` overrides them for dark mode. New screens use these tokens, never raw hex.

| Token | Hex | Use |
|---|---|---|
| `navy-900` | `#102B46` | Brand panel, staff/doctor sidebar |
| `navy-800` | `#17385A` | Panel decoration circle |
| `navy-700` | `#1F4A6E` | Panel decoration, icon boxes |
| `navy-muted` | `#A5B0C9` | Secondary text on navy (8.1:1) |
| `brand` | `#102B46` | The sidebar's navy and navy accents (avatars, steps); a lighter navy in dark mode, where it would vanish. Hover `#1C4166` |
| `action` | `#2F4FD8` | Every button: solid buttons and the main "create" button (Book a visit, New patient), the selected tab, page and day; hover `#2541B2`. One exception: on the Job orders board each card's step button takes its column's colour (Send for processing white outlined, Mark ready blue, Hand over green). `action-text` for blue text on outlined and tinted buttons. Dark mode: `#4C66E0`, text `#B9C6F7` |
| `brand-link`, `brand-text` | `#077A86` | Teal links, accent text and focus ring: the guide's `#087E8B` a hair darker, so link text stays above 4.5:1 on Soft Ice (`#087E8B` measures 4.48). Lighter `#B4C3E3` in dark mode |
| `brand-on-dark` | `#39BFC5` | Vision Cyan: accent text and icons on navy |
| `ink` | `#102B46` | Headings, labels, input text |
| `muted` | `#566073` | Secondary text (4.5:1 or better on the page and on cards; checked in `src/lib/colorContrast.test.ts`) |
| `placeholder` | `#636B7A` | Placeholder only, never real content (4.5:1 on the page and on cards, the AA minimum). Set once for all inputs in `index.css`; typed text uses `ink` |
| `icon` | `#7B8499` | Field icons |
| `line` | `#E5EDF3` | Cool Border: card and divider borders (decorative) |
| `field-border` | `#7B8499` | Input borders (3.75:1 on white, passes the 3:1 minimum for UI components) |
| `page` | `#F3F7FA` | Soft Ice: app page background |
| `surface` | `#FFFFFF` | Pure White: cards, the top bar and menus |
| `error` | `#B42318` | Error text and borders (light `#FCA5A5` in dark mode) |
| `success`, `warning`, `danger`, `info` | `#1F7A4D`, `#B8860B`, `#B42318`, `#087E8B` | Solid status colours: dots, filled danger buttons, icons |
| `*-soft`, `*-ink`, `*-line` | per tone, see `src/index.css` | A status pill, badge or banner is the soft fill, the ink for its text and the line for its border (`bg-warning-soft text-warning-ink border-warning-line`). Each ink on its soft fill is contrast-tested in both modes |
| `neutral-soft`, `neutral-line` | `#EDF2F6`, `#D5DFE8` | Quiet grey for anything closed or inactive |
| `success` | `green-600` | Valid/match state |

Text on `brand` is white. Never put small white text on the solid `warning` or `info` colours (it fails 4.5:1); use the `*-ink` text on a `*-soft` fill.

## Typography

Inter for everything (loaded in `index.html`; `--font-inter` in `index.css`). Replaced Poppins and Plus Jakarta Sans: Inter is the standard of business software (Linear, Notion, GitHub, Figma), built for dense screens, with tabular numerals for IDs, phones and peso amounts. Desktop root size is 14px, with `text-xs` kept at 12px.

| Role | Size / weight |
|---|---|
| Page title | 32px / 700, line-height 1.2 (mobile 24-28px) |
| Brand headline | 44px / 700 (desktop panel only) |
| Body | 14px / 400 (16px for patient mobile inputs, avoids iOS zoom) |
| Label | 13px / 500 |
| Helper, error | 12px / 400 |
| Eyebrow | 10px, uppercase, tracking 0.22em, on navy only |

Minimum body size on mobile: 14px. Line-height 1.5+ for paragraphs.

## Spacing and radius

4px base. Gap between form fields 24px; label to field 7px.

| Context | Control height | Row/gap |
|---|---|---|
| Patient (mobile-first) | 44px inputs, 48px primary button | 24px between fields |
| Staff/doctor (dense) | 36-40px inputs, 40px table rows | 8-16px gaps |

Radius: fields, buttons, alerts `rounded-xl` (12px). Icon boxes `10px`. Cards `rounded-2xl`.

## Components

- **Field (IconField):** 44px box, `rounded-xl`, `1px` border `#DDE3EC`, white bg, 18px lucide icon at stroke 1.7 on the left, optional trailing action (Show/Hide). Visible label above, never placeholder-only.
- **Primary button:** `#3560E0`, white, 48px, `rounded-xl`, semibold, shadow `0 8px 20px -6px rgba(53,96,224,.5)`. Secondary: white with `#DDE3EC` border, ink text. Destructive: `#DC2626`.
- **Brand panel:** navy (`navy-900`) with two offset circles, logo + wordmark, headline, feature list. Desktop only (1024px+); mobile shows the form with a compact logo.
- **Alert:** `rounded-xl`, border `#DC2626/40`, `red-50` bg, `role="alert"`.
- **Icons:** lucide-react only, no emoji.

## States

| State | Rule |
|---|---|
| Focus | Border `#2F5BE0` + 3px ring `rgba(47,91,224,.15)`. Never remove focus rings; custom buttons get `ring-2 #2F5BE0` |
| Error | Border + 3px ring `#DC2626`; message under the field (12px, `#DC2626`) linked with `aria-describedby`; `aria-invalid`. Form-level errors in an alert at the top |
| Loading | Button: `LoaderCircle` spinner + verb text ("Creating account…"), disabled. Pages, panels and lists: one short status line (`Loading` in `components/EmptyState.tsx`: "Loading your visits…", `role="status"`, `aria-busy`); layout-keeping skeletons come later |
| Empty | Icon, one-line explanation, one action ("No appointments yet. Book a visit"). Never a blank area |
| Success | Inline confirmation text or toast; green only when the value is valid |
| Disabled | 50% opacity, `cursor-not-allowed`, still readable |

## Motion

Subtle only. Hover/focus transitions 150-250ms; no animation on width/height; respect `prefers-reduced-motion`.

## Known conflicts (need a decision)

1. **Fonts:** CLAUDE.md says Fraunces (headings) + Instrument Sans (body). The app now uses Inter (chosen over Poppins, IBM Plex Sans, Figtree and Noto Sans because it is the familiar standard of business apps). Fraunces and Instrument Sans were never adopted.
2. **Still open:** status pill colours (Waiting / In exam / Completed / Cancelled) have no hex codes from the guide yet, and dark mode is not re-themed to the guide.

## Rules for new screens

- Reuse these tokens; no new hex values in components, and no raw Tailwind palette colours (`amber-*`, `red-*`, `slate-*`). Status colours come from the status tokens above.
- Patient screens: mobile first, test at 375px; staff screens: test at 1024px and 1440px.
- Contrast 4.5:1 for text, 3:1 for icons and borders; keyboard reachable; touch targets 44px+ on patient side.
