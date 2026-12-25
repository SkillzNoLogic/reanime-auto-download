<p align="center">
  <img src="docs/banner.svg" alt="Re:ANIME Auto Download" width="100%">
</p>

<p align="center">
  <a href="#install"><img alt="Chrome Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-8fd400?style=flat-square&logo=googlechrome&logoColor=09090b"></a>
  <a href="https://github.com/SkillzNoLogic/reanime-auto-download/releases/tag/v1.0.0"><img alt="Version 1.0.0" src="https://img.shields.io/badge/version-1.0.0-18181b?style=flat-square"></a>
  <a href="https://github.com/SkillzNoLogic/reanime-auto-download/releases/latest"><img alt="Download ZIP" src="https://img.shields.io/badge/download-ZIP-8fd400?style=flat-square&logo=github&logoColor=09090b"></a>
  <a href="#troubleshooting"><img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-0-18181b?style=flat-square"></a>
  <a href="#how-it-works"><img alt="Chrome built-in downloader" src="https://img.shields.io/badge/saves%20with-Chrome%20downloads-8fd400?style=flat-square"></a>
  <a href="#use"><img alt="Made for reanime.cz" src="https://img.shields.io/badge/made%20for-reanime.cz-18181b?style=flat-square"></a>
</p>

<p align="center">
  <b>One click. Every episode. Straight to Chrome's built-in downloader.</b><br>
  A small Chrome extension that adds a <b>Download Series</b> button to Re:ANIME anime pages and walks every episode through the FlixCloud player and download gate for you.
</p>

---

## Why this exists

Clicking through a whole season is twenty tabs and twelve countdowns. This extension does the clicking:

- **Download Series** sits at the right end of the anime page's action row, next to **Watch Now**, **Edit List**, and **Share**.
- **SUB / DUB** is a split-button toggle on the page, mirrored in the popup. The choice is saved.
- **Every episode, in order.** A watch tab opens, the FlixCloud player's download control is pressed, and the episode is taken through **Get Download Link** → countdown and verification → **Download File**.
- **Chrome's built-in downloader saves the file.** The extension captures the signed file link and starts it with `chrome.downloads.download`, so it lands in Chrome's own downloads instead of being handed to Free Download Manager.
- **Live progress and a stop switch.** The popup shows the current episode, the FlixCloud status, per-episode ticks, and a **Stop job** button.
- **Clean tabs.** The watch tab closes as soon as the download page opens; the download page closes shortly after Chrome accepts the file; every remaining job tab closes when the job ends or is stopped.
- **No build step, no dependencies, no remote code.** Load the folder and go.

> **Queue behaviour:** episodes are staged one at a time, about 25–30 seconds apart. Chrome's downloads overlap: episode 2 starts while episode 1 is still transferring, so several files can be in progress at once.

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
      <sub><b>The popup</b> tracks the current episode, shows finished and failed episodes, and can stop the job.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/flixcloud.png" alt="FlixCloud download page during the countdown" width="720">
  <br>
  <sub>The extension presses <b>Get Download Link</b>, waits out FlixCloud's countdown and checks, then presses <b>Download File</b>.</sub>
</p>

## Install

No build tools, no package install. The extension is the folder.

### From the release zip

