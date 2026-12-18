# HoverNotes — Phase 2: Technical Unknowns

Research date: 2026-12-17
Scope: technical details that public documentation does **not** establish. These are open questions to answer legally through public docs/site behaviour/own experiments — not by downloading or decompiling the extension, logging in, or probing private endpoints.
Labels: **[U]** Unknown (not publicly stated), **[C]** Confirmed public fact (for context).

## 1. Extension internals (out of scope to inspect; only public claims known)
- Architecture of the extension (content scripts, service worker, injected UI, shadow DOM, storage layout): **[U]**. Public: Manifest V3, 2.98 MiB package, v1.2.46 (2026-12-16), works in Chromium browsers, uses File System Access API. **[C]**
- How the editor is mounted beside the video (sidebar/overlay/iframe/DOM injection) and how split-screen is achieved: **[U]** (marketing: "floating notepad opens right beside your video").
- How the extension finds "the video player on the page" across arbitrary sites and handles multiple players/SHADOW DOM/cross-origin iframes: **[U]**.
- How speed control is applied (`video.playbackRate` assignment is the obvious mechanism per "sets the speed on the page's video element itself" **[C]**); how keyboard shortcuts avoid interfering with typing/site keys; how the per-site disabled list is implemented (declarative rules? runtime check?): **[U/I]**.
- YouTube ad mute/skip mechanism ("Mute, speed up or skip YouTube ads"): **[U]**.
- Focus mode: how recommendations/comments are dimmed (injected CSS on known selectors? generic overlay?): **[U]**.
- How automatic re-connect to the previously chosen folder works across sessions (persisted `FileSystemDirectoryHandle` in IndexedDB + permission re-request is the standard pattern): **[I/U]**.
- Screenshot capture mechanics: video-frame capture (canvas `drawImage`/`captureStream`/`requestVideoFrameCallback`?) vs. tab capture (`chrome.tabCapture`/`getDisplayMedia`?) for protected videos; how the "black frame" fallback is detected and triggered; whether DRM video is excluded: **[U]**. Public: player overlays are not in the image; protected Udemy courses may fall back to tab capture. **[C]**
- Image format, compression, dimensions, asset filename pattern, asset folder location: **[U]**.
- Markdown serialization: template/frontmatter/YAML keys, heading structure, timestamp syntax (e.g., link format), image embed syntax, how manual vs. AI vs. Hovie content are marked: **[U]**.
- How click-to-jump timestamp works across pages/navigations (URL param? player API? generic seek?): **[U]**.
- How notes are associated with a specific video (URL, video ID, title, duration) for reopening/continuing a note: **[U]**.
- Conflict handling when the same `.md` file is changed in Obsidian while open in HoverNotes: **[U]**.
- Extension options UI and stored settings schema: **[U]**.

## 2. AI features (server-side; no public protocol)
- Model family/vendor of "custom-trained AI", hosting, GPU/LLM/ASR/TTS stack: **[U]** (stated: own custom-trained models on HoverNotes servers and service providers; cloud; not local). **[C]**
- AI Notes pipeline: which video/audio frames are sampled and at what rate, chunk duration, how audio+vision are fused, streaming transport to the editor (SSE/WebSocket?), latency, how "real time" is achieved, how the notes language is enforced, how code blocks are produced, how key screenshots are chosen (vision trigger? scene change?): **[U]**.
- Transcript source for Hovie ("the video's transcript with timestamps"): platform captions vs. HoverNotes ASR; fallback when captions are unavailable: **[U]**. Note AI Notes explicitly works without transcripts/captions. **[C]**
- Hovie backend: model, retrieval/RAG over note+transcript+screenshots, web-search provider and citation format, image understanding, per-request limits, system prompt, chat persistence location (server vs. browser), rate-limit enforcement, entitlement checks: **[U]**.
- Live Translate pipeline: ASR → MT → TTS vendors, voice cloning/selection, latency, audio replacement method (WebAudio/MediaSource/canvas capture?), "Sync video" implementation (delay/buffer/drop frames?), how it coexists with speed changes and seeking, language auto-detection: **[U]**. The fixed 11-language output list (English, Español, Português, Français, Deutsch, Русский, العربية, हिन्दी, 中文, 日本語, 한국어) is **[C]**.
- AI input retention setting ("Settings → Privacy") scope (which AI features, server-side deletion timing, training opt-out): **[U]**; FAQ says retention can be turned off anytime and content may be used to train models unless deleted/opted out. **[C]**
- Credit/metering: how AI minutes are measured (wall-clock per video minute? processing time?), rounding, concurrency across devices, how passes/packs deduct, priority processing queue: **[U]**.

