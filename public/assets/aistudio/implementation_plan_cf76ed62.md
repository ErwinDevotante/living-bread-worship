# Living Bread Worship — v2.1.0 Workflow, Library, Global Tech Booth & Audio Setup Plan

Refines Sunday setlist naming, library-to-setlist synchronization, Tagalog/English worship themes with composite setlist artwork, global Tech Booth access and operator tools, streamlined setlist layout, seamless same-account live takeover across devices, optional voice memos, and a simplified setup path for YouTube M4A capture and stem splitting.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **Two Setup Questions Answered & Choices for Your Approval:**
> 1. **YouTube M4A Capture (`Desktop Server` message)**:
>    - **What it means**: Browser tabs and Cloudflare's edge server cannot run `yt-dlp` and `ffmpeg` to extract audio directly from YouTube. That extraction needs a local desktop helper running alongside the browser.
>    - **Proposed Solution**: Add automatic local **Church Laptop Companion** detection (supporting CORS between the live web app and `localhost` or a church laptop on LAN) plus **1-click downloadable launcher scripts** (`.command` for Mac, `.bat` for Windows) inside the Track modal and Tech Booth. Once `yt-dlp` + `ffmpeg` are installed once on the church laptop, any browser tab on that laptop (or on the church Wi-Fi) captures 128 kbps M4A directly. *Decision needed*: Confirm you want the downloadable Mac/Windows companion launcher and LAN discovery included (otherwise you can simply drop local MP3/M4A files while still using YouTube search to find songs).
> 2. **Cloud GPU (`GPU_SPLITTER_URL` Server Setup message)**:
>    - **What it means**: The app already runs **Faster Browser AI** (`uvr2` / `uvr_lite` / `Phone Lite`) completely free on your laptop or phone with zero setup. **Cloud GPU** is strictly an *optional* external turbo server if you ever connect a free GPU notebook (like Google Colab / Lightning AI / RunPod) running a Demucs/UVR endpoint.
>    - **Proposed Solution**: Replace the technical hint with a plain-English explanation, a **1-click "Use Faster Browser AI now"** button, and an optional custom Cloud GPU URL input saved per browser so you never need to touch environment variables unless you actually run an external GPU server.
> 3. **Sunday Setlist Auto-Rename Rule**:
>    - Automatically normalizes generic Sunday / date lineups (e.g., `November 29 - Line up`, `December 27, 2026 - Lineup`, `Sunday Worship Service`) to **`Worship Service Lineup`** while **preserving** special event titles (`Astound CCCI`, `Astound 2026 - Line up`, `Youth Fellowship`, `JLBC Family Camp`, `Anniversary - Response`) and allowing manual inline renaming per setlist anytime.

---

## 1. Overview & Core Concept

- **What It Delivers**:
  1. **Clean Sunday Lineup Naming & Custom Overrides**: Sunday services default to `Worship Service Lineup`, generic past/upcoming Sunday titles standardize automatically, special events remain untouched, and every setlist gains an inline manual name editor right beside its title.
  2. **Library → Setlist Sync**: Updating titles with **Fix CAPS**, editing a song in the library, or merging duplicates propagates clean titles, artists, topics, and kept song IDs into existing setlist snapshots (including matching already-deleted duplicate IDs by normalized title).
  3. **20 Worship Themes & Composite Setlist Thumbnails**: Expands Tagalog & English theme recognition across your real worship repertoire (adding *Christmas & Advent*, *Thanksgiving & Gratitude*, *Altar & Surrender*, *Proclamation & Mission* plus richer Tagalog praise/revival vocabulary) and paints blended pastel SVG artwork for every setlist card.
  4. **Global Tech Booth Entry & Expanded Console Tools**: Places a **Tech Booth** shortcut directly in the main top bar next to **Find**, lets operators open Tech Booth directly without selecting a setlist first, and adds practical live-service controls inside the console.
  5. **Cleaner Setlist Page & Multi-Device Live Takeover**: Removes *Who's playing* clutter, collapses *How it flows* into a compact summary strip with full transition details on expand, moves *Add songs* / *New song* right above the song list, makes *Voice Memo* optional (off by default), and enables 1-tap live leadership transfer when switching between your phone and laptop.

---

## 2. User Experience & Visual Design

- **Top Navigation Bar & Global Tech Booth (`/booth`)**:
  - **Header Placement**: Adds a compact **Tech Booth** monitor icon button right beside the **Find** search button in the top utility group so operators can jump straight to `/booth` from any page without crowding mobile tabs.
  - **Global Blank-Slate Mode**: Opening Tech Booth without a setlist displays a clean **Service Launch Home** featuring a quick **Setlist Switcher** dropdown, one-click upcoming/recent setlists, and direct blank-slate launch tiles (Countdown Timer, XML Bible Reader, Announcements, PDF Slide Deck).
  - **Live Sanctuary Controls**: Adds a live tabular-numeral **Sanctuary Clock & Active Timer**, quick countdown presets (`1m`, `5m`, `10m`, `15m`), one-click **Ministry Quick Overlays** (`Welcome`, `Tithes & Offering`, `Communion`, `Nursery / Parent Alert`), **Auto-Advance Announcement Loop** (`Off / 6s / 10s / 15s`), and a **Companion Server** status indicator.

- **Setlists Workspace & Typography Polish**:
  - **Composite Setlist Art**: Pairs the year-stamped date badge beside a subtle blended SVG theme emblem summarizing the setlist's mood (e.g., *Christmas & Advent* for December, *Fire & Revival* for Youth/Camp, *Gratitude* for Thanksgiving).
  - **Inline Setlist Title Editing**: Tapping the edit button next to any setlist heading lets you lock in a custom event name (`customTitle: true`) so auto-naming never overrides intentional special titles.
  - **Collapsed Flow Summary**: Shows a single tidy row (`Key progression · Key changes · Avg BPM`) that expands smoothly to display transition intervals, pivot/lead-in chord hints, BPM deltas, and the visual tempo curve.
  - **Songs Header Bar**: Moves **Add songs** and **New song** directly above item #1 inside the Songs section header while eliminating *Who's playing / Choose who's playing* from Home and Setlist views.

