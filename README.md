<p align="center">
  <img src="docs/banner.svg" alt="Re:ANIME Auto Download" width="100%">
</p>

<p align="center">
  <a href="#install"><img alt="Chrome Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-8fd400?style=flat-square&logo=googlechrome&logoColor=09090b"></a>
  <a href="https://github.com/SkillzNoLogic/reanime-auto-download/releases/tag/v1.2.0"><img alt="Version 1.2.0" src="https://img.shields.io/badge/version-1.2.0-18181b?style=flat-square"></a>
  <a href="https://github.com/SkillzNoLogic/reanime-auto-download/releases/latest"><img alt="Download" src="https://img.shields.io/badge/download-Chrome%20%7C%20Opera%20%7C%20Firefox%20%7C%20Zen-8fd400?style=flat-square&logo=github&logoColor=09090b"></a>
  <a href="#troubleshooting"><img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-0-18181b?style=flat-square"></a>
  <a href="#how-it-works"><img alt="Chrome built-in downloader" src="https://img.shields.io/badge/saves%20with-Chrome%20downloads-8fd400?style=flat-square"></a>
  <a href="#use"><img alt="Made for reanime.cz" src="https://img.shields.io/badge/made%20for-reanime.cz-18181b?style=flat-square"></a>
</p>

<p align="center">
  <b>One click. Every episode. Straight to your browser's built-in downloader.</b><br>
  A small extension for Chrome, Opera, Firefox, and Zen that adds a <b>Download Series</b> button to Re:ANIME anime pages and walks every episode through the FlixCloud player and download gate for you.
</p>

---

## Why this exists

Clicking through a whole season is twenty tabs and twelve countdowns. This extension does the clicking:

- **Download Series** sits at the right end of the anime page's action row, next to **Watch Now**, **Edit List**, and **Share**.
- **SUB / DUB** is a split-button toggle on the page, mirrored in the popup. The choice is saved.
- **Choose episodes.** Clicking **Download Series** opens an episode picker with every episode checked by default. Select exactly the episodes you want, or use **Select all** / **Clear all**, then start the job.
- **Episodes at once.** The popup lets you choose **1, 6, 12, or 24** episodes to run at the same time (default **6**), and the choice is saved. The background looks up each episode's FlixCloud source directly and opens its `/d/<aid>` page without visiting the Re:ANIME watch page first. Each page goes through **Get Download Link** → instant countdown and verification → **Download File** as soon as that tab is ready, then closes and frees the slot for the next episode.
- **Chrome's built-in downloader saves the file.** The extension captures the signed file link and starts it with `chrome.downloads.download`, so it lands in Chrome's own downloads instead of being handed to Free Download Manager.
- **Live progress and a stop switch.** The popup shows how many episodes are running at once, the active episodes and their FlixCloud status, per-episode ticks, and a **Stop job** button.
- **Clean tabs.** The download page closes shortly after Chrome accepts the file; every remaining job tab closes when the job ends or is stopped. If the direct FlixCloud lookup fails, the extension falls back to opening the watch tab and pressing the player download control.
- **No build step, no dependencies, no remote code.** Load the folder and go.

> **Parallel behaviour:** episodes run in a pool, up to the chosen **Episodes at once** value (1, 6, 12, or 24; default 6). With 6 selected, six FlixCloud download pages open together in background tabs, and as each one finishes its slot is reused for the next episode. A small MAIN-world shim on the FlixCloud `/d/` page keeps its Page Visibility state looking visible, uses timer-backed `requestAnimationFrame`, zeroes the 12-second countdown, and is also injected into the Turnstile iframe so verification does not stall in background tabs. Each tab starts verification as soon as its own page has loaded. Every file is still handed to the browser's own downloader, so transfers continue after the job tabs close.

## Screenshots

<table>
  <tr>
    <td width="68%" valign="top">
      <img src="docs/anime-page.png" alt="Download Series button on the Re:ANIME anime page">
      <br>
      <sub><b>The split button</b> sits at the right of <b>Watch Now / Edit List / Share</b>, with the saved SUB/DUB choice attached.</sub>
    </td>
    <td width="32%" valign="top">
      <img src="docs/popup.png" alt="Extension popup showing episode progress and Stop job button">
      <br>
      <sub><b>The popup</b> tracks the active episodes, shows finished and failed episodes, and can stop the job.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/flixcloud.png" alt="FlixCloud download page during the countdown" width="720">
  <br>
  <sub>The extension presses <b>Get Download Link</b>, waits out FlixCloud's countdown and checks, then presses <b>Download File</b>.</sub>
</p>

## Install

No build tools, no package install. Pick the files for your browser:

