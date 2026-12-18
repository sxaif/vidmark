# HoverNotes — Phase 2: High-Level Architecture Proposal (Independent Implementation)

Date: 2026-12-17
This is a **proposal for a clean-room, independent implementation** of the publicly documented user experience. It is **not** a description of HoverNotes' actual internal architecture (none of that was observed; see `04-technical-unknowns.md`). Every section marks **Confirmed behaviour to reproduce** (from `01`–`03`) separately from **Assumptions / design choices**.

## 1. Confirmed behaviours that drive the design
- **Local core, cloud AI** [C]: manual notes, timestamped screenshots, timestamps, vault save, focus mode, speed/nav controls and options work without an account and without AI; notes are plain Markdown in a user-chosen folder; screenshots are local files embedded in notes; AI Notes, Live Translate and Hovie run in the cloud, need internet + account entitlement, and send only what they need (audio, frames/screenshots, open note, transcript, page details). Notes are never stored in the cloud just to be viewed.
- **Chromium extension** [C]: Manifest V3; works beside any HTML5 video player found on a page; editor floats next to the video in the same tab.
- **Vault writing** [C]: File System Access API to a user-picked folder (recommended subfolder of an Obsidian vault), auto-reconnected on return; Brave flag required; Firefox/Safari unsupported today.
- **Feature set** [C]: manual + AI notes; manual (btn/Ctrl+K) + AI-picked screenshots; timestamp jump-back; 0.1x–16x speed with editable shortcuts/default keys and per-site disabled list; focus mode; Live Translate (voice replacement + delayed "Sync video", 11 output languages, alongside AI Notes); Hovie chat (open note + timestamped transcript + relevant screenshots + web search; append to note or save as account-side "learning material"; per-note history); plans/entitlements (Free/Pro/passes/credit packs) gating AI minutes and Hovie; privacy toggle for AI input retention.
- **Explicit non-features** [C]: no team features; no local/self-hosted AI; no open source; not Firefox/Safari.

## 2. Proposed architecture (logical)

```
┌───────────────────────── Browser (Chromium, MV3 extension) ─────────────────────────┐
│  Content script layer        In-page UI layer (isolated/shadow DOM)                    │
│  • video element detection   • Hover button, side editor (notion-like blocks)          │
│  • playback rate/nav keys    • screenshot camera btn, timestamp chips, click-to-jump   │
│  • focus-mode CSS            • translate toolbar, Hovie panel                           │
│  • ad-related hooks (opt.)   • settings/options surface                                │
│            │                         │                                                  │
│  Extension service worker    Local storage (settings, site allow/deny, persisted       │
│  • message routing           directory handle, session/entitlement cache)              │
│  • File System writer   ──►  User-chosen folder: <note>.md + assets/ (images)          │
│  • screenshot fallback (tab capture)                                                    │
└───────────────┬────────────────────────────────────────────────────────────────────────┘
                │ HTTPS (auth session token; explicit user consent for AI features)
┌───────────────▼──────────────────── Cloud (independent backend) ───────────────────────┐
│  API gateway / auth (OAuth) → entitlements, metering, retention settings               │
│  AI Notes service   : ingest video/audio stream  → notes stream (SSE/WS)              │
│  Live Translate svc : ASR → MT → TTS → audio stream (+ timing metadata for sync)      │
│  Hovie service      : context builder (note, transcript, screenshots, page) + web     │
│                       search + chat store + answer formatting                         │
│  Account store      : users, plans, passes/packs, learning materials, AI input         │
│                       retention flags, audit/metering counters                          │
│  Privacy: per-feature consent, no training use when retention setting is off           │
└────────────────────────────────────────────────────────────────────────────────────────┘
Website marketing/tools: static site + independent free-tool services (separate from extension)
```

### 2.1 Extension modules (proposed boundaries)
1. **Player adapter**: find active `<video>` (including same-origin/shadow DOM), expose play/pause/seek/rate/currentTime/duration; handle multiple players and SPA navigation; allow/deny list. *Assumption:* generic HTML5 detection is enough for listed platforms (HoverNotes claims no per-site setup).
2. **Playback controller**: rate clamp 0.1–16, fine steps, jump ±10 s, reset, preferred speed, overlay; keyboard handler that ignores editable targets; pitch preserved via standard media element behaviour.
3. **Focus mode**: inject CSS that dims non-video page chrome; scoped to listed sites via configurable selectors. *Assumption:* selector config per site, with generic fallback.
4. **Editor UI**: block-based editor (paragraph, headings, code, list, timestamp chip, image), autosave to the note file, undo; keeps AI-inserted blocks editable.
5. **Note mapper**: deterministic Markdown serializer/parser for round-tripping with Obsidian; owns filename and asset-path rules.
6. **Timestamp + media anchor**: encodes (video identity, seconds) in note; click seeks if same video is loaded, otherwise opens/loads the video at that time. *Assumption:* video identity = canonical URL (+ optional title/duration); this detail is not publicly documented.
7. **Capture module**: pause-safe frame grab of video pixels; fallback to tab capture when frame is black/protected; stores image into vault assets; returns reference + timestamp.
8. **Vault writer**: File System Access API permission flow, persisted directory handle, re-request permission on return, atomic writes (temp file + replace if handle allows).
9. **Cloud client**: authenticated SSE/WebSocket clients for AI Notes, Live Translate; Hovie request/response; entitlement + metering handshake; queue/retry; never sends data while feature is off.
10. **Options/storage**: keys, step sizes, preferred speed, site lists, AI retention consent; sync retention setting with backend.

