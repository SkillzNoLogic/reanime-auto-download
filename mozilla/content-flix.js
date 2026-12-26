// Context: flixcloud.cc /e/ embed and /d/ download page, content script, MV3.
// /e/: reports the player's download control and presses it.
// /d/: runs Get Download Link -> countdown -> Download File for managed tabs only,
// captures the signed file link, and hands it to the background for chrome.downloads.

(() => {
  const path = location.pathname;

  if (/^\/e\/[^/]+/.test(path)) {
    initEmbed();
  } else if (/^\/d\/[^/]+/.test(path)) {
    initDownloadPage();
  }

  function textOf(el) {
    return ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function anchorFromEvent(event) {
    let node = event.target;
    if (!node) return null;
    if (node.nodeType === 3) node = node.parentElement;
    if (!node || typeof node.closest !== 'function') return null;
    return node.closest('a[href]');
  }

  function isSignedDownloadUrl(href) {
    try {
      const url = new URL(href, location.href);
      if (url.protocol !== 'https:') return false;
      const hostOk = /(^|\.)(flixcloud\.cc|spacedl\.top)$/i.test(url.hostname);
      return hostOk && (/\/download\//i.test(url.pathname) || /(^|\.)spacedl\.top$/i.test(url.hostname));
    } catch {
      return false;
    }
  }

  function pageFilename() {
    const heading = document.querySelector('h1');
    return heading && heading.textContent ? heading.textContent.trim() : '';
  }

  function findDownloadControl() {
    return (
      document.querySelector('.art-control-download') ||
      document.querySelector('.art-control[aria-label="Download"]') ||
      document.querySelector('.art-controls-right [data-index="28"]') ||
      null
    );
  }

  function waitForDownloadControl(timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      let playerSeenAt = 0;
      const timer = setInterval(() => {
        const control = findDownloadControl();
        if (control) {
          clearInterval(timer);
          resolve(control);
          return;
        }
        if (!playerSeenAt && document.querySelector('.art-video-player, .art-controls, .artplayer-app')) {
          playerSeenAt = Date.now();
        }
        if (playerSeenAt && Date.now() - playerSeenAt > 2500) {
          clearInterval(timer);
          resolve(null);
          return;
        }
        if (Date.now() - started > timeoutMs) {
          clearInterval(timer);
          resolve(null);
        }
      }, 150);
    });
  }

  async function initEmbed() {
    const aid = decodeURIComponent(path.split('/')[2] || '');
    if (!aid) return;
    const v = new URL(location.href).searchParams.get('v') || '2';
    const control = await waitForDownloadControl(10000);

    let click = false;
    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'embed-ready',
        aid,
        v,
        hasControl: !!control,
      });
      click = !!(resp && resp.click);
    } catch {
      return;
    }

    if (click && control) {
      try {
        control.click();
      } catch {
        // The background opens the download tab itself if no tab appears.
      }
    }
  }

  function findActionButton() {
    const explicit = document.querySelector('button[aria-live="polite"]');
    if (explicit) return explicit;
    for (const button of document.querySelectorAll('button')) {
      const text = textOf(button);
      if (/Get Download Link|Please wait|Download File|Try Again|Starting download|Downloads Disabled|Complete the check/i.test(text)) {
        return button;
      }
    }
    return null;
  }

  // FlixCloud's pop-up ad script swallows page clicks until its ad tab opens, which
  // never happens while the browser blocks pop-ups. Firefox lets a content script reach
  // the page's own (Svelte) handler, so use that when the click did not arrive.
  function pressButton(button) {
    let reached = false;
    const mark = () => {
      reached = true;
    };
    button.addEventListener('click', mark, true);
    button.click();
    button.removeEventListener('click', mark, true);
    if (reached || button.disabled) return;
    try {
      const page = button.wrappedJSObject;
      if (!page) return;
      const key = Object.getOwnPropertySymbols(page).find((sym) => sym.description === 'events');
      const handler = key && page[key] && page[key].click;
      if (typeof handler === 'function') handler.call(page);
    } catch {
      // The page changed its framework; the retry loop keeps clicking.
    }
  }

  async function waitForAction(timeoutMs) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const button = findActionButton();
      if (button) {
        const text = textOf(button);
        if (/Get Download Link|Download File|Try Again|Downloads Disabled/i.test(text)) return button;
      }
      await sleep(25);
    }
    return null;
  }

  // FlixCloud creates its 1s countdown interval synchronously inside the click
  // handler for Get Download Link / Try Again. Mark only that synchronous call so
  // the shim drains the countdown instantly (0s) without touching Turnstile's timers.
  function pressWithFastCountdown(button) {
    try {
      document.documentElement.setAttribute('data-rn-skip-timers', '1');
    } catch {
      // Attribute shim unavailable; the normal countdown still works.
    }
    try {
      pressButton(button);
    } finally {
      try {
        document.documentElement.removeAttribute('data-rn-skip-timers');
      } catch {
        // Ignore.
      }
    }
  }

  async function runDownloadFlow(report, captureSignedDownload) {
    const button = await waitForAction(20000);
    if (!button) {
      const fallback = findActionButton();
      const text = fallback ? textOf(fallback) : '';
      if (/Downloads Disabled/i.test(text)) {
        return { ok: false, error: 'Downloads are disabled on FlixCloud right now.' };
      }
      return { ok: false, error: 'The FlixCloud download page did not load its download button.' };
    }

    const initial = textOf(button);
    if (/Try Again/i.test(initial)) {
      pressWithFastCountdown(button);
      report('link', 'Pressed Try Again');
    } else if (/Get Download Link/i.test(initial)) {
      pressWithFastCountdown(button);
      report('link', 'Pressed Get Download Link');
    }

    let retries = 0;
    let linkClicks = 1;
    let lastLinkClick = Date.now();
    let lastReport = 0;
    const deadline = Date.now() + 120000;

    while (Date.now() < deadline) {
      const current = findActionButton();
      if (current) {
        const text = textOf(current);

        if (Date.now() - lastReport > 800) {
          lastReport = Date.now();
          let stage = 'waiting';
          let needsUser = false;
          if (/Please wait/i.test(text)) {
            stage = 'countdown';
          } else if (/Verifying|Waiting for the check/i.test(text)) {
            stage = 'verify';
          } else if (/Preparing/i.test(text)) {
            stage = 'prepare';
          } else if (/Starting download/i.test(text)) {
            stage = 'starting';
          } else if (/Complete the check above/i.test(text)) {
            stage = 'check';
            needsUser = true;
          }
          report(stage, text || 'Working…', { needsUser });
        }

        if (/Download File/i.test(text) && !current.disabled) {
          const capture = captureSignedDownload();
          pressButton(current);
          report('starting', 'Pressed Download File');
          const captured = await capture;
          if (!captured) {
            return { ok: false, error: 'FlixCloud produced no download link when Download File was pressed.' };
          }
          let resp;
          try {
            resp = await chrome.runtime.sendMessage({
              type: 'download-url',
              url: captured.href,
              filename: captured.filename,
            });
          } catch (err) {
            return { ok: false, error: err && err.message ? err.message : String(err) };
          }
          if (!resp || !resp.ok) {
            return { ok: false, error: (resp && resp.error) || 'The browser could not start the download.' };
          }
          report('starting', 'Browser download started');
          return { ok: true };
        }

        // A click is lost if it lands before the page hydrates or an ad script
        // swallows it, so press again.
        if (
          /Get Download Link/i.test(text) &&
          !current.disabled &&
          linkClicks < 6 &&
          Date.now() - lastLinkClick > 3000
        ) {
          linkClicks += 1;
          lastLinkClick = Date.now();
          pressWithFastCountdown(current);
          report('link', 'Pressed Get Download Link again');
        }

        if (/Try Again/i.test(text)) {
          if (retries >= 3) {
            return { ok: false, error: 'FlixCloud could not prepare the download (verification failed).' };
          }
          retries += 1;
          report('retry', 'Retrying the FlixCloud check');
          pressWithFastCountdown(current);
          await sleep(1000);
          continue;
        }

        if (/Downloads Disabled/i.test(text)) {
          return { ok: false, error: 'Downloads are disabled on FlixCloud right now.' };
        }
      }
      await sleep(50);
    }

    return { ok: false, error: 'Timed out waiting for FlixCloud to prepare the download.' };
  }

  async function initDownloadPage() {
    if (window.top !== window) return;
    const aid = decodeURIComponent(path.split('/')[2] || '');
    if (!aid) return;

    // Registered at document_start so it runs before any ad script's click listener.
    let signedUrlResolver = null;

    window.addEventListener(
      'click',
      (event) => {
        if (!signedUrlResolver) return;
        const anchor = anchorFromEvent(event);
        if (!anchor) return;
        const href = anchor.href || '';
        if (!isSignedDownloadUrl(href)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const resolve = signedUrlResolver;
        signedUrlResolver = null;
        resolve({ href, filename: pageFilename() });
      },
      true
    );

    let hello = null;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        hello = await chrome.runtime.sendMessage({ type: 'download-hello', aid });
      } catch {
        return;
      }
      if (hello && hello.managed) break;
      // The background may still be registering this tab right after creating it.
      await sleep(50);
    }
    if (!hello || !hello.managed) return;

    const ping = setInterval(() => {
      chrome.runtime.sendMessage({ type: 'keepalive' }).catch(() => {});
    }, 4000);

    const report = (stage, text, extra) => {
      chrome.runtime.sendMessage({ type: 'download-progress', stage, text, ...(extra || {}) }).catch(() => {});
    };

    const captureSignedDownload = () =>
      new Promise((resolve) => {
        if (signedUrlResolver) {
          const previous = signedUrlResolver;
          signedUrlResolver = null;
          previous(null);
        }
        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        signedUrlResolver = (value) => {
          signedUrlResolver = null;
          finish(value);
        };
        setTimeout(() => {
          if (!settled) {
            signedUrlResolver = null;
            finish(null);
          }
        }, 2500);
      });

    try {
      const result = await runDownloadFlow(report, captureSignedDownload);
      if (result.ok) {
        await chrome.runtime.sendMessage({ type: 'download-done' }).catch(() => {});
      } else {
        await chrome.runtime
          .sendMessage({ type: 'download-failed', error: result.error || 'FlixCloud download failed.' })
          .catch(() => {});
      }
    } catch (err) {
      await chrome.runtime
        .sendMessage({
          type: 'download-failed',
          error: err && err.message ? err.message : String(err),
        })
        .catch(() => {});
    } finally {
      clearInterval(ping);
    }
  }
})();