| Browser | Unpacked | Packaged |
|---|---|---|
| **Chrome** | [`chrome-unpacked.zip`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-chrome-unpacked.zip) | [`chrome.crx`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-chrome.crx) |
| **Opera** | [`opera-unpacked.zip`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-opera-unpacked.zip) | [`opera.crx`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-opera.crx) |
| **Firefox 142+** | [`firefox-unpacked.zip`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-firefox-unpacked.zip) | [`firefox.xpi`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-firefox.xpi) |
| **Zen** | [`zen-unpacked.zip`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-zen-unpacked.zip) | [`zen.xpi`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.2.0/reanime-auto-download-v1.2.0-zen.xpi) |

The unpacked zip is the simplest choice in Chrome, Opera, and regular Firefox. The packaged files are not signed by any browser store, so browsers restrict them as described below.

### Chrome and Opera

1. Download and extract the unpacked zip for your browser.
2. Open `chrome://extensions` (Chrome) or `opera://extensions` (Opera).
3. Turn on **Developer mode**.
4. Press **Load unpacked** and select the extracted `reanime-auto-download` folder.

Chrome blocks `.crx` files that do not come from the Chrome Web Store, so use the unpacked zip there. The `.crx` is for setups that allow it.

### Firefox

1. Download and extract `firefox-unpacked.zip`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Press **Load Temporary Add-on…** and select `manifest.json` in the extracted folder.

Firefox removes temporary add-ons when it closes, so load it again after a restart. Regular Firefox refuses the unsigned `.xpi`. Firefox Developer Edition, Nightly, and ESR can install it after `xpinstall.signatures.required` is set to `false` in `about:config`.

### Zen

1. Open `about:config` and set `xpinstall.signatures.required` to `false`. This turns off signature checks for every add-on, so only install files you trust.
2. Download `zen.xpi`, open `about:addons`, and choose **Install Add-on From File…** from the gear menu.

To leave that setting alone, load `zen-unpacked.zip` temporarily with the Firefox steps.

### From GitHub

```bash
git clone https://github.com/SkillzNoLogic/reanime-auto-download.git
```

Load the repository root in Chrome or Opera, or `mozilla/manifest.json` in Firefox or Zen.

## Use