### 2.2 Backend modules (proposed; all internal APIs are design choices)
- **Auth & plan service**: OAuth (Google), sessions, plan/pass/pack state, entitlement checks per request, monthly minute grants, one-time packs, fair-use rate limit (e.g., Hovie 12 req/min).
- **AI Notes service**: streaming pipeline (capture/upload segments → ASR/vision analysis → note summariser → streamed blocks + optional auto-screenshot triggers + optional transcript-to-vault artifact). Output language parameter. Idempotent session keys; resumable on reconnect.
- **Live Translate service**: streaming ASR → translation → TTS in the chosen output language; emits audio chunks + timing/delay metadata so the client can delay video ("Sync video"); stop restores original audio; metering per second.
- **Hovie service**: builds context strictly from the open note, the video transcript-with-timestamps, requested screenshots/images and page details; web-search tool with citations; per-note chat store; "append to note" and "save learning material" actions; refuses vault-wide access by construction.
- **Account artifacts**: learning materials (Markdown + metadata) stored per user, exportable.
- **Privacy/retention**: feature-level consent; retention off = no storage for training/improvement; deletion workflow.

### 2.3 Website (separate from extension)
- Static marketing pages (locales) and **separate** free-tool services; each tool must publish processing/retention rules (unlike the extension's local core, tools that accept uploads/links are server-side; do not reuse the "never uploaded" claim). Keep demo tools isolated from account data.

## 3. Confirmed vs assumed (explicit separation)

| Topic | Confirmed from public docs | Assumed / proposed (not from HoverNotes) |
|---|---|---|
| Extension platform | MV3, Chromium, File System Access API, 2.98 MiB [C] | Module split, message protocol, storage keys, UI framework |
| Vault writes | User-chosen folder, `.md` + local images, auto-reconnect, Brave flag [C] | Directory-handle persistence pattern, atomic write strategy, Markdown template/frontmatter, filename scheme, asset folder name |
| Video detection | "Finds the video player on the page", works on any browser video, 23 named platforms [C] | Detection heuristics, Shadow DOM/iframe handling, adapter configs |
| Screenshots | Camera icon + Ctrl+K/Ctrl+J, timestamped, jump-back, no player chrome, tab-capture fallback for black frames [C] | Frame-grab API, black-frame detection threshold, image format/quality, tab-capture implementation, timestamp Markdown syntax |
| Speed controls | 0.1–16x on the page's video element, pitch preserved, default keys S/D/Z/X/R/G/V, defaults disabled on 4 sites, Google limited to Drive/Docs/Meet [C] | Key handling strategy, overlay UI details, site-list storage, YouTube ad skip mechanism |
| AI Notes | Cloud, real-time, audio + visual, no transcript needed, 24 output languages, code/diagrams captured, streaming editable notes, 20 min free [C] | Model/vendors, frame sampling rate, chunking, transport, prompt design, note block schema, key-screenshot triggers, metering granularity |
| Live Translate | Replaces voice live, Sync video delays picture (default on), 11 output languages, works alongside AI Notes, 10 min free / 1 h paid / packs [C] | ASR/MT/TTS stack, audio routing/replacement method, buffer strategy, voice handling, captions (unknown) |
| Hovie | In-editor, context = open note + transcript w/ timestamps + page + relevant screenshots, web search w/ links, append-to-note, learning materials in account, per-note chats, never reads rest of vault, 12 req/min fair use, paid only [C] | Retrieval/prompt architecture, web-search provider, chat storage location, image attachment handling, answer formatting in notes |
| Accounts/plans | Google sign-in for hovernotes.io app, Free/Pro/passes/credit packs, prices, cancel anytime, no teams [C] | Backend endpoints, payment provider, session format, metering rounding, proration/refunds |
| Privacy | Local notes/screenshots; AI content sent to servers/providers, stored, may train unless deleted/opted out, not sold; retention toggle in Settings→Privacy [C] | Schema, retention periods, sub-processors (pending privacy-policy reading), consent UI details |
| Free website tools | Exist (link/file demos, converters, summarizers) [C] | Server pipeline, storage, limits — must be verified before building |

## 4. Validation plan before implementation
1. Answer `04-technical-unknowns.md` §5 (privacy-policy details) and §4 (web tools) from public pages only; never probe authenticated/private APIs.
2. Run a small independent spike (own code, not HoverNotes) to validate the riskiest assumptions: File System Access round-trip with Obsidian; generic video detection; frame grab vs. black-frame fallback; click-to-jump across reload/SPA; streaming notes UI with real-time edits.
3. Decide product boundaries early: exclude ad-skipping/DRM circumvention and platform-ToS-violating uploads from the independent build unless legally reviewed.
4. Measure unit economics for Live Translate/AI Notes minutes against the $18/mo + pass pricing; make metering simple and transparent.
5. Treat every [U] as a product decision, not a copy of HoverNotes; document chosen behaviour in user-facing docs.
