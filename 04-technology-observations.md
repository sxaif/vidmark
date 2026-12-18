# HoverNotes — Technology Observations (Phase 1)

Everything here is externally observable only. No application JavaScript was executed by REA, no source maps were fetched, and no extension internals were inspected.

## Marketing site (`https://hovernotes.io/`)

| Observation | Evidence |
|---|---|
| Static site generator: **Astro 7.4.4** | `<meta name="generator" content="Astro v7.4.4">` |
| Starter/template: Ploy | `<meta name="ploy-astro-starter-version" content="1.0.0">`; assets under `/_ploy_static/_astro/`; token classes `bg-ploy-*` |
| Islands architecture | 8 `<astro-island component-url=…>` hydrations (navbar, hero, logo cloud, learning tools, testimonials, blog, CTA, footer) |
| Build output hashed | e.g. `home-hero-section.DhH1BXM4.js`, `hovie-toggle.B5xlBSiO.css` |
| Fonts self-hosted, preloaded | `/fonts/4c9affa5bc8f420e-s.p.woff2`, `font-family: Manrope, 'Manrope Fallback'` |
| Edge analytics: Cloudflare Insights | `https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092` |
| SEO: canonical, OG/Twitter, JSON-LD Organization/WebSite/WebPage, 10 hreflang locales, sitemap-ready route graph | head metadata |
| Verification meta present | `naver-site-verification` |
| Images modern format | WebP illustrations; SVG favicon/`icon.svg`; PNG OG image 1200×630 |

Landing page resource counts at capture: 22 scripts, 27 resources, 228 DOM-referenced URLs. Cross-origin exclusions reported by the capture: 8 scripts, 9 resources, 22 metadata URLs (`disallowed_origin`) plus 5 unsupported-URL resources — so third-party assets exist beyond `hovernotes.io`, but their origins were not enumerated in this phase.

## Web app (`/home` → `/sign-in`)

| Observation | Evidence |
|---|---|
| Framework: **Next.js App Router** | `/_next/static/chunks/…`, route groups `(login)` / `(product)` in chunk paths |
| Hosting: **Vercel** | deployment id `dpl=…` in asset URLs |
| Vercel Speed Insights + Web Analytics | scripts with `data-sdkn` / `data-sdkv` markers; `/insights` |
| Fonts via `next/font` | `Manrope Fallback` naming |
| Auth UI: email+password plus Google OAuth | sign-in form (6 hidden inputs), `Sign in with Google`, `Forgot password?`, `Create an account` |
| Client storage empty at capture | `usage_bytes: 0` for `https://hovernotes.io` |
| No network/console at attach | observation begins at REA attach; 0 requests recorded in-window |

A large `9da6db1e-*.js` chunk (~209 KB) is consistent with a framework/vendor bundle. Exact bundle contents are **Unknown** (not decompiled).

## Split-stack inference (not verified)

- Marketing site (Astro, `/`) and product app (Next.js, `/home`, `/sign-in`) appear to be **separate deployments** on the same domain, sharing the brand and the `Manrope` typeface. Confirmed only as two different frameworks on one origin; repo/deployment topology is Unknown.
- Cloudflare beacon on the marketing site plus Vercel analytics on the app suggests two hosting/observability paths; actual CDN/edge configuration is Unknown.

## Browser/environment facts at capture

- Chrome 159.0.8154.60 (revision `@5489ff22…`), CDP protocol 1.3, Windows UA.
- Host platform/architecture not observed by REA; debugger attachment state unknown.
- Accessibility text retained verbatim (33,495 bytes); console text, bodies, cookies, storage values, WebSocket payloads never retained by design.

## Explicit non-findings

- No public API endpoints, GraphQL operations, or backend hostnames were observed on the public pages.
- No source maps were fetched; none are claimed.
- No extension package was downloaded, unpacked, or inspected.
