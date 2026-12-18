# HoverNotes — Page & Route Inventory (Phase 1)

Source: links and `hreflang` in the public homepage HTML (`https://hovernotes.io/`) plus REA inspection of `https://hovernotes.io/sign-in`.
Scope: routes are **discovered**, not crawled. Only `/` and the `/home` → `/sign-in` redirect were actually loaded.

## Locales (Confirmed via `hreflang`)

`x-default`, `en` (`/`), plus `/zh`, `/ja`, `/it`, `/pt`, `/ru`, `/de`, `/es`, `/vi`, `/fr`.
Blog is namespaced by locale: `/en/blog`.

## Primary navigation (Confirmed)

`Extension`, `AI Video Notes`, `Live Translate`, `Tutorials`, `About`, `Blog` — plus language selector and `Log In` / `App` (both `/home`).

## Marketing routes

**Product / feature pages**
`/chrome-extension`, `/ai-video-notes`, `/video-note-taker`, `/local-video-note-taker`, `/video-to-notes`, `/video-to-screenshots`, `/youtube-to-notes`, `/youtube-to-screenshots`, `/youtube-video-summarizer`, `/obsidian-video-notes`, `/live-video-translate`, `/translate-youtube-video`, `/video-controls`, `/annotate-youtube-videos`, `/hovie`, `/ai-tutor`, `/ai-notes-maker`, `/tools`

**Use-case / vertical pages**
`/video-lecture-note-taker`, `/medical-lecture-notes`, `/it-certification-notes`, `/google-drive-video-notes`, `/zoom-note-taker`, `/skool-note-taker`, `/physics-wallah-note-taker`, `/bilibili-notes`, `/udemy-note-taker`, `/coursera-note-taker`, `/linkedin-learning-notes`

**Tutorials**
`/tutorials`, `/tutorials/youtube`, `/tutorials/udemy`, `/tutorials/coursera`, `/tutorials/linkedin-learning`, `/tutorials/bilibili`

**Articles**
`/articles/youtube-video-notes`, `/articles/udemy-video-notes`, `/articles/coursera-video-notes`, `/articles/linkedin-learning-video-notes`, `/articles/bilibili-video-notes`

**Comparisons (29)**
`/vs/chatgpt`, `/vs/coconote`, `/vs/eightify`, `/vs/evernote`, `/vs/fireflies`, `/vs/glasp`, `/vs/heptabase`, `/vs/keepframe`, `/vs/knowt`, `/vs/lunanotes`, `/vs/mem`, `/vs/mindgrasp`, `/vs/noteai`, `/vs/notebooklm`, `/vs/noteey`, `/vs/notegpt`, `/vs/notion-ai`, `/vs/notta`, `/vs/opennote`, `/vs/otter`, `/vs/recall`, `/vs/reflect`, `/vs/snipo`, `/vs/studyfetch`, `/vs/tactiq`, `/vs/tldv`, `/vs/turbo-ai`, `/vs/video-highlight`, `/vs/videonotebook`, plus hub `/best-ai-video-note-takers`

**Company / support / legal**
`/about`, `/contact`, `/faq`, `/press`, `/reviews`, `/updates`, `/affiliates`, `/en/pricing`, `/privacy-policy`, `/terms-of-service`, `/en/blog`

## App routes (Confirmed reachability)

| Route | Observed behavior |
|---|---|
| `/home` | Redirects unauthenticated visitors to `/sign-in` (same origin). Referenced as `Log In` and `App`. |
| `/sign-in` | Rendered sign-in page. Form with email + password fields (6 hidden inputs), `Sign in` submit, `Sign in with Google` OAuth button, `Forgot password?` and `Create an account` links. Copy: "Your account helps us track AI processing credits. With local storage option, all notes and screenshots remain in your vault on your computer." |

Note: during inspection the email field already contained a value. It was a personal email address; it is deliberately **not reproduced here** and was not used. Treat that field as PII and redact in any future captures. It indicates a pre-existing browser-profile credential/autofill, not a site feature.

Screenshot `05-screenshots/02-sign-in-redirect.png` (sha256 `845964e0…`) shows the Google-hosted identifier step ("Sign in with Google" / "to continue to hovernotes.io") with an **empty** email field — no personal data visible. The HoverNotes-hosted email/password form described above was observed in the DOM/accessibility capture, not in this screenshot; the page state changed between the two captures.

## External destinations (Confirmed)

- Chrome Web Store: `https://chromewebstore.google.com/detail/hover-notes-extension/fhdmbhgpabjkadpaafomaabbdckofphm` (CTA links add `?utm_source=www.hovernotes.io`)
- Microsoft Edge Add-ons: `ohmkaidmhppmhmgbpdmhjcdojgfejkhg`
- Discord: `https://discord.gg/yN4g5UhTx9`
- X/Twitter: `https://x.com/untilhamza`
- Support: `support@hovernotes.io`, `+1-573-414-0098`, 8206 Louisiana Blvd NE Suite A, Albuquerque, NM 87113, US

## Observations

- Every route above appears in the homepage nav/footer link graph (Confirmed). Existence of a rendered page per route is **not** confirmed.
- Route naming shows a deliberate SEO matrix: platform × format (notes / screenshots / summarizer) × audience (medical, IT cert, Zoom, LMS) plus competitor comparisons.
- Blog content is dated into 2026 and spans categories: AI Notes, Learning, Course Platforms, Obsidian, Developers.
