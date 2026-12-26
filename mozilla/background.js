// Context: Firefox MV3 event page, extension Re:ANIME Auto Download.
// Runs up to a chosen number of episodes at once: watch tab -> FlixCloud embed -> /d/ page -> Download File.
// Job state lives in chrome.storage.local so the popup and anime tab can read it.

const REANIME_ORIGIN = 'https://reanime.cz';
const FLIX_ORIGIN = 'https://flixcloud.cc';
const EPISODE_TIMEOUT_MS = 180000;
const EMBED_FALLBACK_MS = 18000;
const POPUP_GRACE_MS = 1500;
const KEEPALIVE_MS = 20000;
const CONCURRENCY_OPTIONS = [1, 6, 12, 24];
const DEFAULT_CONCURRENCY = 6;

let run = null;
let startLock = false;
let keepAliveTimer = null;
let saveChain = Promise.resolve();
let pendingSaveTimer = null;
let pendingSaveJob = null;
const runtimeByWatchTab = new Map();
const runtimeByDownloadTab = new Map();

function errorText(err) {
  if (!err) return 'Unknown error.';
  return err.message ? err.message : String(err);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeConcurrency(value) {
  const n = Number(value);
  return CONCURRENCY_OPTIONS.includes(n) ? n : DEFAULT_CONCURRENCY;
}

async function getJob() {
  const stored = await chrome.storage.local.get('job');
  return stored.job || null;
}

function saveJob(job) {
  const snapshot = JSON.parse(JSON.stringify(job));
  const next = saveChain.then(() => chrome.storage.local.set({ job: snapshot }));
  saveChain = next.catch(() => {});
  return next;
}

// Progress messages arrive several times a second per episode. Coalesce them so
// 24 parallel episodes do not hammer storage with a write on every tick.
function scheduleProgressSave(job) {
  pendingSaveJob = job;
  if (pendingSaveTimer) return;
  pendingSaveTimer = setTimeout(() => {
    pendingSaveTimer = null;
    const target = pendingSaveJob;
    pendingSaveJob = null;
    if (target && run && run.job === target) saveJob(target).catch(() => {});
  }, 250);
}

function cancelPendingSave() {
  if (pendingSaveTimer) {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = null;
  }
  pendingSaveJob = null;
}

async function closeTabSafe(tabId) {
  if (!tabId && tabId !== 0) return;
  try {
    await chrome.tabs.remove(tabId);
  } catch {
    // Already closed, or the window went away.
  }
}

function jobTabIds(job) {
  const ids = new Set();
  if (job && job.progress && typeof job.progress === 'object') {
    for (const entry of Object.values(job.progress)) {
      if (!entry || !Array.isArray(entry.tabIds)) continue;
      for (const id of entry.tabIds) ids.add(id);
    }
  }
  if (job && job.current && Array.isArray(job.current.tabIds)) {
    for (const id of job.current.tabIds) ids.add(id);
  }
  return [...ids];
}

async function recover() {
  try {
    const job = await getJob();
    if (job && (job.status === 'running' || job.status === 'stopping')) {
      // An event page start with a live-looking job means the old runner died.
      const ids = jobTabIds(job);
      for (const id of ids) await closeTabSafe(id);
      job.status = 'cancelled';
      job.current = null;
      job.progress = {};
      job.finishedAt = Date.now();
      job.error = 'The job was interrupted when the extension background restarted. Start it again from the anime page.';
      await saveJob(job);
    }
  } catch {
    // Storage unavailable at startup; nothing to recover.
  }
}

const ready = recover();

function startKeepAlive() {
  stopKeepAlive();
  keepAliveTimer = setInterval(() => {
    chrome.runtime.getPlatformInfo().catch(() => {});
  }, KEEPALIVE_MS);
}

function stopKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}


function failRuntime(rt, error) {
  if (!rt || rt.finished) return;
  rt.resolve({ status: 'failed', error });
}

function persistRuntime(rt) {
  const job = run && run.job;
  if (!job || job.id !== rt.jobId) return;
  const entry = job.progress && job.progress[rt.episode];
  if (entry) {
    entry.stage = rt.stage;
    entry.text = rt.text;
    entry.tabIds = rt.tabIds.slice();
  }
  saveJob(job).catch(() => {});
}

