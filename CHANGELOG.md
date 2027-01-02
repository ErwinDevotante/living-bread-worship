# Changelog — Living Bread Worship

Versioning follows clean sequential SemVer with no jumps:
- Major (`X.0.0`): breaking architecture changes
- Minor (`1.X.0`): major feature releases
- Patch (`1.X.Y`): fixes, renames, audits, and small polish

## [2.2.0] - 2027-01-02
### Added & Fixed
- **Offline Banner Fix & Sync Indicator**: Debounced empty cached snapshot offline checks in `store-firebase.js` so route transitions never flash `"You're offline"`, and added a subtle Home `"Last synced"` indicator with tap/pull-to-refresh.
- **Team Hub Rename, Cleanup & Preferences**: Renamed team hub to **JLBC Worship Team**, removed Invite from `/team` header, removed availability/away dates across the app, merged church role selectors into the Name form in Preferences, and organized action buttons into clean 2-column grids.
- **Team Chat Overhaul & Pinned Sunday Notes**: Added a **This Sunday** pinned notes card (`rehearsalTime`, `dressCode`, `keyNotes`, editable by Leaders & Super Admins), enforced a **15-minute edit window** in both UI and `firestore.rules`, and improved right/left bubble alignment and safe-area mobile composer padding.
- **Notifications, Shell & Mobile Header**: Added opt-in in-app/Web Notifications for new setlists, team messages, and `@mentions` with `notificationclick` routing in `sw.js`; fixed the phone top-right header gap via `.top-acts`; tightened footer spacing above `"Made by Tulpho🤖"`; and turned the bottom-middle `+` button into a **Song / Setlist** chooser.
- **Stage View, Songs & Setlists QoL**: Added duration-calibrated auto-scroll with `– / +` speed buttons and pause-on-touch, seamless medley links with pivot chord banner, quick `Lyrics / Chords / 1–4–5` view presets, Bluetooth foot-pedal keys (`PageUp/PageDown/ArrowLeft/ArrowRight/Enter`), `Team: X (Orig: Y)` key badge, phone Stage Mode lock, `Tagalog/English/Taglish` + missing-chart quick filters, Bulk Edit mode, Split Medley linker (credited in `sung` & `RestedReport`), `Rested` tab in `PickSongs`, and drag-to-reorder Undo toast.
- **Changelog Sync**: Restored the missing `v2.0.0` entry in the in-app Changelog (`src/app/qol-utils.js`) so versions run sequentially (`2.2.0`, `2.1.0`, `2.0.0`, `1.9.0`...).

## [2.1.0] - 2027-01-02
### Added & Fixed
- **Global Tech Booth Homepage & Sync**: Added global Tech Booth homepage (`/booth`) with route modes (`global-free`, `countdown-default`, `bible-default`, `announce-default`, `pdf-default`), updated Firestore `live/{id}` rules, fixed missing icons/CSS classes, and gated local SSE relay requests behind active companion discovery.
- **Sunday Auto-Naming & Library Sync**: Wired `shouldRenameSundaySetlist()` (parsing title dates + preserving special events and `customTitle: true`) and diff-gated `syncAllSetlistsWithLibrary()` / `propagateSongToSetlists()` across song edits, Fix CAPS, and duplicate merges.
- **Setlists, Live Takeover & QoL**: Added `<SetCover>` thumbnails, moved `Add songs` / `New song` to the sidebar action bar, removed `Who's playing`, added same-user multi-device Live takeover, added Voice Memo visibility toggle in Preferences, and added Mac/Windows Church Companion launchers + Cloud GPU URL setting.
- **Backend Roles, Safety & Hygiene**: Enabled `super_admin` and `leader` role-based track uploads via Firestore REST API, cached KV storage usage totals in memory, surfaced Firestore errors instead of returning `[]`, prevented `404` PIN bypass in `sendRemoteCmd`, renamed Worker to `lbw`, synced version `2.1.0`, and cleaned stray assets.

