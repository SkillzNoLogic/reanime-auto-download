// Context: reanime.cz anime page, content script, MV3.
// Adds the Download Series control and queues a background job for every episode.

(() => {
  const WRAP_ID = 'rn-dl-wrap';
  const MAIN_ID = 'rn-dl-btn';
  const LABEL_ID = 'rn-dl-label';
  const LANG_ID = 'rn-dl-lang';
  const TOAST_ID = 'rn-dl-toast';
  const PICKER_ID = 'rn-dl-picker';
  const CONCURRENCY_OPTIONS = [1, 6, 12, 24];
  const DEFAULT_CONCURRENCY = 6;

  const local = {
    job: null,
    pref: { lang: 'sub', concurrency: DEFAULT_CONCURRENCY },
    loaded: false,
    busy: false,
    busyText: '',
    toastTimer: null,
    ensureTimer: null,
    pickerCleanup: null,
  };

  function errorText(err) {
    if (!err) return 'Unknown error.';
    return err.message ? err.message : String(err);
  }

  function normalizePref(pref) {
    const base = pref && typeof pref === 'object' ? pref : {};
    const concurrency = Number(base.concurrency);
    return {
      ...base,
      lang: base.lang === 'dub' ? 'dub' : 'sub',
      concurrency: CONCURRENCY_OPTIONS.includes(concurrency) ? concurrency : DEFAULT_CONCURRENCY,
    };
  }

  function currentSlug() {
    const match = location.pathname.match(/^\/anime\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function findRow() {
    const watch = document.querySelector('a.watch-now-btn');
    if (watch && watch.parentElement) return watch.parentElement;
    for (const a of document.querySelectorAll('a[href^="/watch/"]')) {
      if (a.textContent && a.textContent.trim() === 'Watch Now') return a.parentElement;
    }
    return null;
  }

  function buildWrap() {
    const wrap = document.createElement('div');
    wrap.id = WRAP_ID;
    wrap.className = 'rn-dl-wrap';

    const main = document.createElement('button');
    main.id = MAIN_ID;
    main.type = 'button';
    main.className = 'rn-dl-main';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p1.setAttribute('d', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4');
    const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    p2.setAttribute('points', '7 10 12 15 17 10');
    const p3 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    p3.setAttribute('x1', '12');
    p3.setAttribute('x2', '12');
    p3.setAttribute('y1', '15');
    p3.setAttribute('y2', '3');
    svg.append(p1, p2, p3);

    const label = document.createElement('span');
    label.id = LABEL_ID;
    label.textContent = 'Download Series';
    main.append(svg, label);
    main.addEventListener('click', onMainClick);

    const lang = document.createElement('button');
    lang.id = LANG_ID;
    lang.type = 'button';
    lang.className = 'rn-dl-lang';
    lang.addEventListener('click', onLangClick);

    wrap.append(main, lang);
    return wrap;
  }

  function isRunning(job) {
    return !!job && (job.status === 'running' || job.status === 'stopping');
  }

  // Writing unchanged text still counts as a DOM mutation and would re-trigger the observer.
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function render() {
    const wrap = document.getElementById(WRAP_ID);
    if (!wrap) return;

    const main = document.getElementById(MAIN_ID);
    const label = document.getElementById(LABEL_ID);
    const langBtn = document.getElementById(LANG_ID);
    if (!main || !label || !langBtn) return;

    const slug = currentSlug();
    const job = local.job;
    const running = isRunning(job);
    const prefLang = normalizePref(local.pref).lang;

    setText(langBtn, prefLang.toUpperCase());
    langBtn.title = `Preferred audio: ${prefLang === 'dub' ? 'Dub' : 'Sub'} — click to switch`;
    langBtn.disabled = running || local.busy;

    if (local.busy) {
      main.disabled = true;
      setText(label, local.busyText || 'Reading episodes…');
      main.title = 'Reading the episode list';
      delete main.dataset.running;
      return;
    }

    if (running) {
      const total = Array.isArray(job.episodes) ? job.episodes.length : 0;
      const stopping = job.status === 'stopping';
      main.disabled = stopping;
      main.dataset.running = '1';
      if (stopping) {
        setText(label, 'Stopping…');
      } else if (slug && job.slug === slug) {
        const concurrency = Math.max(1, Number(job.concurrency) || 1);
        if (concurrency > 1) {
          const results = job.results || {};
          const completed = Object.values(results).filter(
            (r) => r && (r.status === 'done' || r.status === 'failed')
          ).length;
          const active = job.progress && typeof job.progress === 'object' ? Object.keys(job.progress).length : 0;
          const shown = Math.min(total, completed + active);
          setText(label, `Downloading ${shown}/${total}`);
        } else {
          const position = Math.min((Number(job.index) || 0) + 1, total);
          setText(label, `Downloading ${position}/${total}`);
        }
      } else {
        setText(label, 'Stop download');
      }
      main.title = stopping ? 'Stopping the download job' : 'Click to stop the download job';
      return;
    }

    delete main.dataset.running;
    main.disabled = false;
    setText(label, 'Download Series');
    main.title = 'Download every episode through FlixCloud';
  }

  function ensureMounted() {
    if (!local.loaded || !currentSlug()) return;
    const row = findRow();
    if (!row) return;

    let wrap = document.getElementById(WRAP_ID);
    if (!wrap) wrap = buildWrap();
    if (wrap.parentElement !== row) row.appendChild(wrap);
    render();
  }

  function scheduleEnsure() {
    if (local.ensureTimer) return;
    local.ensureTimer = setTimeout(() => {
      local.ensureTimer = null;
      ensureMounted();
    }, 120);
  }

  function showToast(text, isError) {
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      document.documentElement.appendChild(toast);
    }
    toast.textContent = text;
    toast.classList.toggle('rn-error', !!isError);
    toast.classList.add('rn-show');
    if (local.toastTimer) clearTimeout(local.toastTimer);
    local.toastTimer = setTimeout(() => {
      local.toastTimer = null;
      toast.classList.remove('rn-show');
    }, 4500);
  }

  function closeEpisodePicker() {
    const existing = document.getElementById(PICKER_ID);
    if (existing) existing.remove();
    if (local.pickerCleanup) {
      const cleanup = local.pickerCleanup;
      local.pickerCleanup = null;
      cleanup();
    }
  }

  function openEpisodePicker(data) {
    closeEpisodePicker();
    return new Promise((resolve) => {
      const episodes = data.episodes || [];
      let settled = false;
      const finish = (selected) => {
        if (settled) return;
        settled = true;
        closeEpisodePicker();
        resolve(selected);
      };

      const overlay = document.createElement('div');
      overlay.id = PICKER_ID;
      overlay.className = 'rn-dl-overlay';

      const dialog = document.createElement('div');
      dialog.className = 'rn-dl-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', 'Select episodes to download');

      const head = document.createElement('div');
      head.className = 'rn-dl-dialog-head';
      const title = document.createElement('h2');
      title.textContent = data.title ? `Select episodes · ${data.title}` : 'Select episodes';
      const subtitle = document.createElement('p');
      subtitle.textContent = 'Choose the episodes to download. All episodes are selected by default.';
      head.append(title, subtitle);

      const tools = document.createElement('div');
      tools.className = 'rn-dl-picker-tools';
      const count = document.createElement('span');
      count.className = 'rn-dl-picker-count';
      const selectAll = document.createElement('button');
      selectAll.type = 'button';
      selectAll.className = 'rn-dl-picker-link';
      selectAll.textContent = 'Select all';
      const selectNone = document.createElement('button');
      selectNone.type = 'button';
      selectNone.className = 'rn-dl-picker-link';
      selectNone.textContent = 'Clear all';
      tools.append(count, selectAll, selectNone);

      const list = document.createElement('div');
      list.className = 'rn-dl-picker-list';
      const boxes = [];
      for (const ep of episodes) {
        const item = document.createElement('label');
        item.className = 'rn-dl-picker-item';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = true;
        box.value = String(ep);
        box.dataset.episode = String(ep);
        const text = document.createElement('span');
        text.textContent = `Episode ${ep}`;
        item.append(box, text);
        list.appendChild(item);
        boxes.push(box);
      }

      const foot = document.createElement('div');
      foot.className = 'rn-dl-dialog-foot';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'rn-dl-picker-cancel';
      cancel.textContent = 'Cancel';
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = 'rn-dl-picker-confirm';

      const update = () => {
        const chosen = boxes.filter((b) => b.checked);
        count.textContent = `${chosen.length} of ${boxes.length} selected`;
        confirm.disabled = chosen.length === 0;
        confirm.textContent = chosen.length
          ? `Download ${chosen.length} episode${chosen.length === 1 ? '' : 's'}`
          : 'Download selected';
        selectAll.disabled = chosen.length === boxes.length;
        selectNone.disabled = chosen.length === 0;
      };

      for (const box of boxes) box.addEventListener('change', update);
      selectAll.addEventListener('click', () => {
        for (const box of boxes) box.checked = true;
        update();
      });
      selectNone.addEventListener('click', () => {
        for (const box of boxes) box.checked = false;
        update();
      });
      cancel.addEventListener('click', () => finish(null));
      confirm.addEventListener('click', () => {
        const selected = boxes.filter((b) => b.checked).map((b) => Number(b.value));
        finish(selected.length ? selected : null);
      });
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay) finish(null);
      });
      const onKey = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          finish(null);
        }
      };
      document.addEventListener('keydown', onKey, true);
      local.pickerCleanup = () => document.removeEventListener('keydown', onKey, true);

      foot.append(cancel, confirm);
      dialog.append(head, tools, list, foot);
      overlay.appendChild(dialog);
      (document.body || document.documentElement).appendChild(overlay);
      update();
      const first = boxes[0];
      if (first) {
        try { confirm.focus(); } catch { /* ignore */ }
      }
    });
  }

  async function loadEpisodes(slug) {
    const res = await fetch(`/watch/${encodeURIComponent(slug)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'text/html' },
    });
    if (!res.ok) throw new Error(`Could not read the episode list (HTTP ${res.status}).`);
    const html = await res.text();
    const pageHtml = document.documentElement.outerHTML || '';

    const anilistMatch = html.match(/anilist_id:(\d+)/) || pageHtml.match(/anilist_id:(\d+)/);
    const malMatch = html.match(/mal_id:(\d+)/) || pageHtml.match(/mal_id:(\d+)/);
    const totalMatch = html.match(/episodes_total:(\d+)/) || pageHtml.match(/episodes_total:(\d+)/);
    const total = totalMatch ? Number(totalMatch[1]) : 0;

    const nums = new Set();
    for (const match of html.matchAll(/episodeId:"ep-(\d+)"/g)) {
      const n = Number(match[1]);
      if (Number.isInteger(n) && n > 0) nums.add(n);
    }
    if (!nums.size) {
      for (const match of html.matchAll(/episode_number:(\d+)/g)) {
        const n = Number(match[1]);
        if (Number.isInteger(n) && n > 0) nums.add(n);
      }
    }
    if (!nums.size && total > 0) {
      for (let n = 1; n <= total; n += 1) nums.add(n);
    }

    const heading = document.querySelector('h1');
    const title = (heading && heading.textContent && heading.textContent.trim()) || slug;
    return {
      episodes: [...nums].sort((a, b) => a - b),
      title,
      anilistId: anilistMatch ? Number(anilistMatch[1]) : null,
      malId: malMatch ? Number(malMatch[1]) : null,
    };
  }

  async function onMainClick() {
    const job = local.job;
    if (isRunning(job)) {
      try {
        await chrome.runtime.sendMessage({ type: 'stop-job' });
      } catch (err) {
        showToast(errorText(err), true);
      }
      return;
    }
    if (local.busy) return;

    const slug = currentSlug();
    if (!slug) return;

    local.busy = true;
    local.busyText = 'Reading episodes…';
    render();
    try {
      const data = await loadEpisodes(slug);
      if (!data.episodes.length) throw new Error('No episodes found for this series.');
      local.busyText = 'Choose episodes…';
      render();
      const selected = await openEpisodePicker(data);
      if (!selected || !selected.length) return;
      local.busyText = 'Starting download…';
      render();
      const lang = local.pref && local.pref.lang === 'dub' ? 'dub' : 'sub';
      const resp = await chrome.runtime.sendMessage({
        type: 'start-job',
        payload: {
          slug,
          title: data.title,
          episodes: selected,
          lang,
          anilistId: data.anilistId,
          malId: data.malId,
        },
      });
      if (!resp || !resp.ok) {
        throw new Error(resp && resp.error ? resp.error : 'The download job could not start.');
      }
      const count = selected.length;
      const atOnce = normalizePref(local.pref).concurrency;
      const batch = atOnce > 1 ? `, ${Math.min(atOnce, count)} at once` : '';
      showToast(`Download job started — ${count} episode${count === 1 ? '' : 's'} queued${batch}.`, false);
    } catch (err) {
      showToast(errorText(err), true);
    } finally {
      closeEpisodePicker();
      local.busy = false;
      local.busyText = '';
      render();
    }
  }

  async function onLangClick() {
    if (local.busy || isRunning(local.job)) return;
    const pref = normalizePref(local.pref);
    const current = pref.lang;
    local.pref = { ...pref, lang: current === 'dub' ? 'sub' : 'dub' };
    render();
    try {
      await chrome.storage.local.set({ pref: local.pref });
    } catch (err) {
      showToast(errorText(err), true);
    }
  }

  async function loadState() {
    try {
      const stored = await chrome.storage.local.get(['job', 'pref']);
      local.job = stored.job || null;
      local.pref = normalizePref(stored.pref);
    } catch (err) {
      showToast(errorText(err), true);
    }
    local.loaded = true;
    ensureMounted();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.pref) {
      local.pref = normalizePref(changes.pref.newValue);
    }
    if (changes.job) {
      const prev = changes.job.oldValue || null;
      const next = changes.job.newValue || null;
      const wasRunning = isRunning(prev);
      const nowRunning = isRunning(next);
      if (wasRunning && !nowRunning && next && currentSlug()) {
        const results = Object.values(next.results || {});
        const done = results.filter((r) => r && r.status === 'done').length;
        const failed = results.filter((r) => r && r.status === 'failed').length;
        if (next.status === 'done') {
          showToast(
            `Download job finished — ${done} downloaded${failed ? `, ${failed} failed` : ''}.`,
            failed > 0
          );
        } else if (next.status === 'cancelled') {
          showToast('Download job stopped.', false);
        } else if (next.status === 'error') {
          showToast(`Download job failed${next.error ? `: ${next.error}` : ''}`, true);
        }
      }
      local.job = next;
    }
    scheduleEnsure();
  });

  const observer = new MutationObserver(scheduleEnsure);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('popstate', () => {
    closeEpisodePicker();
    scheduleEnsure();
  });

  loadState();
})();
