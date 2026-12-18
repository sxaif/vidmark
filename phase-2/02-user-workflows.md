# HoverNotes — Phase 2: User Workflows

Research date: 2026-12-17
Labels: **[C]** Confirmed from public HoverNotes pages (URLs in `01-feature-analysis.md`), **[I]** Inference, **[U]** Unknown.
These workflows are reconstructed from public tutorials/FAQ/pricing pages and the Chrome Web Store listing. They describe the expected product experience, not verified runtime behaviour.

## W1. First-run setup (install → connect folder → first note)
Source: S10 (tutorials/youtube), S11 (getting-started blog + usage stats), S8 (FAQ), S13 (listing).
1. Install the HoverNotes extension from the Chrome Web Store (Works on Chrome, Edge, Brave, Comet and other Chromium browsers; MV3). **[C]**
2. Open a video site (e.g., YouTube) and play any video. **[C]**
3. Hover over the video → a HoverNotes button appears → click it. **[C]**
4. A floating notepad/editor opens beside the video in the same tab (split view). **[C]**
5. Before the first note, HoverNotes asks where to save; the user clicks **Connect Vault** (or picks a folder) and chooses/creates a folder (recommended: a subfolder inside the Obsidian vault, e.g., `/HoverNotes`). **[C]**
6. Grant the browser's File System Access permission for that folder; the extension then reads/writes notes there. Subsequent sessions reconnect to the same folder automatically (S11: 10,252 of 18,391 people were auto-reconnected). **[C]**
7. The user can either type notes by hand or toggle **AI Notes** to have notes written while the video plays. **[C]**
Expected edge cases:
- Brave: File System Access API disabled by default → enable `brave://flags/#file-system-access-api`, relaunch. **[C]**
- Firefox/Safari: not supported (Firefox via `obsidian://` protocol is only an explored idea, no release date). **[C]**
- Permission revoked or folder moved/deleted → [U] (likely requires re-connecting; unverified).
- Browser profile/hardware change → re-connect expected per "auto-reconnect" claim; mechanism [U].

## W2. Take notes while watching (manual + AI)
Source: S10, S11, S13, S8.
1. Open the video with the HoverNotes editor beside it. **[C]**
2. Optionally start **AI Notes**: AI watches/listens and writes structured notes (headings, code blocks, key points) in real time; notes stream into the editor and remain editable while writing. **[C]**
3. User adds own notes in the Notion-like editor at any point. **[C]**
4. User can pause/focus; "Focus mode" dims recommendations/comments around the player. **[C]**
5. Everything is saved automatically as Markdown to the connected folder; notes are viewable/editable in Obsidian or any Markdown editor; "one-click open notes in Obsidian". **[C]**
6. For AI Notes the user picks the notes language (24 languages); video can be in another language. **[C]**
Unknowns: when/how AI-provider calls are chained; what happens if the folder permission is lost mid-session; conflict resolution with concurrent edits in Obsidian; how a partial AI note is handled if the user stops playback. **[U]**

## W3. Capture a screenshot and jump back
Source: S5, S8, S11, S13, S12.
1. Pause at the frame (recommended for sharpness), or click while paused. **[C/S12]**
2. Click the camera icon in the editor (or press `Ctrl+K`, macOS `Cmd+K`) → current video frame is captured, timestamped, saved to the vault's asset folder, embedded into the current note. **[C/S11]**
3. Player UI/timeline is not included in the capture. **[C/S5]**
4. Clicking the screenshot or its timestamp in the note seeks/jumps the video back to that moment. **[C]**
5. Optional: let the AI pick key screenshots automatically (paid feature) while AI Notes runs. **[C]**
6. Protected videos (e.g., some Udemy courses) may return black frames to frame-grab; HoverNotes falls back to capturing the browser tab, not guaranteed for every protected course. **[C]**
Unknowns: image file naming, timestamp format, which Markdown embed syntax is used, whether the image is stored per note folder or a shared asset folder, single-click vs. confirmation behaviour on protected sites. **[U]**

## W4. Review and reuse notes in Obsidian
Source: S3, S10, S8, S11.
1. Notes live in the chosen folder as `.md` files; screenshots are local images embedded in them. **[C]**
2. Open the vault in Obsidian: notes appear in graph view, backlinks, tags, search and plugins like other Markdown notes. **[C]**
3. Editing in Obsidian edits the same local file; edits can be re-opened in HoverNotes. **[C: "accessible in both Obsidian and HoverNotes"]**
4. Sharing: no team features; plain Markdown files can be shared via a shared folder, Git or wiki. Export as PDF/Word (Free) or Markdown. **[C/S8,S9,S11]**
Unknowns: whether HoverNotes re-reads external Obsidian edits live or on reopen; how internal Obsidian links resolve; whether frontmatter is written. **[U]**

