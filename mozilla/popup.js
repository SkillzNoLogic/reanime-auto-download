// Context: Firefox MV3 extension popup, reads job/pref from chrome.storage.local.

(() => {
  const CONCURRENCY_OPTIONS = [1, 6, 12, 24];
  const DEFAULT_CONCURRENCY = 6;
  const state = { job: null, pref: { lang: 'sub', concurrency: DEFAULT_CONCURRENCY } };

  const el = {
    langSub: document.getElementById('lang-sub'),
    langDub: document.getElementById('lang-dub'),
    dot: document.getElementById('status-dot'),
    title: document.getElementById('status-title'),
    text: document.getElementById('status-text'),
    progress: document.getElementById('progress'),
    progressFill: document.getElementById('progress-fill'),
    chips: document.getElementById('chips'),
    concurrency: Array.from(document.querySelectorAll('#concurrency [data-concurrency]')),
    stop: document.getElementById('stop'),
  };

  function isRunning(job) {
    return !!job && (job.status === 'running' || job.status === 'stopping');
  }

  function normalizeConcurrency(value) {
    const n = Number(value);
    return CONCURRENCY_OPTIONS.includes(n) ? n : DEFAULT_CONCURRENCY;
  }

  function normalizedPref(pref) {
    const base = pref && typeof pref === 'object' ? pref : {};
    return {
      ...base,
      lang: base.lang === 'dub' ? 'dub' : 'sub',
      concurrency: normalizeConcurrency(base.concurrency),
    };
  }

  function countResults(job) {
    const results = Object.values((job && job.results) || {});
    return {
      done: results.filter((r) => r && r.status === 'done').length,
      failed: results.filter((r) => r && r.status === 'failed').length,
      finished: results.filter((r) => r && (r.status === 'done' || r.status === 'failed')).length,
    };
  }

  function renderChips(job, running) {
    const fragment = document.createDocumentFragment();
    const episodes = Array.isArray(job.episodes) ? job.episodes : [];
    const results = job.results || {};
    const progress = running && job.progress && typeof job.progress === 'object' ? job.progress : {};

    for (const episode of episodes) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = String(episode);
      const result = results[episode];
      if (result && result.status === 'done') {
        chip.classList.add('done');
        chip.textContent = `${episode} ✓`;
        chip.title = `Episode ${episode} — downloaded`;
      } else if (result && result.status === 'failed') {
        chip.classList.add('failed');
        chip.textContent = `${episode} ✕`;
        chip.title = `Episode ${episode} — failed: ${result.error || 'unknown error'}`;
      } else if (progress[episode]) {
        chip.classList.add('current');
        const detail = progress[episode].text || progress[episode].stage || 'in progress';
        chip.title = `Episode ${episode} — ${detail}`;
      } else {
        chip.title = `Episode ${episode} — pending`;
      }
      fragment.appendChild(chip);
    }
    el.chips.replaceChildren(fragment);
  }

  function render() {
    const job = state.job;
    const running = isRunning(job);
    const pref = normalizedPref(state.pref);

    el.langSub.classList.toggle('is-active', pref.lang === 'sub');
    el.langDub.classList.toggle('is-active', pref.lang === 'dub');
    el.langSub.setAttribute('aria-pressed', pref.lang === 'sub' ? 'true' : 'false');
    el.langDub.setAttribute('aria-pressed', pref.lang === 'dub' ? 'true' : 'false');
    el.langSub.disabled = running;
    el.langDub.disabled = running;
    for (const button of el.concurrency) {
      const value = Number(button.dataset.concurrency);
      const active = value === pref.concurrency;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.disabled = running;
    }

    if (!job) {
      el.dot.className = 'dot';
      el.title.textContent = 'No job running';
      el.text.textContent = 'Open an anime on reanime.cz and press Download Series next to the Watch Now row.';
      el.progress.hidden = true;
      el.chips.replaceChildren();
      el.stop.hidden = true;
      return;
    }

    const total = Array.isArray(job.episodes) ? job.episodes.length : 0;
    const counts = countResults(job);
    const completed = counts.done + counts.failed;

    el.title.textContent = job.title || job.slug || 'Download job';

    let dotClass = 'dot';
    if (running) dotClass += job.status === 'stopping' ? ' stopping' : ' running';
    else if (job.status === 'done') dotClass += ' done';
    else if (job.status === 'error') dotClass += ' error';
    el.dot.className = dotClass;

    let text;
    if (running) {
      const progress = job.progress && typeof job.progress === 'object' ? job.progress : {};
      const active = Object.values(progress)
        .filter((entry) => entry && Number.isFinite(Number(entry.episode)))
        .sort((a, b) => Number(a.episode) - Number(b.episode));
      const atOnce = normalizeConcurrency(job.concurrency);
      if (job.status === 'stopping') {
        text = 'Stopping and closing tabs…';
      } else if (active.length) {
        const lead = active[0];
        const detail = lead.text || lead.stage || 'Working…';
        const extra = active.length > 1 ? ` (+${active.length - 1} more)` : '';
        text = `${active.length} of ${atOnce} at once · ${completed}/${total} finished · Ep ${lead.episode}: ${detail}${extra}`;
      } else {
        text = `Starting · ${total} episode${total === 1 ? '' : 's'} queued · ${atOnce} at once`;
      }
    } else if (job.status === 'done') {
      text = `${counts.done} downloaded${counts.failed ? `, ${counts.failed} failed` : ''}. All job tabs are closed.`;
    } else if (job.status === 'cancelled') {
      const remaining = Math.max(0, total - completed);
      text = `Stopped · ${counts.done} downloaded${counts.failed ? `, ${counts.failed} failed` : ''} · ${remaining} not finished.`;
      if (job.error) text += ` ${job.error}`;
    } else if (job.status === 'error') {
      text = job.error ? `Job failed: ${job.error}` : 'Job failed.';
    } else {
      text = `${counts.done} downloaded${counts.failed ? `, ${counts.failed} failed` : ''}.`;
    }
    el.text.textContent = text;

    el.progress.hidden = false;
    el.progressFill.style.width = `${total ? Math.round((completed / total) * 100) : 0}%`;

    renderChips(job, running);

    el.stop.hidden = !running;
    el.stop.disabled = job.status === 'stopping';
    el.stop.textContent = job.status === 'stopping' ? 'Stopping…' : 'Stop job';
  }

  async function load() {
    try {
      const stored = await chrome.storage.local.get(['job', 'pref']);
      state.job = stored.job || null;
      state.pref = normalizedPref(stored.pref);
    } catch {
      state.job = null;
      state.pref = normalizedPref(null);
    }
    render();
  }

  async function setLang(lang) {
    if (isRunning(state.job)) return;
    state.pref = normalizedPref({ ...(state.pref || {}), lang });
    render();
    try {
      await chrome.storage.local.set({ pref: state.pref });
    } catch {
      // Popup closes; storage stays with the previous preference.
    }
  }

  async function setConcurrency(value) {
    if (isRunning(state.job)) return;
    state.pref = normalizedPref({ ...(state.pref || {}), concurrency: value });
    render();
    try {
      await chrome.storage.local.set({ pref: state.pref });
    } catch {
      // Popup closes; storage stays with the previous preference.
    }
  }

  el.langSub.addEventListener('click', () => setLang('sub'));
  el.langDub.addEventListener('click', () => setLang('dub'));
  for (const button of el.concurrency) {
    button.addEventListener('click', () => setConcurrency(Number(button.dataset.concurrency)));
  }

  el.stop.addEventListener('click', async () => {
    if (!isRunning(state.job)) return;
    el.stop.disabled = true;
    el.stop.textContent = 'Stopping…';
    try {
      await chrome.runtime.sendMessage({ type: 'stop-job' });
    } catch {
      // Background is restarting; storage will reflect the recovered state.
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.job) state.job = changes.job.newValue || null;
    if (changes.pref) state.pref = normalizedPref(changes.pref.newValue);
    render();
  });

  load();
})();