## 3. Account, web app and billing
- API surface of the hovernotes.io Next.js app (auth callbacks, plan/subscription endpoints, credits, learning materials CRUD): **[U]** — not probed; out of scope to probe authenticated endpoints.
- OAuth scopes requested at Google sign-in, session/cookie mechanism: **[U]** (Phase 1 only observed the Google identifier page; form was empty).
- Payment provider (Stripe/Paddle/Razorpay? UPI mentioned for India), tax handling, invoices, refunds, cancellation flow: **[U]**.
- Where "learning materials" and Hovie chats are stored and their schema/sync across devices: **[U]**.
- Team/sharing features: none exist. **[C]**

## 4. Website free tools (public, no auth)
- Whether "Paste a YouTube link or load a video file" tools process video server-side, how local files reach the server, retention/deletion, size/duration limits, usage limits per visitor, account requirement: **[U]** (privacy policy fetched; verify per tool before claiming).
- How YouTube-link tools fetch video/transcript (fetching streams client/server-side; platform ToS implications): **[U]**.
- Website-to-Markdown / PDF-to-Markdown / video summarizer implementations: **[U]**.
- Localization: 10 locales observed in Phase 1; the exact list of 54 "languages" on the store listing is listing metadata, not UI coverage. **[C metadata / U mapping]**

## 5. Privacy/security verification questions
- Public privacy policy claims need reading in detail (data categories, retention periods, sub-processors, deletion request route, training opt-out): **[pending — policy content was fetched to temp, not yet summarized]**.
- Where AI input retention toggle lives and its default: FAQ says Settings → Privacy, default unknown. **[C location claim / U default]**
- What analytics/telemetry the extension and site emit (PostHog cited for internal stats; not confirmed as extension telemetry): **[U]**.
- Whether screenshots/transcripts saved to the vault (paid) are identical to what is sent to servers: **[U]**.

## 6. Compatibility unknowns
- Exact browser/locale coverage of the extension UI vs. store metadata (54 languages): **[U]**.
- Behavior on DRM/EME video (e.g., Netflix, protected Udemy): speed controls disabled by default on Netflix only (user can enable?); screenshots may black-frame with tab-capture fallback; Live Translate/Hovie on DRM content: **[U]**.
- Mobile/tablet browsers: not supported (extension is desktop Chromium; 99.8% desktop usage stat). **[C/I]**
- Offline behavior of manual features — claimed works offline; screenshots of non-cached video offline impossible; exact offline editor availability: **[U/I]**.

## 7. Risk to an independent implementation (from unknowns)
- Legal/ToS: uploading platform video to servers, bypassing player speed caps, ad skipping, capturing frames from protected content — each carries policy/legal risk; an independent implementation should avoid ad-skip and DRM circumvention, and respect platform terms. **[I, not a HoverNotes fact]**
- Don't assume the extension's internal URI/message names, server endpoints, or storage keys; nothing here was observed and guessing them would be fabrication.
- Before building, resolve unknowns in this order: note/Markdown format + timestamp encoding; folder handle persistence; screenshot capture method for normal and protected video; transcript acquisition; AI Notes streaming contract (own design); Hovie context/chat storage; entitlements/metering.