function updateRuntimeStage(rt, stage, text) {
  if (!rt || rt.finished) return;
  if (rt.stage === stage && rt.text === text) return;
  rt.stage = stage;
  rt.text = text;
  const job = run && run.job;
  if (!job || job.id !== rt.jobId) return;
  const entry = job.progress && job.progress[rt.episode];
  if (entry) {
    entry.stage = stage;
    entry.text = text;
  }
  scheduleProgressSave(job);
}

function parseFlixEmbed(link) {
  try {
    const url = new URL(link);
    if (url.hostname !== 'flixcloud.cc') return null;
    const match = url.pathname.match(/^\/e\/([^/]+)/);
    if (!match) return null;
    return { aid: decodeURIComponent(match[1]), v: url.searchParams.get('v') || '2' };
  } catch {
    return null;
  }
}

async function flixFromApi(job, episode) {
  if (!job.anilistId) return null;
  try {
    const url = new URL(`${REANIME_ORIGIN}/api/flix/${job.anilistId}/${episode}`);
    if (job.malId) url.searchParams.set('mal', String(job.malId));
    const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json();
    const servers = Array.isArray(data && data.servers) ? data.servers : [];
    if (!servers.length) return null;

    const parsed = servers
      .map((server) => ({ server, info: parseFlixEmbed(server.dataLink) }))
      .filter((entry) => entry.info);
    if (!parsed.length) return null;

    const lang = job.lang === 'dub' ? 'dub' : 'sub';
    const byType = parsed.filter((entry) => String(entry.server.dataType || '').toLowerCase() === lang);
    const pool = byType.length ? byType : parsed.filter((entry) => String(entry.server.dataType || '').toLowerCase() === 'sub');
    const candidates = pool.length ? pool : parsed;
    const preferred =
      candidates.find((entry) => /hd[- ]?2/i.test(entry.server.serverName || '')) ||
      candidates.find((entry) => !/h[- ]?sub/i.test(entry.server.serverName || '')) ||
      candidates[0];
    return preferred ? preferred.info : null;
  } catch {
    return null;
  }
}

function claimPopupTab(rt, tab) {
  if (!rt || rt.finished || rt.cancelled || rt.downloadTabId) return;
  if (rt.popupTimer) {
    clearTimeout(rt.popupTimer);
    rt.popupTimer = null;
  }
  rt.awaitingPopup = false;
  rt.downloadTabId = tab.id;
  rt.tabIds.push(tab.id);
  if (rt.ctx) rt.ctx.tabIds.add(tab.id);
  runtimeByDownloadTab.set(tab.id, rt);

  if (rt.watchTabId) {
    runtimeByWatchTab.delete(rt.watchTabId);
    closeTabSafe(rt.watchTabId);
  }
  rt.stage = 'download-page';
  rt.text = 'Opening the FlixCloud download page';
  persistRuntime(rt);
}

async function openDownloadTab(rt) {
  if (!rt || rt.finished || rt.cancelled || rt.downloadTabId || !rt.aid) return;
  rt.awaitingPopup = false;
  if (rt.popupTimer) {
    clearTimeout(rt.popupTimer);
    rt.popupTimer = null;
  }

  const url = `${FLIX_ORIGIN}/d/${encodeURIComponent(rt.aid)}?v=${encodeURIComponent(rt.v || '2')}`;
  if (rt.watchTabId) {
    runtimeByWatchTab.delete(rt.watchTabId);
    closeTabSafe(rt.watchTabId);
  }

  try {
    const tab = await chrome.tabs.create({ url, active: false });
    if (rt.finished || rt.cancelled || rt.downloadTabId) {
      await closeTabSafe(tab.id);
      return;
    }
    rt.downloadTabId = tab.id;
    rt.tabIds.push(tab.id);
    if (rt.ctx) rt.ctx.tabIds.add(tab.id);
    runtimeByDownloadTab.set(tab.id, rt);
    rt.stage = 'download-page';
    rt.text = 'Opening the FlixCloud download page';
    persistRuntime(rt);
  } catch (err) {
    failRuntime(rt, `Could not open the FlixCloud download page: ${errorText(err)}`);
  }
}