## [2.0.0] - 2027-01-02
### Added & Overhauled
- **UVR-Speed Stem Splitter**: Added fast 2-stem MDX-Net AI (`uvr2`), mobile-safe quantized 2-stem AI (`uvr_lite`) with automatic Phone Lite fallback, Speed vs Quality chunk overlap selector, optional/deferred AI lyric sync, and optional Cloud GPU proxy (`/api/split-cloud`).
- **Organic Sanctuary Drone Pads & Live Song View**: Upgraded pad synthesis with multi-LFO drift, stereo chorus, and smooth S-curve crossfades/swells; restricted Pads & Mixer controls to Leaders & Super Admins; unified toggleable Stage + Team Cues; and added bidirectional Stage ↔ Tech Booth silent whispers.
- **Tech Booth & Projector Overhaul**: Unified `/booth` and `/remote` under the church color theme; rebuilt Tech Booth into a 100dvh 3-column workspace; fixed `.lbw-slide-card` overlap bug; added dynamic `--fit-px` projector text sizing; improved chord/cue stripping; and strictly isolated whispers away from `/show` and `/obs` for HDMI splitter safety.
- **Team, Setlists & Smart Titles**: Fixed Firestore `teams/main` self-enrollment for all registered members; removed Get started onboarding clutter; reordered primary Setlist shortcuts; removed `Show projector screen`, `Make a copy`, and triple-dot duplicates; fixed chart booklet & chat exports; and applied Smart Title Case to artists too.
- **Chord Scraper, YouTube Audio Capture & Detailed Duplicates**: Replaced music platform search with live **Chord Directories** auto-search + 1-click chart auto-fill (editable in Preferences); added YouTube search + **128 kbps M4A** (`audio/mp4`) track capture; and added detailed completeness scoring + **Recommended to keep** on duplicate songs and setlists.

## [1.9.0] - 2027-01-01
### Added & Fixed
- Added dedicated **Tech Booth** console (`/booth`), zero-UI fullscreen **Projector** (`/show`), transparent **OBS lower-third** overlay (`/obs`), and PIN-protected **Phone QR remote** (`/remote`) with offline-first local sync and SSE/Firestore live cues.
- Added desktop multi-screen detection, PDF slide playback, countdown timers, announcements, and PowerPoint handoff cues.
- Added quick-type Bible bar (`Juan 3:16` + Enter), auto-split long verses for OBS lower-thirds, bilingual Tagalog/English stacked lyrics, and **XML-only** Bible importer.
- Added **silent booth-to-stage whisper** banners across `/perform` and `/booth`.
- Finished global church library sync cleanup for backing tracks and added the current version badge beside **Changelog** in the `made by Tulpho🤖` footer.

## [1.8.0] - 2027-01-01
### Added & Fixed
- Unified Songs and Setlists into one shared church library with 16 topic-matched SVG song thumbnails, Smart Title Case, and **Team** hub (`/team`) with rich chat, reactions, polls, and mentions.

## [1.7.5] - 2027-01-02
### Added & Fixed
- Marks browser tabs inactive on `pagehide` / `beforeunload` so closed desktop sessions clear immediately instead of lingering for 10 minutes.
- Suppresses the multi-device sign-out prompt while on stage in `/perform` and `/show`.
- Persists **Keep both signed in** across page reloads (`localStorage`), while still prompting for new sessions/devices.
- Upgraded **Add from a backup (.json)** in Preferences to import both `songs` and `setlists` (reusing matching songs by title and preserving setlist-specific transposed keys/charts).
- Fixed a `payloadThumb` reference error when launching chord search in **Add a song**, and wired auto-generated minimalist thumbnails on save.

