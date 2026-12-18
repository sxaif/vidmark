# HoverNotes — Homepage Analysis (Phase 1)

Target: `https://hovernotes.io/`
Captured: 2026-12-17 (REA browser capture + direct HTTP GET)
Evidence: `ev_5046955928b22bdeade53c4868f83f9e37f661c8d80a5c17b2394538199f7ad7` (page inspection), `ev_0456af8c2904dab9ebad688eef2cf17a7182fe9e7bf6a3a3ef09c10d2d82c121` (summary), screenshot `05-screenshots/01-homepage-landing.png` (sha256 `208a3f35…`)

## Page identity (Confirmed)

| Field | Value |
|---|---|
| URL | `https://hovernotes.io/` (HTTP 200, 137,221 bytes HTML) |
| Title | `HoverNotes — The AI Note Taker That Watches Your Video` |
| Meta description | "HoverNotes is the AI video note taker that watches your video with you and takes study notes for you. A free Chrome extension; review your notes later." |
| Canonical | `https://hovernotes.io/` |
| Robots | `index, follow` |
| Theme | `data-theme="light"`, font `Manrope` |
| OG image | `/og-image.png`, 1200×630 |
| Structured data | JSON-LD `Organization`, `WebSite`, `WebPage` (schema.org) |

Product positioning (page copy, Confirmed as marketing claims): an AI note taker for video — a Chrome extension that "watches the video with you" and writes study notes from what is on screen (code, slides, diagrams), not just captions.

## Section order (Confirmed, top to bottom)

1. **Navbar** — logo, product links, language switcher, `Log In` and `App` (both → `/home`), primary CTA `Add to Chrome`.
2. **Hero** — eyebrow "For professionals and serious learners"; H1 **"AI study notes from your course videos"**; subcopy; CTA `Add to Chrome`; proof row "4.7 from 112 reviews", "500,000+ notes captured", "30,000+ learners"; demo video cover (`/demo-video-covers/hovernotes-ai-notes-cover-1920.webp`).
3. **Social proof logo cloud** — "Trusted by learners worldwide"; named institutions/companies: UT Austin, Georgia Tech, Arizona State, UBC, Monash, TCS, Deloitte, IBM, Accenture, PwC; avatar cluster "+9k"; "4.7/5 from 112 reviews".
4. **Platform grid** — "Used everywhere people learn from video"; 23 cards, each with one-line benefit + "Learn more": YouTube, Bilibili, Udemy, Coursera, LinkedIn Learning, Skillshare, edX, Khan Academy, Vimeo, Pluralsight, MasterClass, TED Talks, Domestika, Nebula, Canvas LMS, Blackboard, Moodle, Panopto, Kaltura, D2L Brightspace, Google Classroom, Alison, Local Videos.
5. **Core differentiator** — H2 "The AI note taker that watches your video with you"; three points: "It watches the screen, not just the captions", "Clean study notes — instantly" (syntax-highlighted code, markdown), "Any video, any language"; inline try-it prompt linking to `/video-note-taker`.
6. **Feature grid** — H2 "Everything you need to learn from video"; 6 cards: AI-powered note taking; Saves to your Obsidian vault (pure Markdown, stored locally); Timestamped screenshots; Learn without the noise (focus workspace dims the page); Advanced video controls (0.1×–16×, keyboard shortcuts); Works wherever video plays.
7. **Beyond notes** — Live Translate (H2 "Understand every video, in any language"; 3 steps: play a video → pick a language → listen) and **Hovie** AI assistant ("Paid plans"; 3 steps: pause → ask in the note editor → add to note). Includes a mock note/chat UI with timestamped screenshot ("At 12:40 … Your screenshot at 12:38").
8. **Testimonials** — "What Our Users Say"; carousel of Chrome Web Store reviews (reviewer first name + initial, month/year), linked to `/reviews`.
9. **Blog** — "Latest from Our Blog"; 12 post cards with category, date, read time; link to `/en/blog`.
10. **Final CTA** — "Turn the next video you watch into notes you can review later"; `Start Taking Smart Notes` (→ Chrome Web Store with `utm_source=www.hovernotes.io`); pricing line: **"Free: unlimited notes and screenshots, plus 20 minutes of AI Notes · Unlimited Pro is $18 a month in the US"**.
11. **Footer** — 7 columns (Platforms, Tutorials, Articles, Product, Compare, Support, Legal); copyright "2026 HoverNotes"; language selector; a "Hide Hovie" toggle (own stylesheet `hovie-toggle.B5xlBSiO.css`).

## Stated pricing (Confirmed as displayed copy)

- Free tier: unlimited notes and screenshots, plus 20 minutes of AI Notes.
- Unlimited Pro: $18/month (US).
- Detailed pricing lives on `/en/pricing` (not fetched in this phase).

## Credibility signals shown (Confirmed as displayed)

- Chrome Web Store rating 4.7 from 112 reviews; "500,000+ notes captured"; "30,000+ learners"; logo cloud of universities/enterprises; named testimonials with dates.
- These are self-reported marketing figures — not independently verified.

## Inferences (not verified)

- The page is optimized for organic/SEO acquisition (24 platform landing pages, 29 `/vs/*` comparison pages, 12-post blog, 10 locales) — consistent with a content-led growth model.
- "Local storage option" wording on the app sign-in page suggests notes can stay on-device; the marketing site reinforces "pure markdown, stored locally on your device". The actual data flow (what leaves the browser for AI processing) is not observable from the public site.
- The "Hide Hovie" toggle implies Hovie has a persistent on-site widget that can be dismissed.

## Unknown (not observable in Phase 1)

- Backend services, AI model/provider, credit accounting, and storage architecture.
- Whether marketing site and app share a codebase/deployment.
- Conversion, traffic, and revenue figures.
- Any behavior behind authentication (`/home` → `/sign-in`).