async function handleEmbedReady(message, sender) {
  const tabId = sender.tab && sender.tab.id;
  const rt = tabId !== undefined ? runtimeByWatchTab.get(tabId) : null;
  if (!rt || rt.finished || rt.embedHandled) {
    return { ok: true, managed: !!rt, click: false };
  }

  rt.embedHandled = true;
  rt.aid = String(message.aid || '');
  rt.v = String(message.v || '2');
  if (rt.embedFallbackTimer) {
    clearTimeout(rt.embedFallbackTimer);
    rt.embedFallbackTimer = null;
  }
  if (!rt.aid) {
    failRuntime(rt, 'The FlixCloud player did not expose a file id.');
    return { ok: true, managed: true, click: false };
  }

  updateRuntimeStage(rt, 'player', 'Pressing the player download button');

  const job = run && run.job;
  const parallel = !!job && normalizeConcurrency(job.concurrency) > 1;
  if (message.hasControl && !parallel) {
    rt.awaitingPopup = true;
    rt.popupTimer = setTimeout(() => {
      rt.popupTimer = null;
      if (rt.finished || rt.cancelled || rt.downloadTabId) return;
      rt.awaitingPopup = false;
      openDownloadTab(rt);
    }, POPUP_GRACE_MS);
    return { ok: true, managed: true, click: true };
  }

  openDownloadTab(rt);
  return { ok: true, managed: true, click: false };
}

function handleDownloadHello(sender) {
  const tabId = sender.tab && sender.tab.id;
  const rt = tabId !== undefined ? runtimeByDownloadTab.get(tabId) : null;
  if (!rt || rt.finished || rt.cancelled) return { managed: false };
  updateRuntimeStage(rt, 'download-page', 'Loading the FlixCloud page');
  return { managed: true };
}

function handleDownloadProgress(message, sender) {
  const tabId = sender.tab && sender.tab.id;
  const rt = tabId !== undefined ? runtimeByDownloadTab.get(tabId) : null;
  if (!rt || rt.finished) return { ok: false };
  updateRuntimeStage(rt, message.stage || rt.stage || 'waiting', message.text || rt.text || 'Working…');
  if (message.needsUser && rt.downloadTabId && !rt.broughtToFront) {
    rt.broughtToFront = true;
    chrome.tabs.update(rt.downloadTabId, { active: true }).catch(() => {});
  }
  return { ok: true };
}

function isAllowedDownloadUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return false;
    if (!/(^|\.)(flixcloud\.cc|spacedl\.top)$/i.test(url.hostname)) return false;
    return /\/download\//i.test(url.pathname) || /(^|\.)spacedl\.top$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function sanitizeDownloadFilename(name) {
  if (typeof name !== 'string') return '';
  let clean = name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  clean = clean.replace(/^\.+/, '').replace(/\.+$/, '').trim();
  if (!clean) return '';
  if (clean.length > 180) {
    const dot = clean.lastIndexOf('.');
    const ext = dot > 0 && clean.length - dot <= 8 ? clean.slice(dot) : '';
    clean = clean.slice(0, 180 - ext.length) + ext;
  }
  return clean;
}

async function waitForDownloadStart(downloadId) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    let item = null;
    try {
      [item] = await chrome.downloads.search({ id: downloadId });
    } catch {
      item = null;
    }
    if (item) {
      if (item.state === 'interrupted') {
        return { ok: false, error: item.error || 'The browser interrupted the download.' };
      }
      if (item.state === 'in_progress' || item.state === 'complete') {
        await sleep(800);
        let again = null;
        try {
          [again] = await chrome.downloads.search({ id: downloadId });
        } catch {
          again = null;
        }
        if (again && again.state === 'interrupted') {
          return { ok: false, error: again.error || 'The browser interrupted the download.' };
        }
        return { ok: true };
      }
    }
    await sleep(150);
  }
  return { ok: false, error: 'The browser did not start the download in time.' };
}