## [1.7.4] - 2027-01-01
### Fixed
- Fixed `db.set()` in `src/app/store.js` and `src/app/store-firebase.js` dropping the `{ merge: true }` option, which caused partial updates (like changing the Admin PIN or saving availability/session revoke) to wipe `superAdminUid` and other fields.
- Preserved `superAdminUid` on PIN change and updated `firestore.rules` to recover if an `app/admin` doc is missing `superAdminUid`.

## [1.7.3] - 2027-01-01
### Added & Updated
- Added multi-device session detection (`users/{uid}/sessions/{deviceId}`) with a prompt to **Sign out other devices** or **Keep both signed in**, plus an **Active devices** list in **Preferences → You**.
- Converted `favicon.png`, `icon-192.png`, `icon-512.png`, `logo-small.webp`, and `logo.webp` to transparent circular RGBA emblems.

## [1.7.2] - 2027-01-01
### Fixed & Improved
- Compacted desktop and phone typography, header height, bottom navigation bar, search boxes, and cards for easier mobile navigation.
- Fixed **Edit my role & profile** button to open the profile editor directly without reloading and preserve existing app roles.
- Added **PIN protection** (SHA-256 hash verification with 5-attempt cooldown) and **Change Admin PIN** to **Super Admin controls**.
- Moved app-wide role assignments to `/roles/{uid}` and `/app/admin` with updated `firestore.rules` so Super Admin role changes and Leader live-sync save cleanly without permission errors.

## v1.7.1 — New App Icon & Logo Set
- Replaced `favicon.png` (64×64), `icon-192.png`, `icon-512.png`, `logo-small.webp` (128×128), and `logo.webp` (512×512) with the new deep ocean-blue, golden ring, white cross, and worship instrument vector icon
- Updated `public/manifest.webmanifest` `background_color` and `theme_color` to `#14384c`

## v1.7.0 — UI Polish, Changelog Modal, Custom Chord Sites, Super Admin & Thumbnails
- Fixed duplicate offline banners by keeping only the single `<Status />` banner
- Fixed active mood filter chip (`All`) invisible text by switching from undefined `var(--bg)` to the app's real `--main`/`--on-main` and `--butter` variables
- Cleaned up Songs page toolbar button wrapping on phones into a compact single-row horizontal strip
- Added in-app **Changelog** modal linked beside `made by Tulpho🤖`
- Made **Setlist Templates** (`showTemplates`) and **Mood Tags** (`showMoodTags`) toggleable in Preferences (both off by default for a cleaner mobile UX)
- Added **Extra chord search websites** field in Preferences (automatically added to Add a Song search chips)
- Added **Super Admin** & **Leader** app roles with member role management modal (`AdminPanel`) and ability for Leaders to lead sets
- Auto-generates minimalist pastel SVG thumbnails for every new song matching the built-in artwork style

## v1.6.2 — Hotfix: Home Screen Crash (`tplOpen`)
- Fixed `Can't find variable: tplOpen` crash on Home by moving `<TemplatePicker />` from `Home` into `Setlists` where `tplOpen` state is declared
- Also fixed missing `avail`, `fb`, and `prefPick` declarations inside `Settings` (Preferences modal) discovered during follow-up scope audit

## v1.6.1 — Credit Banner & Full Audit
- Added subtle bottom footer banner `made by Tulpho🤖` in `src/app/main.jsx` and `src/app/style.css` (hidden on distraction-free `perform`, `show`, and `split` views, padded above the iPhone bottom nav bar)
- Completed full unit test (34/34), JS syntax (31/31), security, and crash-safety audit (0 issues)
- Normalized `package.json` version to `1.6.1` and added `CHANGELOG.md`

