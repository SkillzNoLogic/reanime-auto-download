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

- **Package all browsers:** `CRX_KEY=/path/to/key.pem tools/package.sh` writes Chrome, Opera, Firefox and Zen files to `dist/`. Without `CRX_KEY` it skips the `.crx` files.
- **Lint the Firefox port:** `npx web-ext lint -s mozilla`

## Browser builds

The repo root is the Chrome source. `mozilla/` is a self-contained Firefox port: same scripts, with "Firefox" in user-visible text and its own manifest (`background.scripts` event page, `browser_specific_settings`). **Shared changes must be made in both places.** Opera and Zen have no source of their own; `package.sh` derives them by replacing the browser name.

## Architecture

Three isolated contexts cooperate:

- `background.js` (service worker) owns the job: episode queue, tab lifecycle, timeouts, and the `chrome.downloads.download()` call.
- `content-anime.js` mounts the button, scrapes the episode list from the HTML of `/watch/<slug>`, and sends `start-job` / `stop-job`.
- `content-flix.js` handles two FlixCloud pages: `/e/` (player embed, in an iframe of the watch tab) and `/d/` (download page, top frame only).

`popup.js` only renders state, sets the language preference, and sends `stop-job`.

### State

`chrome.storage.local` holds `job` and `pref` (`{ lang: 'sub' | 'dub' }`). The popup and anime page never receive progress messages; they re-render from `chrome.storage.onChanged`. Only the background writes `job`. Its statuses are `running`, `stopping`, `done`, `cancelled`, and `error`; per-episode outcomes go in `job.results[episode]` as `done` or `failed`, and a failed episode does not stop the job.

In-memory state (`run`, plus a per-episode runtime `rt` indexed by watch tab and download tab) does not survive a service worker restart. `recover()` therefore marks any live-looking job as cancelled on startup instead of resuming it, and `handleMessage` awaits it first. Keepalive pings from the background and the `/d/` page keep the worker up during a job.

### Episode flow

1. `runEpisode` opens the watch tab in the background and waits on `rt.promise`. Anything that ends an episode must go through `rt.resolve` (or `failRuntime`), which is idempotent; `cleanupRuntime` then clears timers and closes tabs.
2. The embed sends `embed-ready`. If it has a download control, the background replies `click: true` and `tabs.onCreated` claims the resulting popup tab. If no tab appears within `POPUP_GRACE_MS`, or there is no control, the background opens `/d/<aid>?v=<v>` itself.
3. If no embed reports within `EMBED_FALLBACK_MS`, `flixFromApi` looks up the source via `/api/flix/<anilistId>/<episode>`.
4. The `/d/` script sends `download-hello` and does nothing unless the background says the tab is `managed`, so FlixCloud pages the user opens themselves are left alone.
5. It clicks through to **Download File**, intercepts the page's temporary anchor click in the capture phase, and sends the signed URL as `download-url`. The tab closes once Chrome has started the download, not when it completes, so transfers overlap.

If Turnstile needs a human click, the script reports `needsUser` and the background brings that tab to the front.

### Constraints to preserve

- Downloads must start from `chrome.downloads.download()` in the background, not the page's anchor. Extension-owned downloads are what keep Free Download Manager from taking over the file.
- The download host allowlist (`flixcloud.cc`, `spacedl.top`) is duplicated in `isSignedDownloadUrl` (`content-flix.js`) and `isAllowedDownloadUrl` (`background.js`). Change both together.
- reanime.cz is a single-page app, so `content-anime.js` matches the whole site and re-mounts through a `MutationObserver`. Mounting must stay idempotent.

- Ad scripts on FlixCloud swallow clicks until their pop-up opens, which never happens under Firefox's pop-up blocker. `pressButton()` in `content-flix.js` therefore falls back to the button's Svelte handler through `wrappedJSObject` (Firefox only). The signed-link listener must stay on `window` in the capture phase at `document_start`, so it runs before those scripts.
- `render()` in `content-anime.js` must not write unchanged text: the `MutationObserver` would re-trigger it forever.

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
