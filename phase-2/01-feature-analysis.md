# HoverNotes — Phase 2: Feature Analysis

Research date: 2026-12-17
Method: public pages fetched over HTTP (`Invoke-WebRequest`, UTF-8) from `hovernotes.io` and the public Chrome Web Store listing page. No login, no authenticated pages, no extension download/inspection, no code execution of the product.
Evidence labels used throughout:
- **[C]** Confirmed — stated in a public HoverNotes page / listing (marketing claims are recorded as claims).
- **[I]** Inference — analyst deduction from [C] facts; may be wrong.
- **[U]** Unknown — not publicly stated; must not be invented.

## Sources
| # | URL | Notes |
|---|---|---|
| S1 | `https://hovernotes.io/en/features` | 23 platforms, feature grid |
| S2 | `https://hovernotes.io/chrome-extension` | How it works (3 steps) |
| S3 | `https://hovernotes.io/obsidian-video-notes` | Output format, vault save |
| S4 | `https://hovernotes.io/video-controls` | Speed 0.1x–16x, shortcuts, defaults |
| S5 | `https://hovernotes.io/video-to-screenshots` / `/youtube-to-screenshots` | Screenshot feature |
| S6 | `https://hovernotes.io/live-video-translate` | Live dubbing, 11 languages, sync video |
| S7 | `https://hovernotes.io/hovie` | Hovie assistant |
| S8 | `https://hovernotes.io/faq` | Behavioural/technical Q&A |
| S9 | `https://hovernotes.io/en/pricing` | Plan limits and features |
| S10 | `https://hovernotes.io/tutorials/youtube`, `/tutorials/udemy`, `/tutorials` | Step-by-step walkthrough |
| S11 | `https://hovernotes.io/en/blog/getting-started-hovernotes` | Usage stats, keyboard shortcuts, first-run flow |
| S12 | `https://hovernotes.io/en/blog/screenshots-from-youtube-video` | Screenshot quality guidance (mostly manual methods) |
| S13 | `https://chromewebstore.google.com/detail/fhdmbhgpabjkadpaafomaabbdckofphm` | Listing: overview, details (v1.2.46, 2.98 MiB, updated Dec 16 2026, 54 languages), privacy answers |
| S14 | `https://hovernotes.io/privacy-policy` | Referenced; content fetched, only cited where stated |

## 1. Feature inventory

### F1. AI Notes (real-time AI note generation)
- **User problem [C/S1,S13]**: re-watching long videos to find one insight; transcripts miss code, diagrams, equations shown on screen.
- **Inputs [C/S8,S13]**: video audio + visual frames/screenshots; optional transcript (Hovie uses "the video's transcript with timestamps"); user-chosen notes language; target folder.
- **Outputs [C/S3,S8]**: AI-written study notes in Markdown, headings, syntax-highlighted code blocks, timestamps; optional key screenshots picked by AI (Pro/paid per S9, "AI picks screenshots for your notes"); optional transcripts saved to vault (Pro, S9).
- **Observable behaviour [C/S10,S11,S13]**: notes stream/appear "in real time" while the video plays and are editable as they appear; processing runs on HoverNotes servers and service providers ("cloud"); requires an internet connection; works without captions/transcripts; 24 output languages (S8: English, Chinese Simplified/Traditional, Japanese, Korean, Spanish, German, French, Italian, Portuguese, Russian, Arabic, Hindi, Vietnamese, Thai, Swahili, Turkish, Ukrainian, Hebrew, Persian, Indonesian, Malay, Polish, Dutch); custom prompts for AI Notes listed as Pro (S9); "Priority AI processing" listed as Pro (S9).
- **Limits [C/S8,S9]**: Free = 20 minutes of AI Notes; paid = unlimited AI Notes.
- **Accuracy [C/S8]**: described as "accurate enough to study from for most lectures and tutorials, but check anything you'll rely on".
- **UI [C/S10]**: hover over video → HoverNotes button → floating notepad/editor opens beside the video; editor has "Start AI Notes" toggle; camera icon in editor; Notion-like block editor.
- **[U]**: model/provider identity, request protocol, chunking, how video frames are sampled, credit accounting per minute, streaming format, note file naming/frontmatter.

