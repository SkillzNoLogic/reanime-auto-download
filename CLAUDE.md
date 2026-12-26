# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Chrome Manifest V3 extension in plain JavaScript that adds a **Download Series** button to `reanime.cz/anime/<slug>` pages and takes each episode through FlixCloud into Chrome's built-in downloader. There is no build step, package manager, dependency, linter, or test suite.

## Commands

- **Run:** `chrome://extensions` → Developer mode → **Load unpacked** → select the repo root. After an edit, reload the extension there *and* reload the Re:ANIME tab.
- **Syntax check:** `node --check background.js` (one file at a time)
- **Regenerate icons:** `python3 tools/make-icons.py` (standard library only; don't hand-edit `icons/*.png`)
- **Debug:** background logs are under the extension's **service worker** link at `chrome://extensions`; content script logs are in each page's own DevTools console.

Verifying a behaviour change means running a real job against the live sites.

- **Package all browsers:** `CRX_KEY=/path/to/key.pem tools/package.sh` writes Chrome, Opera and shared `firefox+zen` files to `dist/`. Without `CRX_KEY` it skips the `.crx` files.
- **Lint the Firefox port:** `npx web-ext lint -s mozilla`

## Browser builds

The repo root is the Chrome source. `mozilla/` is a self-contained Firefox port: same scripts, with neutral "browser" wording in user-visible text (one build serves both Firefox and Zen) and its own manifest (`background.scripts` event page, `browser_specific_settings`). **Shared changes must be made in both places.** Opera has no source of its own; `package.sh` derives it from the root by replacing the browser name.

## Architecture

Three isolated contexts cooperate:

- `background.js` (service worker) owns the job: a worker pool of up to `job.concurrency` episodes (1/6/12/24), direct FlixCloud source lookup, tab lifecycle, timeouts, and the `chrome.downloads.download()` call.
- `content-anime.js` mounts the button, scrapes the episode list from the HTML of `/watch/<slug>`, shows the episode picker modal (all episodes checked by default), and sends `start-job` / `stop-job`.
- `content-flix.js` handles two FlixCloud pages: `/e/` (player embed, in an iframe of the watch tab) and `/d/` (download page, top frame only).
- `content-flix-main.js` runs in the MAIN world at `document_start` on `/d/*` only: it forces `document.hidden`/`visibilityState` to visible, drops `visibilitychange` listeners, uses timer-backed `requestAnimationFrame`, and — while `content-flix.js` has `data-rn-skip-timers` on `<html>` — drains qualifying `setInterval` calls (500–5000ms) via microtasks with a fake clearInterval-able id so FlixCloud's 12×1s countdown finishes instantly (0s) while verification runs in parallel. The content script sets that attribute only around the synchronous click that creates the countdown and removes it in `finally`, so Turnstile's own timers are never accelerated. The same shim is also injected into the `https://challenges.cloudflare.com/*` iframe (`all_frames`, MAIN world) so Turnstile sees a visible/focused document and timer-backed rAF even when the download tab is in the background. The manifest can only match that frame on every site, so `onFlixCloud()` at the top of the shim exits unless `flixcloud.cc` embeds it; keep that guard.

`popup.js` only renders state, sets the language and episodes-at-once preferences, and sends `stop-job`. `content-anime.js` owns the episode-selection modal (`#rn-dl-picker`): **Download Series** loads the episode list and opens a checkbox grid with all episodes selected; only the checked subset is sent to `start-job`.

### State

`chrome.storage.local` holds `job` and `pref` (`{ lang: 'sub' | 'dub', concurrency: 1 | 6 | 12 | 24 }`). The popup and anime page never receive progress messages; they re-render from `chrome.storage.onChanged`. Only the background writes `job`. Its statuses are `running`, `stopping`, `done`, `cancelled`, and `error`; per-episode outcomes go in `job.results[episode]` as `done` or `failed`, and a failed episode does not stop the job. Live per-episode state is `job.progress[episode]` (`{ episode, stage, text, tabIds }`); `job.current` is kept null. Background writes are serialized through `saveJob`; rapid progress updates use the coalesced `scheduleProgressSave` (250 ms).

In-memory state (`run`, plus a per-episode runtime `rt` indexed by watch tab and download tab) does not survive a service worker restart. `run.runtimes` holds every active episode runtime, so `stopJob`, the loop teardown, and tab/URL message handlers all operate on the whole pool. `recover()` therefore marks any live-looking job as cancelled on startup instead of resuming it, closing every tab id found in `job.progress` and `job.current`, and `handleMessage` awaits it first. Keepalive pings from the background and each `/d/` page keep the worker up during a job. Background download tabs stay inactive; the MAIN-world shim handles hidden-tab timer/visibility throttling so the countdown runs in the background without cycling active tabs.

### Episode flow

1. `runJobLoop` starts `job.concurrency` workers pulling episodes from the list. Each `runEpisode` first calls `flixFromApi` (`/api/flix/<anilistId>/<episode>?mal=<malId>`) and, when it returns a source, opens `/d/<aid>?v=<v>` directly via `openDownloadTab` — no watch tab or player click is involved. Only if the direct lookup fails does it fall back to opening `/watch/<slug>?ep=N&lang=<sub|dub>` and waiting on the embed / `EMBED_FALLBACK_MS` retry. Anything that ends an episode must go through `rt.resolve` (or `failRuntime`), which is idempotent; `cleanupRuntime` then clears timers and closes that episode's tabs.
2. On fallback, the embed sends `embed-ready`. When running one episode at a time (`concurrency === 1`) and the player has a download control, the background replies `click: true` and `tabs.onCreated` claims the resulting popup tab (matching opener tab id or `/d/<aid>`); if no tab appears within `POPUP_GRACE_MS`, or there is no control, the background opens `/d/<aid>?v=<v>` itself. With `concurrency > 1`, the background always opens `/d/<aid>?v=<v>` directly (`click: false`) to avoid ambiguous popup-tab ownership across parallel watch tabs.
3. If no embed reports within `EMBED_FALLBACK_MS`, `flixFromApi` retries the lookup via `/api/flix/<anilistId>/<episode>`.
4. The `/d/` script sends `download-hello` and does nothing unless the background says the tab is `managed`, so FlixCloud pages the user opens themselves are left alone. Each tab presses **Get Download Link** and starts verification as soon as its own download page has loaded. `pressWithFastCountdown` sets `data-rn-skip-timers` only during the click and the shim drains the countdown interval instantly (0s) without touching Turnstile's timers. Button polling is 25ms and the download loop polls every 50ms. Failed verification retries up to 3 times with a 1s pause.
5. It clicks through to **Download File**, intercepts the page's temporary anchor click in the capture phase, and sends the signed URL as `download-url`. The tab closes once Chrome has started the download, not when it completes, so transfers overlap across the pool.

If Turnstile needs a human click, the script reports `needsUser` and the background brings that tab to the front.

### Constraints to preserve

- Downloads must start from `chrome.downloads.download()` in the background, not the page's anchor. Extension-owned downloads are what keep Free Download Manager from taking over the file.
- The download host allowlist (`flixcloud.cc`, `spacedl.top`) is duplicated in `isSignedDownloadUrl` (`content-flix.js`) and `isAllowedDownloadUrl` (`background.js`). Change both together.
- reanime.cz is a single-page app, so `content-anime.js` matches the whole site and re-mounts through a `MutationObserver`. Mounting must stay idempotent.

- Ad scripts on FlixCloud swallow clicks until their pop-up opens, which never happens under Firefox's pop-up blocker. `pressButton()` in `content-flix.js` therefore falls back to the button's Svelte handler through `wrappedJSObject` (Firefox only). The signed-link listener must stay on `window` in the capture phase at `document_start`, so it runs before those scripts.
- `render()` in `content-anime.js` must not write unchanged text: the `MutationObserver` would re-trigger it forever.
- The episodes-at-once options are fixed to `[1, 6, 12, 24]` (default 6) in `CONCURRENCY_OPTIONS` in `popup.js` and `background.js`; keep both lists in sync. The popup selector and anime-page button both read the pool state from `job.progress` and `job.results`, not `job.current`.
- `content-flix-main.js` is a `world: "MAIN"` content script (Chrome 111+, Firefox 128+; Firefox manifest requires 142+). Keep it in both manifests and in `tools/package.sh`'s `FILES` list.

### Where site changes break things

| Symptom | Look at |
|---|---|
| Button missing on anime page | `findRow()` in `content-anime.js` |
| Episode list empty or wrong | regexes over the SSR payload in `loadEpisodes()` in `content-anime.js` |
| Player control not pressed | `findDownloadControl()` in `content-flix.js` |
| `/d/` page stalls | button-text regexes in `findActionButton()`, `waitForAction()` and `runDownloadFlow()` in `content-flix.js` |
| No signed link captured | `isSignedDownloadUrl()` and the click listener in `initDownloadPage()` in `content-flix.js` |

## Releases

The version lives in `manifest.json` and `mozilla/manifest.json` (`package.sh` requires them to match) and is hardcoded in `README.md` (version badge and download links). The `.crx` signing key is kept outside the repo. The `.xpi` files are unsigned, so regular Firefox refuses to install them permanently.