async function handleDownloadUrl(message, sender) {
  const tabId = sender.tab && sender.tab.id;
  const rt = tabId !== undefined ? runtimeByDownloadTab.get(tabId) : null;
  if (!rt || rt.finished || rt.cancelled) {
    return { ok: false, error: 'This FlixCloud tab is not part of the job.' };
  }
  const url = message && message.url;
  if (typeof url !== 'string' || !isAllowedDownloadUrl(url)) {
    return { ok: false, error: 'FlixCloud returned an unexpected download URL.' };
  }
  const filename = sanitizeDownloadFilename(message && message.filename);
  updateRuntimeStage(rt, 'starting', 'Starting the browser download');
  try {
    const downloadId = await chrome.downloads.download({
      url,
      ...(filename ? { filename } : {}),
      saveAs: false,
      conflictAction: 'uniquify',
    });
    if (typeof downloadId !== 'number') throw new Error('The browser did not return a download id.');
    const started = await waitForDownloadStart(downloadId);
    if (!started.ok) throw new Error(started.error);
    rt.downloadId = downloadId;
    updateRuntimeStage(rt, 'starting', 'Browser download started');
    return { ok: true, downloadId };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

function handleDownloadFinished(sender, result) {
  const tabId = sender.tab && sender.tab.id;
  const rt = tabId !== undefined ? runtimeByDownloadTab.get(tabId) : null;
  if (!rt || rt.finished) return { ok: false };
  if (rt.downloadTabId) runtimeByDownloadTab.delete(rt.downloadTabId);
  rt.resolve(result);
  return { ok: true };
}

async function startJob(payload) {
  if (run || startLock) return { ok: false, error: 'A download job is already running.' };
  startLock = true;
  try {
    if (!payload || typeof payload.slug !== 'string' || !payload.slug) {
      return { ok: false, error: 'Missing anime slug.' };
    }
    const previous = await getJob();
    if (run || (previous && (previous.status === 'running' || previous.status === 'stopping'))) {
      return { ok: false, error: 'A download job is already running.' };
    }

    const episodes = [...new Set((Array.isArray(payload.episodes) ? payload.episodes : []).map(Number))]
      .filter((n) => Number.isInteger(n) && n > 0)
      .sort((a, b) => a - b);
    if (!episodes.length) return { ok: false, error: 'No episodes to download.' };

    const stored = await chrome.storage.local.get('pref');
    const pref = stored && stored.pref ? stored.pref : {};
    const requested = payload.concurrency !== undefined ? payload.concurrency : pref.concurrency;
    const concurrency = normalizeConcurrency(requested);

    const job = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: 'running',
      slug: payload.slug,
      title: payload.title || payload.slug,
      lang: payload.lang === 'dub' ? 'dub' : 'sub',
      episodes,
      concurrency,
      index: 0,
      results: {},
      progress: {},
      current: null,
      anilistId: payload.anilistId ? Number(payload.anilistId) : null,
      malId: payload.malId ? Number(payload.malId) : null,
      startedAt: Date.now(),
      finishedAt: null,
      error: null,
    };

    const ctx = { job, cancelled: false, runtimes: new Set(), tabIds: new Set() };
    run = ctx;
    await saveJob(job);
    startKeepAlive();

    runJobLoop(ctx).catch((err) => {
      job.error = errorText(err);
      ctx.cancelled = true;
      for (const rt of [...ctx.runtimes]) {
        if (!rt.finished) rt.resolve({ status: 'failed', error: job.error });
      }
    });

    return { ok: true, jobId: job.id };
  } finally {
    startLock = false;
  }
}

async function stopJob() {
  if (run) {
    if (run.job.status !== 'running') return { ok: true };
    run.cancelled = true;
    run.job.status = 'stopping';
    await saveJob(run.job);
    for (const rt of [...run.runtimes]) {
      if (!rt.finished) {
        rt.cancelled = true;
        rt.resolve({ status: 'cancelled' });
      }
    }
    return { ok: true };
  }

  const job = await getJob();
  if (!job || (job.status !== 'running' && job.status !== 'stopping')) {
    return { ok: true };
  }
  job.status = 'stopping';
  await saveJob(job);

  const ids = jobTabIds(job);
  for (const id of ids) await closeTabSafe(id);
  job.status = 'cancelled';
  job.progress = {};
  job.current = null;
  job.finishedAt = Date.now();
  await saveJob(job);
  return { ok: true };
}

async function handleMessage(message, sender) {
  await ready;
  const type = message && message.type;
  switch (type) {
    case 'start-job':
      return startJob(message.payload);
    case 'stop-job':
      return stopJob();
    case 'embed-ready':
      return handleEmbedReady(message, sender);
    case 'download-hello':
      return handleDownloadHello(sender);
    case 'download-progress':
      return handleDownloadProgress(message, sender);
    case 'download-url':
      return handleDownloadUrl(message, sender);
    case 'download-done':
      return handleDownloadFinished(sender, { status: 'done' });
    case 'download-failed':
      return handleDownloadFinished(sender, {
        status: 'failed',
        error: message.error || 'FlixCloud download failed.',
      });
    case 'keepalive':
      return { ok: true, running: !!(run && !run.cancelled) };
    default:
      return { ok: false, error: 'Unknown message type.' };
  }
}

async function cleanupRuntime(rt) {
  if (!rt) return;
  if (rt.popupTimer) {
    clearTimeout(rt.popupTimer);
    rt.popupTimer = null;
  }
  if (rt.embedFallbackTimer) {
    clearTimeout(rt.embedFallbackTimer);
    rt.embedFallbackTimer = null;
  }
  if (rt.timeoutTimer) {
    clearTimeout(rt.timeoutTimer);
    rt.timeoutTimer = null;
  }
  const ids = new Set(rt.tabIds);
  if (rt.watchTabId !== null && rt.watchTabId !== undefined) {
    ids.add(rt.watchTabId);
    runtimeByWatchTab.delete(rt.watchTabId);
  }
  if (rt.downloadTabId !== null && rt.downloadTabId !== undefined) {
    ids.add(rt.downloadTabId);
    runtimeByDownloadTab.delete(rt.downloadTabId);
  }
  rt.watchTabId = null;
  rt.downloadTabId = null;
  rt.tabIds = [];
  await Promise.all([...ids].map((id) => closeTabSafe(id)));
}

async function runEpisode(ctx, episode) {
  const job = ctx.job;
  const rt = {
    ctx,
    jobId: job.id,
    episode,
    watchTabId: null,
    downloadTabId: null,
    aid: null,
    v: null,
    embedHandled: false,
    awaitingPopup: false,
    popupTimer: null,
    embedFallbackTimer: null,
    timeoutTimer: null,
    broughtToFront: false,
    finished: false,
    cancelled: false,
    stage: 'opening',
    text: 'Finding the FlixCloud source',
    tabIds: [],
    resolve: null,
  };
  rt.promise = new Promise((resolve) => {
    rt.resolve = (result) => {
      if (rt.finished) return;
      rt.finished = true;
      resolve(result);
    };
  });

  ctx.runtimes.add(rt);
  if (!job.progress || typeof job.progress !== 'object') job.progress = {};
  job.progress[episode] = {
    episode,
    stage: 'opening',
    text: 'Finding the FlixCloud source',
    tabIds: [],
  };
  await saveJob(job);

  if (ctx.cancelled) {
    rt.resolve({ status: 'cancelled' });
  } else {
    rt.timeoutTimer = setTimeout(() => {
      failRuntime(rt, `Episode ${episode} timed out.`);
    }, EPISODE_TIMEOUT_MS);

    updateRuntimeStage(rt, 'opening', 'Finding the FlixCloud source');
    const direct = await flixFromApi(job, episode);
    if (rt.finished || rt.cancelled) {
      // Cancelled while looking up the FlixCloud source.
    } else if (direct) {
      rt.embedHandled = true;
      rt.aid = direct.aid;
      rt.v = direct.v;
      await openDownloadTab(rt);
    } else {
      updateRuntimeStage(rt, 'opening', 'Opening the watch tab');
      rt.embedFallbackTimer = setTimeout(async () => {
        rt.embedFallbackTimer = null;
        if (rt.finished || rt.cancelled || rt.embedHandled) return;
        const fallback = await flixFromApi(job, episode);
        if (rt.finished || rt.cancelled || rt.embedHandled) return;
        if (!fallback) {
          failRuntime(rt, `No FlixCloud source was found for episode ${episode}.`);
          return;
        }
        rt.embedHandled = true;
        rt.aid = fallback.aid;
        rt.v = fallback.v;
        await openDownloadTab(rt);
      }, EMBED_FALLBACK_MS);

      try {
        const url = `${REANIME_ORIGIN}/watch/${encodeURIComponent(job.slug)}?ep=${episode}&lang=${encodeURIComponent(job.lang || 'sub')}`;
        const tab = await chrome.tabs.create({ url, active: false });
        ctx.tabIds.add(tab.id);
        if (rt.finished || rt.cancelled) {
          await closeTabSafe(tab.id);
        } else {
          rt.watchTabId = tab.id;
          rt.tabIds.push(tab.id);
          runtimeByWatchTab.set(tab.id, rt);
          persistRuntime(rt);
        }
      } catch (err) {
        failRuntime(rt, `Could not open the watch tab for episode ${episode}: ${errorText(err)}`);
      }
    }
  }

  const result = await rt.promise;
  await cleanupRuntime(rt);
  ctx.runtimes.delete(rt);
  return result;
}

async function runJobLoop(ctx) {
  const job = ctx.job;
  let firstError = null;
  try {
    const total = job.episodes.length;
    const concurrency = Math.max(1, Math.min(normalizeConcurrency(job.concurrency), total));
    let nextIndex = 0;

    const worker = async () => {
      while (!ctx.cancelled) {
        const index = nextIndex;
        if (index >= total) return;
        nextIndex += 1;
        const episode = job.episodes[index];
        try {
          const result = await runEpisode(ctx, episode);
          if (result && (result.status === 'done' || result.status === 'failed')) {
            job.results[episode] = result;
          }
        } catch (err) {
          if (!firstError) firstError = err;
          job.error = errorText(firstError);
          ctx.cancelled = true;
          for (const rt of [...ctx.runtimes]) {
            if (!rt.finished) rt.resolve({ status: 'failed', error: job.error });
          }
        }
        if (job.progress) delete job.progress[episode];
        job.index = Math.min(total, Object.keys(job.results).length);
        await saveJob(job);
      }
    };

    const workers = [];
    for (let i = 0; i < concurrency; i += 1) workers.push(worker());
    await Promise.all(workers);
  } catch (err) {
    if (!firstError) firstError = err;
    job.error = errorText(firstError);
    ctx.cancelled = true;
    for (const rt of [...ctx.runtimes]) {
      if (!rt.finished) rt.resolve({ status: 'failed', error: job.error });
    }
  } finally {
    cancelPendingSave();
    for (const rt of [...ctx.runtimes]) await cleanupRuntime(rt);
    ctx.runtimes.clear();
    for (const id of ctx.tabIds) await closeTabSafe(id);
    job.status = job.error ? 'error' : ctx.cancelled ? 'cancelled' : 'done';
    job.progress = {};
    job.current = null;
    job.finishedAt = Date.now();
    await saveJob(job);
    stopKeepAlive();
    if (run === ctx) run = null;
  }
}

chrome.tabs.onCreated.addListener((tab) => {
  if (!run || run.cancelled) return;
  const url = tab.pendingUrl || tab.url || '';
  const match = /^https:\/\/flixcloud\.cc\/d\/([^/?#]+)/.exec(url);
  const fromFlixUrl = !!match;
  const aid = match ? decodeURIComponent(match[1]) : null;
  const candidates = [...run.runtimes].filter(
    (rt) => rt && !rt.finished && !rt.cancelled && !rt.downloadTabId && rt.awaitingPopup
  );
  if (!candidates.length) return;

  let target = null;
  if (tab.openerTabId !== undefined) {
    target = candidates.find((rt) => rt.watchTabId && tab.openerTabId === rt.watchTabId) || null;
  }
  if (!target && fromFlixUrl && aid) {
    target = candidates.find((rt) => rt.aid && rt.aid === aid) || null;
  }
  if (!target && fromFlixUrl && candidates.length === 1) target = candidates[0];
  if (target) claimPopupTab(target, tab);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const watchRuntime = runtimeByWatchTab.get(tabId);
  if (watchRuntime) {
    runtimeByWatchTab.delete(tabId);
    watchRuntime.watchTabId = null;
    if (!watchRuntime.finished && !watchRuntime.embedHandled) {
      failRuntime(watchRuntime, 'The episode tab was closed before the player loaded.');
    }
  }
  const downloadRuntime = runtimeByDownloadTab.get(tabId);
  if (downloadRuntime) {
    runtimeByDownloadTab.delete(tabId);
    downloadRuntime.downloadTabId = null;
    if (!downloadRuntime.finished) {
      failRuntime(downloadRuntime, 'The FlixCloud download tab was closed before the download started.');
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse, (err) => {
    sendResponse({ ok: false, error: errorText(err) });
  });
  return true;
});