1. Download [`reanime-auto-download-v1.0.0.zip`](https://github.com/SkillzNoLogic/reanime-auto-download/releases/download/v1.0.0/reanime-auto-download-v1.0.0.zip) from the [latest release](https://github.com/SkillzNoLogic/reanime-auto-download/releases/latest) and extract it.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Press **Load unpacked** and select the extracted `reanime-auto-download` folder.
5. Pin **Re:ANIME Auto Download** from the extensions menu.

### From GitHub

1. Clone or download this repository:

   ```bash
   git clone https://github.com/SkillzNoLogic/reanime-auto-download.git
   ```

   Or use **Code → Download ZIP** and extract it.

2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Press **Load unpacked** and select the `reanime-auto-download` folder.
5. Pin **Re:ANIME Auto Download** from the extensions menu.

The manifest asks for the `downloads` permission. If Chrome shows a new-permission notice after an update, accept it and reload the extension.

## Use

1. Open an anime page on [reanime.cz](https://reanime.cz), for example `https://reanime.cz/anime/solo-leveling-gyycz8`.
2. Pick **SUB** or **DUB** on the split button next to **Download Series**, or in the popup. The preference is saved for the next run.
3. Press **Download Series**. The button becomes `Downloading 3/12` and the popup shows the live stage.
4. Press the button again, or **Stop job** in the popup, to cancel. Tabs are closed and episode results already finished are kept.
5. Watch the files land in Chrome's download bubble or at `chrome://downloads`. They keep their FlixCloud filenames, for example `Solo_Leveling_-_S01E01_encoded.mkv`.

For each episode, the extension:

1. Opens `/watch/<slug>?ep=N&lang=<sub|dub>` in a background tab.
2. Presses the download control in the FlixCloud player, or opens the same FlixCloud `/d/<aid>?v=<instance>` page itself if the player blocks the popup.
3. Presses **Get Download Link** and waits for the countdown, Cloudflare Turnstile, and preparation to finish.
4. Presses **Download File**, catches the signed file link the page creates, and prevents the page's own anchor download.
5. Sends the link to the background worker, which starts it with `chrome.downloads.download`. Chrome's built-in downloader takes it from there.
6. Closes the episode's tabs and moves to the next episode.

If a Cloudflare check needs a human click, the extension brings that FlixCloud tab to the front and the popup shows `Complete the check above to continue.`

## How it works

```mermaid
flowchart TD
    A["Anime page<br>/anime/:slug"] -->|Download Series| B["Read episode list<br>from /watch/:slug"]
    B --> C["Open watch tab"]
    C --> D["FlixCloud embed loads"]
    D --> E["Press player download control"]
    E --> F["FlixCloud /d/:aid page"]
    F --> G["Press Get Download Link"]
    G --> H["Countdown, Turnstile, preparation"]
    H --> I["Press Download File"]
    I --> J["Capture signed file link"]
    J --> K["chrome.downloads.download()"]
    K --> L["Chrome built-in downloader"]
    L --> M["Close episode tabs, next episode"]
```

### Why the file goes to Chrome, not FDM

The FlixCloud page normally starts its download by clicking a temporary anchor. The content script intercepts that exact click, reads the signed URL, and cancels the page's own download. The background worker then calls `chrome.downloads.download()`.

That makes the download item belong to this extension (`byExtensionId` is set). FDM's browser integration skips downloads created by other extensions, so FDM stays out of the flow and Chrome's built-in downloader owns the file. The download also appears in Chrome's download UI with the FlixCloud filename and can be paused or cancelled there like any other Chrome download.

### Main parts

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest, permissions, content-script matches |
| `background.js` | Episode queue, tab tracking, popup-tab claim, FlixCloud API fallback, `chrome.downloads.download()` |
| `content-anime.js` | Injects the Download Series split button, reads the episode list from the watch page, talks to the background |
| `content-anime.css` | Button, language segment, mobile layout, toasts |
| `content-flix.js` | `/e/` player download control; `/d/` Get Download Link → countdown → Download File; captures the signed link |
| `popup.html`, `popup.css`, `popup.js` | Status, SUB/DUB preference, Stop job |
| `tools/make-icons.py` | Regenerates `icons/icon16.png`, `icon48.png`, `icon128.png` |
| `docs/` | Banner and screenshots used by this README |

### How the episode list is found

The anime page does not render an episode list, so `content-anime.js` fetches `/watch/<slug>` from the same origin and reads the episode ids out of the SSR payload. It also reads `anilist_id`, `mal_id`, and `episodes_total` for a fallback path. If the FlixCloud embed does not announce itself within 18 seconds, `background.js` asks `/api/flix/<anilistId>/<episode>?mal=<malId>` for the episode's FlixCloud source and opens the download page directly.

## Permissions

| Permission | Why |
|---|---|
| `tabs` | Open and close the watch and FlixCloud tabs, and spot the download tab when the player opens it. |
| `downloads` | Start each file with Chrome's built-in download manager. |
| `storage` | Keep job progress and the SUB/DUB preference in `chrome.storage.local`. |
| `https://reanime.cz/*` | Inject the button, read the episode list, and call the optional `/api/flix/...` fallback. |
| `https://flixcloud.cc/*` | Run the player download control and the `/d/` download page flow. |

No analytics, no remote scripts, no background network calls beyond reanime.cz and FlixCloud.

## Troubleshooting

| What happens | What it means | Fix |
|---|---|---|
| No **Download Series** button | The content script only mounts on `/anime/<slug>` pages and re-mounts after SPA navigation. The site's action row may have changed. | Reload the anime page. If it still misses, check the selector in `findRow()` in `content-anime.js`. |
| `No FlixCloud source was found for episode N.` | Re:ANIME has no FlixCloud source for that episode, or the embed never loaded and the API returned an empty server list. | The job skips it and continues. Retry the episode later if the source was just added. |
| `Complete the check above to continue.` | FlixCloud's Cloudflare Turnstile wants a click. | The tab is brought to the front; complete the check there. The job waits up to two minutes. |
| `FlixCloud could not prepare the download (verification failed).` | Turnstile failed after two retries. | Run the episode again, or disable content blockers for `flixcloud.cc` and retry. |
| `FlixCloud produced no download link when Download File was pressed.` | The page changed how it builds the signed link, or the click was swallowed before the anchor appeared. | Check the FlixCloud page markup/scripts; the capture lives in `content-flix.js`. |
| `The job was interrupted when the extension background restarted.` | Chrome stopped the service worker mid-job and the queue was recovered. | Start the job again from the anime page. |
| Popup says `Stopped · … not started.` | The job was cancelled or stopped. | Already-finished episodes are kept; start again to queue the rest. |

More notes:

- Built for `reanime.cz` and `flixcloud.cc`; other Re:ANIME mirror domains are not matched.
- Files are large: the Solo Leveling episodes checked were 441 MB and 562 MB. Check free disk space before a full season.
- The download filename comes from the FlixCloud page heading. `conflictAction: 'uniquify'` lets Chrome add a suffix instead of overwriting an existing file.
- The extension passes `saveAs: false`, so each file starts without a Save As chooser and keeps the FlixCloud filename.
- Site markup and class names can change. The flow uses a mix of stable ids, FlixCloud button text, and a few class selectors; when the site changes, the popup's failing step points at the part to update.
- Checked end to end against `reanime.cz` and `flixcloud.cc` on Chrome 159 with Solo Leveling episodes 1 and 2: both files appeared in Chrome's downloads as in-progress items owned by the extension, with the expected FlixCloud filenames.

## Project layout

```text
reanime-auto-download/
├── manifest.json          MV3 manifest
├── background.js          episode queue and download handoff
├── content-anime.js       button, episode list, job start
├── content-anime.css      button and toast styles
├── content-flix.js        player control, download page flow, signed-link capture
├── popup.html             popup markup
├── popup.css              popup styles
├── popup.js               popup behaviour
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── docs/
│   ├── banner.svg
│   ├── anime-page.png
│   ├── popup.png
│   └── flixcloud.png
├── tools/
│   └── make-icons.py
├── .gitignore
└── README.md
```

## Development

- **No build step.** Edit the files in place, then press the reload icon for the extension at `chrome://extensions` and reload the Re:ANIME tab.
- **Icons.** `icons/` is generated from `tools/make-icons.py`; rebuild with:

  ```bash
  python3 tools/make-icons.py
  ```

- **Debugging.** The service worker logs live under the extension's **service worker** link at `chrome://extensions`; the download page and anime page logs live in their own DevTools consoles.
- **Testing changes.** The flow is text- and selector-driven. If FlixCloud changes its button wording, update the regexes in `findActionButton()` and `runDownloadFlow()` in `content-flix.js`. If the player control's class changes, update `findDownloadControl()`.

## Colophon

Not affiliated with Re:ANIME, FlixCloud, or Free Download Manager.

<p align="right"><sub>Set at the Quoin, for the author. The press doesn't read.</sub></p>