### F2. Manual notes & Notion-like editor
- **User problem [C/S10]**: add personal thoughts alongside AI notes without switching apps.
- **Behaviour [C/S10,S13]**: floating notepad opens right beside the video in the same tab; user types notes; "split-screen view: watch and note-take side-by-side"; edits saved as Markdown; everything editable after generation; one-click "open in Obsidian" (S8).
- **Shortcuts [C/S11]**: in the note editor, `Ctrl+K` (`Cmd+K` on macOS) captures a screenshot and inserts it; `Ctrl+J` (`Cmd+J`) inserts/saves a timestamp. Hovie toggle: `Ctrl+/` / `Cmd+/` (S7).
- **[U]**: editor internals, autosave debounce, conflict handling if the file is edited in Obsidian.

### F3. Timestamped screenshots
- **User problem [C/S5]**: pause, use OS screenshot tool, crop, paste, and lose the video moment; blurry captures due to low playback resolution.
- **Behaviour [C/S5,S8,S11,S13]**: one click on the camera icon in the editor grabs the current video frame, timestamps it, stores the image in the vault's asset folder, embeds it in the note; clicking the screenshot/timestamp in the note jumps the video back to that moment. Clean frames of the video canvas (no player UI/timeline). Stored locally.
- **Protected video fallback [C/S8]**: "some copy-protected videos, such as on some Udemy courses, give black frames to screenshot tools; HoverNotes then captures the tab instead, but that isn't guaranteed to work on every protected course."
- **Quality guidance [C/S12, marketing advice]**: pause first; raise player resolution; avoid motion blur.
- **Auto-capture [C/S8,S9]**: AI can pick key frames and place screenshots into notes when the user enables it (S8; listed under Paid/Pro on S9).
- **Limits [C/S9]**: screenshot capture unlimited on Free.
- **[U]**: exact image format/resolution/naming, timestamp marker format in Markdown, how "captures the tab" is triggered (extension API vs. page), asset folder name.

### F4. Obsidian / Markdown vault storage (local-first)
- **User problem [C/S3]**: notes trapped in SaaS silos; desire for notes in own Obsidian vault/graph.
- **Behaviour [C/S3,S8,S11,S13]**: notes are plain `.md` files written directly to a user-chosen folder (recommended: subfolder inside the Obsidian vault, e.g. `/HoverNotes`); screenshots saved beside them in the vault's asset folder and embedded; compatible with Obsidian graph view, backlinks, tags, search, plugins; works with any Markdown editor without Obsidian; files remain readable offline once written.
- **First-run [C/S8,S11]**: before the first note HoverNotes asks where to save; "Connect Vault" pick/create a folder; subsequent sessions reconnect automatically ("10,252 of 18,391 people were reconnected to the same folder automatically", S11). Extension only accesses the chosen folder; it reads/changes notes there to open, edit and search them (S8).
- **Technical basis [C/S8]**: uses the browser's **File System Access API**; Brave needs `brave://flags/#file-system-access-api` enabled; Firefox and Safari unsupported (Firefox being explored via Obsidian `obsidian://` app URL protocol — no release date); Chrome, Edge, Brave, Comet, other Chromium browsers supported; Manifest V3.
- **Exports [C/S9,S8]**: export notes to PDF or Word (Free); "Export your video notes as markdown to share" (S11); answers saved as "learning material" can be exported as Markdown (S7).
- **[U]**: Markdown template (frontmatter? YAML keys? heading conventions? filename pattern), asset folder convention, handling of renames/moves, vault re-connect persistence mechanism.