1. Open an anime page on [reanime.cz](https://reanime.cz), for example `https://reanime.cz/anime/solo-leveling-gyycz8`.
2. Pick **SUB** or **DUB** on the split button next to **Download Series**, or in the popup. In the popup, also pick how many **Episodes at once** to run: **1**, **6**, **12**, or **24**. Both preferences are saved for the next run.
3. Press **Download Series**, choose the episodes in the picker (all are selected by default), and confirm. The button becomes `Downloading 6/12` and the popup shows how many episodes are active, the live stage, and per-episode ticks.
4. Press the button again, or **Stop job** in the popup, to cancel. Tabs are closed and episode results already finished are kept.
5. Watch the files land in Chrome's download bubble or at `chrome://downloads`. They keep their FlixCloud filenames, for example `Solo_Leveling_-_S01E01_encoded.mkv`.

For each episode, the extension:

1. Looks up the episode's FlixCloud source from the Re:ANIME API and opens `/d/<aid>?v=<instance>` directly. If that lookup fails, it falls back to opening `/watch/<slug>?ep=N&lang=<sub|dub>` in a background tab and pressing the player's download control.
2. Presses **Get Download Link** and waits for the countdown, Cloudflare Turnstile, and preparation to finish.
3. Presses **Download File**, catches the signed file link the page creates, and prevents the page's own anchor download.
4. Sends the link to the background worker, which starts it with `chrome.downloads.download`. Chrome's built-in downloader takes it from there.
5. Closes the episode's tabs and frees the slot for the next episode, while up to **Episodes at once** episodes run concurrently in background tabs. Each tab starts verification as soon as its own page has loaded; countdowns finish instantly and Cloudflare checks run concurrently across all open tabs. The shim inside the Turnstile iframe keeps background tabs visible/active so verification does not stall.

If a Cloudflare check needs a human click, the extension brings that FlixCloud tab to the front and the popup shows `Complete the check above to continue.`

## How it works

```mermaid
flowchart TD
    A["Anime page<br>/anime/:slug"] -->|Download Series| B["Read episode list<br>from /watch/:slug"]
    B --> C["Look up FlixCloud source<br>for each episode"]
    C --> D["Open FlixCloud /d/:aid page directly"]
    D --> E["Skip countdown in background<br>(visibility + timer shim)"]
    E --> F["FlixCloud /d/:aid page"]
    F --> G["Press Get Download Link"]
    G --> H["Countdown, Turnstile, preparation"]
    H --> I["Press Download File"]
    I --> J["Capture signed file link"]
    J --> K["chrome.downloads.download()"]
    K --> L["Chrome built-in downloader"]
    L --> M["Close episode tabs, start next episode in the pool"]
```

### Why the file goes to Chrome, not FDM

The FlixCloud page normally starts its download by clicking a temporary anchor. The content script intercepts that exact click, reads the signed URL, and cancels the page's own download. The background worker then calls `chrome.downloads.download()`.

That makes the download item belong to this extension (`byExtensionId` is set). FDM's browser integration skips downloads created by other extensions, so FDM stays out of the flow and Chrome's built-in downloader owns the file. The download also appears in Chrome's download UI with the FlixCloud filename and can be paused or cancelled there like any other Chrome download.

### Firefox and Zen

`mozilla/` is a self-contained port with the same features. It runs `background.js` as an event page, because Firefox does not support extension service workers, and saves files with Firefox's own downloader.

FlixCloud's pop-up ad script swallows clicks until its ad tab opens, and Firefox's pop-up blocker stops that tab. When a click does not reach the button, the Firefox build calls the button's own handler instead. The Firefox/Zen build has the same **Episodes at once** selector, direct FlixCloud lookup, and background-timer shim as Chrome and Opera.

Whether Free Download Manager's Firefox integration also leaves these downloads alone has not been checked.

### Main parts

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest, permissions, content-script matches |
| `background.js` | Parallel episode pool (1–24 at once), direct FlixCloud API lookup, tab tracking, popup-tab fallback, `chrome.downloads.download()` |
| `content-anime.js` | Injects the Download Series split button, reads the episode list from the watch page, talks to the background |
| `content-anime.css` | Button, language segment, mobile layout, toasts |
| `content-flix.js` | `/e/` player download control; `/d/` Get Download Link → countdown → Download File; captures the signed link |
| `content-flix-main.js` | MAIN-world shim on `/d/` pages and the Cloudflare Turnstile iframe: keeps Page Visibility visible, ignores visibilitychange listeners, uses timer-backed `requestAnimationFrame`, and compresses FlixCloud's countdown interval when `content-flix.js` sets `data-rn-skip-timers` |
| `popup.html`, `popup.css`, `popup.js` | Status, SUB/DUB preference, episodes-at-once selector, Stop job |
| `tools/make-icons.py` | Regenerates `icons/icon16.png`, `icon48.png`, `icon128.png` |
| `mozilla/` | Firefox and Zen port |
| `tools/package.sh` | Builds the release files for all four browsers into `dist/` |
| `docs/` | Banner and screenshots used by this README |

### How the episode list is found

The FlixCloud `/d/` page normally runs a client-side 12-second countdown (`setInterval(..., 1000)`). `content-flix.js` sets `data-rn-skip-timers` on the document only for the synchronous click that starts that countdown, then removes it immediately. `content-flix-main.js` drains only the countdown interval created while the flag is present via microtasks, so the 12-second countdown completes instantly (0s) while Turnstile's own timers stay untouched. The same shim is injected into the `challenges.cloudflare.com` Turnstile frame so Turnstile runs promptly even when the download tab is in the background.

The anime page does not render an episode list, so `content-anime.js` fetches `/watch/<slug>` from the same origin and reads the episode ids out of the SSR payload. It also reads `anilist_id`, `mal_id`, and `episodes_total`. For each episode, `background.js` asks `/api/flix/<anilistId>/<episode>?mal=<malId>` for the episode's FlixCloud source and opens the `/d/<aid>` download page directly. If that lookup fails, it falls back to opening the watch tab; the embed's `embed-ready` message is only used as a last resort after 18 seconds.

## Permissions

| Permission | Why |
|---|---|
| `tabs` | Open and close the watch and FlixCloud tabs for every active episode, and spot the download tab when the player opens it. |
| `downloads` | Start each file with Chrome's built-in download manager. |
| `storage` | Keep job progress and the SUB/DUB / episodes-at-once preferences in `chrome.storage.local`. |
| `https://reanime.cz/*` | Inject the button, read the episode list, and call the optional `/api/flix/...` fallback. |
| `https://flixcloud.cc/*` | Open the `/d/` download page directly (or the player download control on fallback) and run the download flow. |
| `https://challenges.cloudflare.com/*` | Run the background-tab shim inside Cloudflare's check. This applies to Cloudflare checks on every site, not only FlixCloud. |

No analytics, no remote scripts, no background network calls beyond reanime.cz and FlixCloud.

## Troubleshooting

| What happens | What it means | Fix |
|---|---|---|
| No **Download Series** button | The content script only mounts on `/anime/<slug>` pages and re-mounts after SPA navigation. The site's action row may have changed. | Reload the anime page. If it still misses, check the selector in `findRow()` in `content-anime.js`. |
| The first press does nothing, or opens an ad | Re:ANIME's ad script took the first click on the page. | Press the button again. |
| `No FlixCloud source was found for episode N.` | Re:ANIME has no FlixCloud source for that episode: the direct API lookup failed, the watch-page embed never loaded, and the retry lookup returned an empty server list. | That episode fails and the rest of the pool keeps going. Retry the episode later if the source was just added. |
| `Complete the check above to continue.` | FlixCloud's Cloudflare Turnstile wants a click. | The tab is brought to the front; complete the check there. The job waits up to two minutes. With many episodes at once, several checks may need attention. |
| `FlixCloud could not prepare the download (verification failed).` | Turnstile failed after two retries. | Run the episode again, or disable content blockers for `flixcloud.cc` and retry. |
| `FlixCloud produced no download link when Download File was pressed.` | The page changed how it builds the signed link, or the click was swallowed before the anchor appeared. | Check the FlixCloud page markup/scripts; the capture lives in `content-flix.js`. |
| `The job was interrupted when the extension background restarted.` | Chrome stopped the service worker mid-job and the active episode tabs were closed on recovery. | Start the job again from the anime page. |
| Popup says `Stopped · … not finished.` | The job was cancelled or stopped. | Already-finished episodes are kept; start again to queue the rest. |

More notes:

- Built for `reanime.cz` and `flixcloud.cc`; other Re:ANIME mirror domains are not matched.
- Files are large: the Solo Leveling episodes checked were 441 MB and 562 MB. Check free disk space before a full season. Higher episodes-at-once values open more tabs and can use more memory and bandwidth; choose 1 if you want the old sequential behaviour.
- The download filename comes from the FlixCloud page heading. `conflictAction: 'uniquify'` lets Chrome add a suffix instead of overwriting an existing file.
- The extension passes `saveAs: false`, so each file starts without a Save As chooser and keeps the FlixCloud filename.
- Site markup and class names can change. The flow uses a mix of stable ids, FlixCloud button text, and a few class selectors; when the site changes, the popup's failing step points at the part to update.
- Checked end to end against `reanime.cz` and `flixcloud.cc` on Chrome 159 with Solo Leveling episodes 1 and 2: both files appeared in Chrome's downloads as in-progress items owned by the extension, with the expected FlixCloud filenames.

## Project layout

```text
reanime-auto-download/
├── manifest.json          MV3 manifest
├── background.js          parallel episode pool and download handoff
├── content-anime.js       button, episode list, job start
├── content-anime.css      button and toast styles
├── content-flix.js        player control, download page flow, signed-link capture
├── content-flix-main.js   MAIN-world background-timer shim for the /d/ page
├── popup.html             popup markup
├── popup.css              popup styles
├── popup.js               popup behaviour
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── mozilla/               Firefox and Zen port (own manifest and copies of the scripts)
├── docs/
│   ├── banner.svg
│   ├── anime-page.png
│   ├── popup.png
│   └── flixcloud.png
├── tools/
│   ├── make-icons.py
│   └── package.sh
├── .gitignore
└── README.md
```

## Development

- **No build step.** Edit the files in place, then press the reload icon for the extension at `chrome://extensions` and reload the Re:ANIME tab.
- **Icons.** `icons/` is generated from `tools/make-icons.py`; rebuild with:

  ```bash
  python3 tools/make-icons.py
  ```

- **Two copies.** `mozilla/` holds its own copies of the scripts. Make shared changes in both places; `tools/package.sh` derives the Opera and Zen builds from the Chrome and Firefox sources.
- **Packaging.** Build every release file into `dist/`; the versions in both manifests must match:

  ```bash
  CRX_KEY=/path/to/key.pem tools/package.sh
  ```

  The key is private and fixes the extension id, so keep it out of the repository. Without `CRX_KEY`, the `.crx` files are skipped.

- **Debugging.** The service worker logs live under the extension's **service worker** link at `chrome://extensions`; the download page and anime page logs live in their own DevTools consoles.
- **Testing changes.** The flow is text- and selector-driven. If FlixCloud changes its button wording, update the regexes in `findActionButton()` and `runDownloadFlow()` in `content-flix.js`. If the player control's class changes, update `findDownloadControl()`.

## Colophon

**SUB/DUB depends on Re:ANIME: some dubs are still subbed.**

Not affiliated with Re:ANIME, FlixCloud, or Free Download Manager.

<p align="right"><sub>Set at the Quoin, for the author. The press doesn't read.</sub></p>