## W5. Control playback speed and navigation
Source: S4 (video-controls page), S9, S1.
1. With the extension installed, play any browser video (or local file, or the site's demo). **[C]**
2. Default keys (customisable in options): `S` slower / `D` faster (default 0.1x steps), `Z`/`X` jump -10 s/+10 s, `R` reset to 1x, `G` go to preferred speed (default 1.8x), `V` toggle the overlay. **[C]**
3. Speed range 0.1x–16x; shown in an overlay; pitch is preserved. **[C]**
4. Controls are disabled by default on Google Search, Imgur, Microsoft Teams, Netflix; on Google properties only Drive, Docs and Meet are enabled. **[C]**
5. "Mute, speed up or skip YouTube ads" is a free feature per pricing page. **[C]**
Unknowns: how keys avoid conflicts with site shortcuts (inputs/editable fields), ad-skip behaviour, per-site block/allow storage, option UI details, exact overlay appearance. **[U]**

## W6. Live Translate a video
Source: S6, S8, S9.
1. Open the video (YouTube/Udemy/Coursera/Bilibili/any site) with HoverNotes beside it, or use the site's free Live Translate tool with a YouTube link/file. **[C]**
2. Click the translate button in the editor toolbar and pick the language you want to **hear** (11 languages). **[C]**
3. Press play: the speaker's voice is replaced by a translated synthetic voice; with **Sync video** on (default), the picture is held back a few seconds so the visuals line up with the translated voice. **[C]**
4. Video can keep playing while AI Notes writes notes and screenshots (run alongside). **[C]**
5. Stop → the original voice returns immediately. **[C]**
6. Usage: Free 10 minutes trial; paid plans/passes include 1 hour/month; extra minutes via one-time packs from $9.99; included minutes used first. **[C]**
Unknowns: latency, whether subtitles are available, voice selection/gender, handling of multiple speakers/music, audio routing method, what happens on DRM video. **[U]**

## W7. Ask Hovie about the current video/note
Source: S7, S9.
1. In the note editor on any video, click the round Hovie button (lower-right) or press `Ctrl+/` (`Cmd+/`). **[C]**
2. Type a question or choose a starter prompt (e.g., "What is this video about?", "Summarize my notes so far in three bullets", "What have I missed that the video covered?"). **[C]**
3. Hovie answers using the open note, the video transcript with timestamps, page details, and relevant screenshots; it can search the web and show its sources; it does not read the rest of the vault or other notes. **[C]**
4. The user can append an answer to the end of the note (saved to the vault), or save it as a "learning material" in the HoverNotes account (edit/copy/export as Markdown). **[C]**
5. Chat threads are kept per note and resume later; replies come in the language asked. **[C]**
6. Access: paid plans, trials, passes, or credit packs; unlimited chats with a 12-requests/minute fair-use limit. **[C]**
Unknowns: how the transcript is obtained (platform captions vs. own ASR) and when; whether chat history is stored server-side or locally; image-attachment handling; whether answers inserted into the note are marked/formatted in a special way. **[U]**

## W8. Use the free website tools (no extension required)
Source: S4, S5, S6, S1, S9, footer links.
- Pages offer "Paste a YouTube link or load a video file" demos (speed controls, screenshots, notes, live translate) and free tools (website-to-Markdown, PDF-to-Markdown, video summarizer, etc.). **[C]**
- Whether server processing happens, uploads retention, rate limits and quality caps for these web tools: **[U]**. Do not claim "never uploaded" for website tools (that claim is stated only for local files in the extension).
- Some tools load example videos ("Coding tutorial", "University lecture", "Conference talk"). **[C]**

## W9. Plans and upgrade flow
Source: S9, S8, S7, S6.
1. Start on Free Starter (sign in via Google to the app; `/sign-in` → `/home`, Phase 1). **[C]**
2. Trial AI features: 20 minutes AI Notes, 10 minutes Live Translate. **[C]**
3. Upgrade to Unlimited Pro ($18/month or $120/year US; local pricing elsewhere) or buy a pass/credit pack (day, month, six-month, year, translate packs). **[C]**
4. Cancel anytime; access passes/trials gate Hovie/Live Translate/AI minutes. **[C]**
Unknowns: what happens to AI-created notes/materials on downgrade (notes are local, so presumably kept), proration/refund policy, payment processor, credit accounting details. **[U]**