### F5. Video controls (speed / skip / reset)
- **User problem [C/S4]**: YouTube free caps at 2x (4x Premium), course players cap similarly; dense tutorials need slow-motion, slow lectures need speed.
- **Behaviour [C/S4]**: speed 0.1x–16x ("the fastest Chrome allows") applied "on the page's video element itself", so works on any site with HTML5 video and local files; pitch preserved; keyboard shortcuts (editable keys/step sizes in options): `S` slow down, `D` speed up (default step 0.1x), `Z`/`X` jump ∓10 s, `R` reset to 1x, `G` jump to preferred speed (default start 1.8x), `V` toggle overlay. Default-disabled on: Google Search, Imgur, Microsoft Teams, Netflix. Google-hosted support limited to Google Drive, Docs, Meet. Overlay on players; FAQ notes speed settable in the player or with shortcuts; comparison to open-source Video Speed Controller (same default keys).
- **Related [C/S9]**: "Mute, speed up or skip YouTube ads" listed under Free; "Distraction-free video mode" (dims recommendations/comments, S1).
- **[U]**: implementation mechanism (injected script? content script setting `playbackRate`), ad-skip mechanism (skip button automation? `seek`?), whether pitch preservation uses `preservesPitch` default, shadow-DOM/site-specific integrations.

### F6. Live Translate (real-time AI voice dubbing)
- **User problem [C/S6]**: watching foreign-language educational video with only auto-translated captions.
- **Behaviour [C/S6]**: replaces the speaker's voice with a translated synthetic voice in the listener's language while the video plays; optional "Sync video" (on by default) holds the picture back a few seconds so picture matches the translated audio; turning it off restores the original voice immediately; runs on any browser video (YouTube, Udemy, Coursera, Bilibili, LinkedIn Learning, corporate portals); works alongside AI Notes (notes/screenshots continue while listening).
- **Output languages [C/S6, URL `https://hovernotes.io/live-video-translate`]**: 11 — English, Español, Português, Français, Deutsch, Русский, العربية, हिन्दी, 中文, 日本語, 한국어 ("Listen in 11 languages, from almost any source"). Note S8 says AI Notes supports 24 languages; Live Translate is 11.
- **Usage/limits [C/S6,S8,S9]**: Free = 10 minutes to try; paid plans/passes include 1 hour per month; credit packs for extra time starting at $9.99 (one-time, no subscription); included minutes used first.
- **UI [C/S6]**: open HoverNotes next to video → click the translate button in the editor toolbar → choose the language → press play; stop button to end.
- **[U]**: TTS/ASR vendors, latency, whether audio is swapped via WebAudio/MediaStream, whether captions are shown, how costs are metered.

### F7. Hovie (in-editor AI learning assistant)
- **User problem [C/S7]**: understanding notes/video after AI notes are written; asking questions about the current video without leaving the note.
- **Behaviour [C/S7]**: chat assistant inside the note editor; context = open note + video transcript with timestamps + page details + screenshots when relevant (can inspect screenshot images, attach/paste an image); can search the web and shows links used; replies in the asked language; one click appends answer to the end of the note (saves to vault); can save an answer as "learning material" in the HoverNotes account (edit, copy, export as Markdown); chats kept per note and resume; starter questions (e.g. "What is this video about?", "Explain what was said around 12:40 in simpler terms", "Summarize my notes so far in three bullets", "What have I missed that the video covered?"); can draft practice questions/study guides (no dedicated flashcards/quizzes/spaced repetition yet); explicitly does NOT see the rest of the vault or other notes (asks user to open/paste/attach).
- **Access/limits [C/S7,S9]**: included with paid plans, active trials, credit packs with time left, or active day/month/six-month/year passes; signup free credits do NOT include it; chats unlimited on paid plans with fair-use limit of 12 requests/minute.
- **UI [C/S7]**: round Hovie-face button lower-right of editor; `Ctrl+/` (Windows) / `Cmd+/` (mac) toggles; starter question chips.
- **[U]**: backend/model, web-search provider, per-request context size limits, storage of chat history (local vs. server), "learning material" data model.

