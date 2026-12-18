# HoverNotes — Phase 2: Feature Dependencies

Research date: 2026-12-17
Labels: **[C]** Confirmed from public HoverNotes pages/store listing, **[I]** Inference from those facts, **[U]** Unknown.
Purpose: show which features depend on which other features, browser capabilities, external services and plan entitlements, to bound an independent implementation.

## 1. Dependency graph (textual)

```
Account (Google sign-in, hovernotes.io app) [C/Phase 1]
 ├─ Plan entitlement (Free / Pro / passes / credit packs) [C]
 │   ├─ AI Notes minutes (20 free / unlimited Pro) [C]
 │   ├─ Live Translate minutes (10 free / 1 h per month paid / packs) [C]
 │   └─ Hovie access (paid/trial/pass/pack only; 12 req/min fair use) [C]
 ├─ Settings → Privacy: "AI input retention" toggle [C]
 └─ Learning materials (saved Hovie answers, exportable Markdown) [C: stored in HoverNotes account]

Browser extension (Chromium, Manifest V3) [C]
 ├─ Video detection / editor injection beside any HTML5 video [C]
 │   ├─ Manual notes editor (notion-like) → writes Markdown to chosen folder
 │   ├─ AI Notes → needs: internet + account + minutes; consumes video audio+visual
 │   │     ├─ screenshots picked by AI [C: paid]
 │   │     ├─ transcripts saved to vault [C: paid]
 │   │     ├─ notes language (24) [C]
 │   │     └─ custom prompts [C: paid]
 │   ├─ Manual screenshots (frame capture; fallback tab capture) [C]
 │   ├─ Focus mode (dim page distractions) [C]
 │   ├─ Speed/nav controls 0.1x–16x + ad mute/skip [C: Free]
 │   └─ Live Translate (replaces audio, Sync video) → needs account+minutes [C]
 ├─ File System Access API → chosen vault folder (notes + asset folder) [C]
 │   ├─ Brave requires flag; Firefox/Safari unsupported [C]
 │   └─ [I] persisted directory handle to auto-reconnect (mechanism not public)
 ├─ Hovie panel (in-editor) → needs: paid entitlement; reads open note, transcript w/ timestamps,
 │     screenshots when helpful, page details; web search; never rest vault [C]
 └─ Options: custom shortcut keys/step sizes, per-site enable/disable [C]

Website free tools (hovernotes.io) [C]
 ├─ Demo players: link or local file upload (speed, screenshots, notes, live translate) [C]
 ├─ Tools: Website→Markdown, PDF→Markdown, YouTube summarizer/notes, etc. [C]
 └─ Backend processing / storage / limits [U]
```

## 2. Hard dependencies (feature → prerequisite)

| Feature | Depends on | Status |
|---|---|---|
| Manual notes, screenshots, timestamps, controls, focus mode, MD save | Extension + a file/blob writable location (File System Access API on Chromium) — works offline, no login needed per FAQ | [C] |
| Saving into Obsidian vault | Folder chosen by user; permission persists; auto-reconnect claim | [C] (mechanism [U]) |
| AI Notes | Internet + HoverNotes account + servers (custom-trained AI) + AI minutes; audio & screenshots leave machine | [C] |
| AI-picked screenshots / transcripts to vault / 24-language output / custom prompts | Paid plan | [C] |
| Screenshot jump-back | Timestamp stored with each screenshot in the note | [C] |
| Protected-video screenshots | Tab-capture fallback when frame grab returns black | [C, not guaranteed] |
| Speed 0.1x–16x & keys | Access to the page's HTML5 `<video>` element | [C] (method [I]) |
| Ad mute/skip | YouTube-specific handling | [C as marketing] (mechanism [U]) |
| Live Translate | Server-side ASR/translation/TTS; audio replacement; "Sync video" delay; minutes | [C] (pipeline [U]) |
| Live Translate alongside AI Notes | Both features active in the same session | [C claims it works] |
| Hovie | Paid/trial/pass/pack entitlement; open note + video transcript w/ timestamps + page details + relevant screenshots; web search; per-note chat store | [C] (store location [U]) |
| Saved Hovie "learning material" | HoverNotes account (server-side artifact, not the vault) | [C] |
| Video detected on any site | Generic HTML5 video detection ("finds the video player on the page") | [C claim] (heuristics [U]) |
| Brave support | `brave://flags/#file-system-access-api` enabled | [C] |
| Firefox/Safari support | Not available (Firefox via `obsidian://` only explored) | [C] |

## 3. External services / platform dependencies
- **Chrome/Chromium extension platform**: Manifest V3, content scripts, extension storage, File System Access API, tab capture capability, extension APIs. **[C: MV3 + File System Access stated; others I]**
- **Google OAuth (website login)** — Phase 1 observation. **[C]**
- **Next.js/Vercel app + backend APIs** — Phase 1 observation of app shell only; API design not observed. **[C shell / U details]**
- **AI processing (AI Notes, Live Translate, Hovie)** — HoverNotes' "own custom-trained AI models" on its servers and those of its service providers (privacy policy/FAQ). Model vendor(s), speech and TTS vendors, web-search provider: **[U]**.
- **Video platforms**: no per-site setup claimed; platform-specific UI (YouTube ad skip, protected Udemy, DRM on Netflix disabled by default for controls). **[C]** Site adapters/injection specifics **[U]**.
- **Payment/billing**: subscription ($18/mo, $120/yr US, local pricing) and one-time passes/credit packs (day/month/6-month/year, Live Translate packs from $9.99). Processor: **[U]**.
- **PostHog (analytics)** — cited by HoverNotes for its own usage stats; whether the extension/site sends PostHog events: **[U]** (not verified, do not assume).

## 4. Data-flow classification (as stated publicly)

| Data | Location | Leaves device? |
|---|---|---|
| Notes (`.md`) | User-chosen folder (Obsidian vault) | No (manual notes) [C] |
| Screenshots | Vault asset folder, embedded in notes | Only when AI features need them [C] |
| Timestamps / video references | In notes | No [C] |
| Transcripts saved to vault | Vault (paid feature) | — (transcript is obtained by HoverNotes for AI anyway) [C/U] |
| Audio/frames for AI Notes | HoverNotes servers + service providers, stored, may train/improve models, not sold, deletion on request; retention opt-out in Settings→Privacy | Yes [C] |
| Live Translate audio | Server pipeline | Yes [I; "AI features processed on servers"] |
| Hovie context (open note, transcript, screenshots, page details) + web queries | HoverNotes servers; chats per note | Yes [C] |
| Hovie saved "learning material" | HoverNotes account | Yes [C] |
| Account identity / plan | hovernotes.io app (Google OAuth) | Yes [C/Phase 1] |
| Settings (keys, site list, retention) | Extension storage (likely local) | [I] |

## 5. Feature coupling / sequencing constraints (for an independent build)
- Notes/screenshots/controls are the **offline-capable core**; AI features are **online add-ons** that write into the same note and same folder. **[C]**
- Timestamped screenshots and click-to-jump require the note and the video to be linked by a stable video identifier and timestamp; public docs do not specify the encoding. **[I/U]**
- AI Notes and Hovie both need a **transcript with timestamps**; docs do not say whether the transcript is produced by HoverNotes' own speech recognition, taken from the platform's captions, or both — only that AI notes work "without transcripts/captions". **[C claim, U mechanism]**
- Live Translate's "Sync video holds the picture back" implies buffering/delaying video relative to audio; interacting with user speed controls is not documented. **[C, interplay U]**
- Entitlements gate AI Notes, Live Translate and Hovie; local core features are advertised as unlimited on Free. **[C]**