## v1.6.0 — Wooden Hill Cross Fix & 44 QoL Upgrades
- Replaced the plain white cross on the Home hero hill directly inside `<Sky />` with the wooden pallet slat cross and removed the duplicate `.hero-cross` overlay overlapping the moon/sun
- Added Rain / Air ambient noise layer and smooth `glideTo(root, sec)` crossfade key transitions to the Drone Pad
- Added Fade out ("Stop with tail") to the audio engine, Click style picker (`Sine`, `Woodblock`, `Rimshot`, `Shaker`), Click latency nudge (`-100 ms` to `+100 ms`), Test L / Test R stereo channel tester, live Tap BPM, and Vox (Karaoke) mute toggle on the mini-player
- Added Copy for chat (WhatsApp/Messenger/Viber summary), Guest handout QR modal, Jump to Live Setlist banner, Offline banner, Quick Mood filter chips, Duplicate songs finder, 90-day Rested songs report, Setlist templates, Key-change warnings, and Pivot chord hints
- Added Song notes / team cues, Device voice memos, Personal capo memory, Vocal comfort badge, optional Color-coded chord functions (`I, IV, V, vi`), Two-finger pinch-to-zoom, Lock screen touches, always-on Wake Lock, and Loop A–B markers
- Added Can't serve dates availability editor, Feedback / bug report modal, Export/Import prefs JSON backup, and Auto-cleanup old offline copies setting in Saved tracks
- Upgraded `/show` projection with Stage Monitor mode (`M`), Clear text (`C`), Black screen (`B`), fade transitions, and Scripture slide quick-insert (`Verse`)
- Upgraded `Ctrl/Cmd+K` Finder command palette with quick actions (`Toggle drone pad`, `Saved tracks & storage`, `Add a new song`)
- Added `test/qol.test.js` (8 new tests) bringing unit coverage to 34/34 passing

## v1.5.1 — Living Bread Worship Rename & Build Fixes
- Renamed all user-facing branding from *Living Bread Music* to **Living Bread Worship** (including `.ics` `PRODID`/`UID`)
- Fixed Cloudflare build JSX syntax error in `src/app/pages.jsx:176`
- Fixed Firestore profile path to even 4 segments (`users/{uid}/profile/main`)

## v1.5.0 — iPhone 14 Stability, Pad Overhaul, Storage & Church Art
- Built **Phone Lite** (`src/app/split/lite.js`): 0 MB download, pure streaming STFT/HPSS + mid/side 4-stem separator (~30 MB RAM) to fix iPhone 14 Safari tab crashes
- Locked heavy ONNX models (`best`, `six`, `four`) as Computer only on iOS with automatic fallback to Phone Lite and iOS worker safeguards (`numThreads = 1`, `proxy = false`, disabled memory pattern/arena, skip warmup)
- Upgraded Drone Pad with Warm, Cathedral, Deep, and Bright presets, Open 5th / Major / Minor voicings, sub-weight foundation, tape saturation, 6.5 s cathedral convolution reverb, glue compressor, HPF low-cut, and I / IV / V / vi chord swells
- Created dedicated Saved tracks (`/storage`) page grouping device-only vs. offline shared tracks with exact MB usage, individual delete, bulk clears, and band storage quota
- Added custom church wooden slat cross and 5-piece worship team silhouette artwork (`SlatCross`, `StageBand`, `BandStrip`) themed for Light, Dark, and OLED
- Added OLED pure-black theme (`#000000`), global App text size scaling slider (`85%`–`130%`), and smaller default mobile UI sizing
- Added Toggle practice tools preference (off by default), post-sign-in Profile & role onboarding modal, Undo/Redo history + direct chord website search chips, MediaSession API lock-screen controls, on-screen stage cue flash buttons, Mono check, and Safety limiter

## v1.4.0 — Account Fixes, Offline Mode & Full Visual Audit
- Verified email sign-up, sign-in, password reset, and sign-out against Firebase Auth emulator; added plain-English error messages and confirmation email resend
- Added Save offline on setlists (words/chords only or with backing tracks) with automatic background updates when back online
- Fixed weak Wi-Fi save hangs, iPhone silent-switch audio muting, long-song memory usage, menu clipping, small-phone squashing, and landscape player overlap
- Added Words on a screen (`/show`) projector view following Live Mode, initial Drone Pad in song key, Arrange the parts per service, How it flows tempo/key graph, Build up speed practice ramp, My practice checklist, global Find search (including lyric lines), What we sing stats, easier capo suggestions, `.ics` calendar export, print-all-charts packet, QR invites, daily Bible verse, and time-of-day Home sky artwork