### F8. Free web tools & landing-page demos
- **From [C/S1,S4,S5,S6,S14 footer/S9]**: 13 free browser tools on the site, including: video note taker (paste YouTube link or upload file); video to screenshots / YouTube to screenshots (clean frames, timestamped); video speed controls (paste link or upload file; example videos); live translate (paste YouTube link / video file); website to Markdown; video summarizer; YouTube to notes; platform-specific note-taker pages (Coursera, Udemy, LinkedIn Learning, Bilibili, Skool, Physics Wallah, Medical Lecture Notes, IT Certification, Google Drive, Zoom); AI Tutor / AI Notes Maker; PDF-to-Markdown; "Add any video to NotebookLM".
- **Behaviour [C/U]**: these are free tools on the site (some accept a YouTube URL or an uploaded local file). Whether processing is server-side, how files are handled, retention, and limits are not established by static copy → [U] (check `/privacy-policy` and each tool page).
- **Note**: home/pricing pages include "Private (local) videos support" and "Local video files play in browser and are never uploaded" (S3 FAQ, about the extension/local-file playback). For the web tools, uploads do reach the site → do not generalize the "never uploaded" claim to web tools without evidence.

### F9. Page UX / focus mode / platform coverage
- **Focus mode [C/S1]**: "distraction-free focus mode dims recommendations/comments" while in HoverNotes workspace.
- **Platform coverage [C/S1,S13]**: marketing names 23 platforms: YouTube, Udemy, Coursera, LinkedIn Learning, Bilibili, Skillshare, edX, Khan Academy, Vimeo, Pluralsight, MasterClass, TED Talks, Domestika, Nebula, Canvas LMS, Blackboard, Moodle, Panopto, Kaltura, D2L Brightspace, Google Classroom, Alison, Local Videos; also Skool, Physics Wallah, Google Drive, Zoom mentioned in footer/tool pages; generic claim: "works with any video that plays in your browser" (HTML5 player detection, "nothing to set up per site", S8). Usage stats (S11): 80% YouTube, then local files, Udemy, Bilibili, Physics Wallah, Coursera.
- **[U]**: how sites without standard HTML5 players / DRM (Netflix excluded from speed control defaults; protected Udemy) behave.

### F10. Account, plans and billing (observed via app routes in Phase 1 + public pricing)
- **Sign-in [Phase 1]**: `/sign-in` uses Google OAuth ("Sign in with Google to continue to hovernotes.io"); app on Vercel/Next.js (`(login)`/`(product)` groups).
- **Plans [C/S9,S8]**: Free Starter — unlimited manual notes/screenshots, PDF/Word export, 0.1x–16x controls, Focus mode, Obsidian vault, 20 min AI Notes, 10 min Live Translate. Unlimited Pro — unlimited AI Notes, AI screenshot picking, transcripts to vault, AI Notes in 24 languages, custom AI prompts, unlimited Hovie, 1 h/month Live Translate, priority email/Discord support, priority AI processing; US price $18/month or $120/year; local prices per country (e.g., India page shows ₹999/mo / ₹6,999/yr); passes (day, month, six-month, year) and credit packs mentioned (S7: Hovie eligibility; S6: translate packs from $9.99). Cancel anytime.
- **Team features [C/S8]**: none yet.
- **[U]**: account service API, subscription/payment provider, how minutes are metered/rounded, what "HoverNotes account" learning materials are stored in.

## 2. Cross-cutting observations
- **Local-first split [C/S8,S13]**: notes, screenshots, transcripts (when enabled) and timestamps live on disk; only AI features (AI Notes, Live Translate, Hovie) send content to HoverNotes' servers and service providers. Privacy policy/FAQ (S13/S8) state audio, screenshots and other content needed for AI features are sent over encrypted connections, stored, may be used to provide/improve the service and train models, not sold, deletable on request; "AI input retention" can be turned off in Settings → Privacy (S8).
- **No open source [C/S8]**: not open source; no local/self-hosted AI version (tested local running, too slow).
- **Usage data cited by HoverNotes itself [C/S11]**: 19,487 people created 75,188 notes between 2026-09-02 and 2026-12-01; 10,056 started AI Notes on 14,717 hours of video; 614,431 screenshots for 7,461 people; median AI Notes session ≤7 min, average 16 min; desktop-only (99.8%), Windows 87% / macOS 11%, Chrome 86% / Brave 10% / Edge 4%. Source: HoverNotes' own PostHog data (self-reported).
- **Store listing [C/S13]**: version 1.2.46, updated 2026-12-16, size 2.98 MiB, 54 languages (listing metadata; not the extension's UI languages), 4.7 rating / 112 ratings (review count from site copy).