- **Seamless Same-Account Live Handover & Optional Audio Memo**:
  - **Multi-Device Live Takeover**: When your own account is live on another device, Setlists and Perform replace `"Join [Your Name], live now"` with **`Live on your other device`** plus a primary **`Resume leading here`** / **`Take lead here`** action and optional **Follow**.
  - **Optional Voice Memo**: Hides the Voice Memo recorder bar by default on song charts for a quieter stage layout; toggle it back on anytime via **Preferences → Playing**, **Display & Stage View**, or the song **`...`** menu.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Preserve Special Event Names During Sunday Normalization**
  - *Chosen Approach*: Rename only generic date/Sunday/Untitled setlist names while protecting event keywords (`Youth`, `Camp`, `Astound`, `Anniversary`, `Day 1/2/3`) and flagging user-edited titles as custom.
  - *Why*: Standardizes routine weekly lineups into `Worship Service Lineup` without accidentally erasing special fellowship or anniversary names.

- **Decision 2: Match Both Song ID and Normalized Title When Syncing Setlists**
  - *Chosen Approach*: Update embedded setlist items by matching active `songId` first and falling back to normalized title lookup against the live library (remapping orphaned IDs and cleaning remaining ALL-CAPS snapshots).
  - *Why*: Setlists embed snapshot titles so offline mode works reliably, which meant prior duplicate deletions or capitalization fixes left older setlists stale.

- **Decision 3: Cross-Origin Local Companion Discovery vs. Cloud Proxies**
  - *Chosen Approach*: Enable CORS on the companion endpoints and probe `localhost` / saved LAN endpoints from the browser, backed by downloadable `.command` / `.bat` startup scripts.
  - *Why*: Keeps M4A YouTube capture 100% free and fast on a church laptop even when musicians open the hosted web app over HTTPS, with zero third-party hosting costs.

- **Decision 4: Keep Browser AI Primary, Cloud GPU Optional**
  - *Chosen Approach*: Keep Faster Browser AI active as the zero-config default, add a direct fallback switch inside the Cloud GPU prompt, and allow optional user-supplied GPU endpoints.
  - *Why*: Avoids blocking worship teams behind server variables while keeping Cloud GPU available for power users.

---

## 4. Technical Architecture & Data Strategy

### System Architecture & Flow

```
┌────────────────────────────────────────────────────────────────────────────┐
│                        Living Bread Worship (v2.1.0)                       │
│  Top Bar: [Logo] [Nav] [Find] [Tech Booth] [Tools] [Settings]              │
│  ├─ /booth (Global Launch Home · Setlist Switcher · Loop · Overlays · Clock│
│  ├─ Setlists (Thumbnails · Inline Rename · Top Add/New · Compact Flow)     │
│  ├─ Perform / SongView (Same-User Takeover · Optional Voice Memo Toggle)   │
│  └─ Track & Split (Browser AI Default · Custom GPU URL · M4A Companion)    │
└───────────────┬──────────────────────┬─────────────────────┬───────────────┘
                │                      │                     │
  (Sync Engine) ▼       (Pure Utils)   ▼      (Companion)    ▼
┌───────────────────────┐  ┌──────────────────────┐  ┌───────────────────────┐
│ Library Reconciler    │  │ Theme & Title Rules  │  │ Local / LAN Bridge    │
│ • Fix CAPS → Setlists │  │ • 20 EN/TL Themes    │  │ • Auto-probe localhost│
│ • Orphan ID Remap     │  │ • Composite Set SVG  │  │   & saved church IP   │
│ • Sunday Auto-Namer   │  │ • Smart Event Guard  │  │ • Mac .command & Win  │
│ • Same-UID Takeover   │  │ • Prefs ShowMemo     │  │   .bat Downloaders    │
└───────────────────────┘  └──────────────────────┘  └───────────────────────┘
```

### Data Model & Interactive State Mapping

- **Setlist & Song Normalization State**:
  - `setlist.customTitle` (`boolean`): Protects user-customized setlist titles from Sunday auto-normalization; toggled `false` when resetting to `Worship Service Lineup` and `true` on manual rename.
  - **Library Reconciliation Pass**: When library songs and setlists load or after **Fix CAPS**, single-song **Save**, or **Duplicate Merge**, editable setlist items reconcile against `songById` and `songByNorm(title)` to sync capitalization, artist names, topic emblems, and kept IDs.
- **Global Tech Booth State**:
  - Supports blank-slate room state (`global`) alongside any selected `setlistId`, persisting per-room Run of Show queues, countdown presets, and auto-advance interval (`0 | 6 | 10 | 15` seconds) without touching Projector/OBS whisper isolation.
- **Preferences & Live Takeover**:
  - `prefs.showVoiceMemo` (`boolean`, default `false`): Controls visibility of the on-device Voice Memo recorder across `SongView`, `Settings → Playing`, `Display & Stage View`, and song menu.
  - **Same-UID Live Session Check**: Compares `live.uid === currentUser.uid` when `live.session !== currentTabSession` to render `"Resume leading here"` / `"Take lead here"` (`?lead=1` triggers instant ownership claim on mount).
- **Local Companion & Cloud GPU Discovery**:
  - Browser probes configured companion origin and standard localhost ports (`3000`, `3845`) with CORS enabled, falling back cleanly to file upload or browser-side AI splitting whenever offline or running static hosting.
