// Context: flixcloud.cc /d/ page and the Cloudflare Turnstile iframe,
// MAIN-world content script at document_start. Keeps countdowns, animation frames
// and Turnstile verification progressing while the tab is in the background.

(() => {
  // The manifest can only match Cloudflare's frame on every site, so leave it alone
  // unless FlixCloud is the page embedding it.
  function onFlixCloud() {
    const flix = 'https://flixcloud.cc';
    if (location.origin === flix) return true;
    const ancestors = location.ancestorOrigins;
    if (ancestors) return Array.from(ancestors).includes(flix);
    try {
      return new URL(document.referrer).origin === flix;
    } catch {
      return false;
    }
  }
  if (!onFlixCloud()) return;

  try {
    const forceGet = (target, prop, value) => {
      try {
        Object.defineProperty(target, prop, {
          configurable: true,
          enumerable: true,
          get: () => value,
        });
      } catch {
        // Some engines make this property non-configurable; try the other target.
      }
    };

    // Page Visibility API: the page always believes its tab is visible.
    for (const target of [Document.prototype, document]) {
      forceGet(target, 'hidden', false);
      forceGet(target, 'visibilityState', 'visible');
      forceGet(target, 'webkitHidden', false);
      forceGet(target, 'webkitVisibilityState', 'visible');
      forceGet(target, 'mozHidden', false);
      forceGet(target, 'mozVisibilityState', 'visible');
    }

    try {
      document.hasFocus = () => true;
    } catch {
      // Ignore if hasFocus is read-only.
    }

    // Do not let page listeners pause the countdown when the tab is backgrounded.
    try {
      const nativeAddEventListener = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (type, listener, options) {
        if (type === 'visibilitychange' || type === 'webkitvisibilitychange') return;
        return nativeAddEventListener.call(this, type, listener, options);
      };
      const noop = () => {};
      for (const target of [Document.prototype, document]) {
        try {
          Object.defineProperty(target, 'onvisibilitychange', {
            configurable: true,
            get: () => null,
            set: noop,
          });
        } catch {
          // Ignore.
        }
      }
    } catch {
      // Ignore.
    }

    // FlixCloud's download gate runs a 12-tick client-side countdown on a 1s
    // setInterval. When our content script marks the page during the click that
    // starts it, drain those ticks in microtasks so the countdown is effectively
    // instant (0s). The fake interval id still works with clearInterval, and no
    // timers created after the click are touched.
    const scheduleMicrotask = typeof queueMicrotask === 'function'
      ? queueMicrotask
      : (fn) => Promise.resolve().then(fn);
    const nativeSetInterval = typeof window.setInterval === 'function'
      ? window.setInterval.bind(window)
      : null;
    const nativeClearInterval = typeof window.clearInterval === 'function'
      ? window.clearInterval.bind(window)
      : null;
    const fastIntervals = new Map();
    let nextFastIntervalId = -1;
    if (nativeSetInterval) {
      window.setInterval = function (callback, delay, ...args) {
        try {
          const skip =
            document.documentElement &&
            document.documentElement.hasAttribute('data-rn-skip-timers');
          const ms = Number(delay);
          if (skip && typeof callback === 'function' && Number.isFinite(ms) && ms >= 500 && ms <= 5000) {
            const id = nextFastIntervalId;
            nextFastIntervalId -= 1;
            let stopped = false;
            fastIntervals.set(id, () => {
              stopped = true;
            });
            let ticks = 0;
            const tick = () => {
              if (stopped) return;
              ticks += 1;
              try {
                callback(...args);
              } catch {
                // Page callback errors are the page's concern.
              }
              if (stopped) return;
              if (ticks >= 500) {
                fastIntervals.delete(id);
                return;
              }
              scheduleMicrotask(tick);
            };
            scheduleMicrotask(tick);
            return id;
          }
        } catch {
          // Fall back to the page's original interval delay.
        }
        return nativeSetInterval(callback, delay, ...args);
      };
      window.clearInterval = function (id) {
        if (fastIntervals.has(id)) {
          const stop = fastIntervals.get(id);
          fastIntervals.delete(id);
          stop();
          return;
        }
        if (nativeClearInterval) nativeClearInterval(id);
      };
    }




    // requestAnimationFrame stops in background tabs. Timer-backed animation frames
    // keep countdowns driven by animation frames advancing while the tab is hidden.
    const pendingTimers = new Map();
    let nextFrameId = 1;

    window.requestAnimationFrame = function (callback) {
      if (typeof callback !== 'function') return 0;
      const id = nextFrameId++;
      const timer = setTimeout(() => {
        pendingTimers.delete(id);
        try {
          callback(performance.now());
        } catch {
          // Page callback errors are the page's concern.
        }
      }, 16);
      pendingTimers.set(id, timer);
      return id;
    };

    window.cancelAnimationFrame = function (id) {
      if (pendingTimers.has(id)) {
        clearTimeout(pendingTimers.get(id));
        pendingTimers.delete(id);
      }
    };
  } catch {
    // Never break the page.
  }
})();
