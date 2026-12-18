# HoverNotes — UI Components (Phase 1)

Basis: rendered homepage DOM (1,989 nodes) and accessibility tree (2,385 nodes) from `ev_5046955928b2…`; component boundaries from `astro-island` tags in the HTML.
All items below are **Confirmed** as present unless marked otherwise.

## Page shell

| Component | Implementation evidence | Content |
|---|---|---|
| Navbar | island `navbar.ZTPoPWNo.js` | Logo, 6 nav links, language selector, `Log In`, `App`, `Add to Chrome` |
| Footer | island `footer.CB_FepL-.js` | 7 link columns, copyright, language selector |
| Hovie toggle | stylesheet `hovie-toggle.B5xlBSiO.css` | "Hide Hovie" control, separate from island hydration |

## Section components (islands)

| Island module | Section |
|---|---|
| `home-hero-section.DhH1BXM4.js` | Hero: eyebrow, H1, subcopy, CTA, rating/metrics row, demo video cover |
| `platform-logo-cloud-section.gsLhXfVv.js` | "Trusted by learners worldwide" logo cloud + avatar cluster |
| `learning-tools-section.Dczos-gf.js` | Platform grid, differentiator block, feature grid, Live Translate + Hovie blocks |
| `testimonial-carousel-section.CaqTsnIX.js` | Review carousel with prev/next affordance |
| `blog-section.CJTaEoPy.js` | 12 blog cards |
| `primary-cta-section.CCF4Cmvh.js` | Final CTA + pricing line |

Note: "learning-tools-section" hydrates several visually distinct blocks; treat it as one interactive unit rather than six components.

## Repeated UI patterns

- **Card grid**: platform cards (23) and feature cards (6) share the pattern icon/heading/one-line description/"Learn more" link.
- **Step list**: numbered 1–2–3 rows used twice (Live Translate, Hovie).
- **Mock product UI**: a fabricated note editor panel with "At 12:40 … Your screenshot at 12:38", `Add to note` / `Save` buttons, and a chat bubble — static marketing mock, not the live app.
- **Proof chips**: "4.7 from 112 reviews", "500,000+ notes captured", "30,000+ learners".
- **CTA button pair**: primary `Add to Chrome` / `Start Taking Smart Notes`, secondary text link.

## Interactive elements

- Language selector (footer + navbar) with 10 languages: English, Chinese, Japanese, Italian, Portuguese, Russian, German, Spanish, Vietnamese, French.
- Testimonial carousel (auto/next-previous).
- Demo video player surface in hero (cover image `hovernotes-ai-notes-cover-1920.webp`).
- "Try it on a video" inline prompt linking to `/video-note-taker`.
- Sticky/global Hovie widget with dismiss control.

## Visual system (Confirmed from markup/CSS class names)

- Design tokens: `bg-ploy-background-primary`, `text-ploy-text-primary`, `data-theme="light"` — semantic token naming from the Ploy Astro starter.
- Typography: Manrope, self-hosted woff2 (`/fonts/4c9affa5bc8f420e-s.p.woff2`), with `'Manrope Fallback'` metric fallback.
- Imagery: WebP illustrations under `/illustrations/`, `/learning-tools/`, `/demo-video-covers/`; inline SVG brand icons (`/chrome-icon.svg`, `/obsidian-icon.svg`).
- Layout: single-column, `min-h-screen`, `overflow-x-hidden`, max-width content bands.

## Accessibility signals (Confirmed)

- Full accessibility tree exposed (2,385 nodes, 33,495 bytes of accessible text).
- Semantic landmarks: `nav`, `main`-level headings H1→H2→H3→H4 hierarchy is coherent.
- Form controls on `/sign-in` expose `Email` and `Password` labels (5 and 8 chars).
- Contrast/ARIA quality is **not** assessed in this phase (Unknown).

## Inferences (not verified)

- Islands suggest selective hydration; most content is server-rendered static HTML, with interactivity limited to navbar, carousel, language switch, and CTA tracking.
- The mock note UI likely mirrors the real extension side panel, but the extension internals are out of scope and were not inspected.