## v1.3.0 — Modern Pastel Mobile UX & Smart Song Import
- Shifted to a modern rounded pastel version of the church's blue/gold/brown palette
- Added smart Paste from website chart cleaner (strips menus/ads/tabs, aligns chords, extracts title/artist/key/capo/tempo, supports Filipino headings like *Koro* and *Berso*)
- Added Google search integration to find charts in a new tab and paste back with session state preserved
- Added New song creation directly inside a setlist plus bulk paste-a-list import
- Added center Add button on mobile bottom nav, collapsible mini-player bar, swipe-down bottom sheets, swipe between songs, drag-to-reorder setlists, and pinch-to-resize words
- Added built-in Tuner & Metronome, service Who's playing roster, Who leads per song, private song notes, words-only singer view, last-sung tracking with "Not sung lately" sort, in-setlist chart editing, duplicate warning, unread message dot, and Home Screen install prompt

## v1.2.0 — Church Theme, BS-RoFormer & Stability Overhaul
- Fixed "Failed to fetch" on 6-part splits by serving the model directly from the Cloudflare Worker
- Added free BS-RoFormer ("Best sound, six parts") model option for Chrome/Edge desktops with a GPU
- Overhauled colors around the church logo & stage photo (blue/gold/brown light mode, black/wood dark mode) with traditional Vollkorn serif typography
- Moved add, edit, settings, and sign-in flows into modal dialogs with background scroll locking
- Fixed split-completion auto-redirect back to the song and fixed Detect Key modal reopening after pressing X
- Improved beat/click drift tracking to follow drums and matched vocals to chart lyrics for auto-scrolling; added Timing editor to re-detect or tap tempo
- Upgraded mixer with upright faders, live level meters, and dedicated click volume slider
- Added setlist remove undo, copy/print/Messenger export, unsaved edit drafts, song backups, two-column charts, fullscreen stage mode, auto-next song, and chunked memory-safe splitting with an Error Guard boundary

## v1.1.0 — Living Bread Music (Permanently Free Overhaul)
- Renamed from *Foldback* to **Living Bread Music** for Jesus the Living Bread Church with custom loaf logo and barley-and-grass palette
- Removed all paid APIs and payment-card requirements: switched stem splitting to on-device Meta Demucs in the browser
- Switched shared backing track storage to Cloudflare's free 1 GB allowance with a hard cap before full, and Firebase Spark free plan for auth/data
- Simplified UX: Home opens directly to the next service with one Start button, 4-item bottom mobile navigation bar, side-by-side chart & player, "Practice without" quick mute, and full-screen Stage view with Next song & Lead the band

## v1.0.0 — Foldback (Initial Recreation)
- Built original Cloudflare Workers + Firebase web app recreating core worship setlist & chord chart workflows
- Added community song library, search (songs, artists, users, setlists), ratings, tags, genres, and English/Tagalog filters
- Added Song page: chords above lyrics, Letter & Nashville notation, key/capo/font controls, instrument views (`All`, `Guitar`, `Piano`, `Bass`, `Drums`, `Others`), Play Chords, Detect Key (microphone), auto-scroll, section looping, YouTube embed, and PDF chart import
- Added Track player with stem mixer (mute/solo/pan), speed & key shifting, editable sections, Camera recording tab, and built-in metronome/click/count-in
- Added Setlists (public/private, sort, duration, search, members, settings, edit logs), Live Mode (leader/follower sync), Teams, Messages, Timeline, MIDI controller support, and light/dark appearance
- Configured swappable paid stem-splitting API adapter (MVSEP BS-RoFormer SW default) and Cloudflare R2 storage
