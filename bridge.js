(() => {
  if (globalThis.__YTQualityLockBridge) return;
  globalThis.__YTQualityLockBridge = true;

  const channel = 'YT_QUALITY_LOCK_V1';
  let settings = {};
  let status = null;
  let disposed = false;
  const removers = [];
  const pendingStatusResolvers = [];

  function stop() {
    if (disposed) return;
    disposed = true;
    for (const resolve of pendingStatusResolvers.splice(0)) {
      try { resolve(status); } catch {}
    }
    for (const remove of removers.splice(0)) {
      try { remove(); } catch {}
    }
  }

  function alive() {
    if (disposed) return false;
    try {
      if (!chrome.runtime.id) {
        stop();
        return false;
      }
      return true;
    } catch {
      stop();
      return false;
    }
  }

  function failed(error) {
    // Other errors (for example a worker waking up) must not permanently disable the bridge.
    if (/extension context invalidated|context.*invalidated/i.test(String(error?.message || error))) stop();
  }

  function send(force = false) {
    if (alive()) window.postMessage({ channel, type: 'settings', data: settings, force }, location.origin);
  }

  function requestStatus() {
    if (alive()) window.postMessage({ channel, type: 'status-request' }, location.origin);
  }

  async function load(force = false) {
    if (!alive()) return;
    try {
      const saved = await chrome.storage.local.get('settings');
      if (!alive()) return;
      settings = saved.settings || {};
      send(force);
    } catch (error) {
      failed(error);
    }
  }

  async function report() {
    if (!alive()) return;
    // An invalid extension context can throw before sendMessage returns a Promise.
    try {
      await chrome.runtime.sendMessage({ type: 'quality-report', status });
    } catch (error) {
      failed(error);
    }
  }

  function onStorage(changes, area) {
    if (!alive() || area !== 'local') return;
    if (changes.settings) {
      settings = changes.settings.newValue || {};
      send();
      void report();
    }
    if (changes.uiLanguage) {
      void report();
    }
  }

  function onWindowMessage(e) {
    if (e.source !== window || e.origin !== location.origin || e.data?.channel !== channel || !alive()) return;
    if (e.data.type === 'ready') send();
    if (e.data.type === 'status' && e.data.data && typeof e.data.data === 'object') {
      const d = e.data.data;
      status = {};
      for (const k of ['state', 'reason', 'current', 'currentLabel', 'premium', 'target', 'profile']) {
        status[k] = String(d[k] || '').slice(0, k === 'reason' ? 300 : 100);
      }
      status.levels = Array.isArray(d.levels) ? d.levels.filter(x => typeof x === 'string').slice(0, 20) : [];
      for (const k of ['width', 'height', 'fps']) {
        status[k] = Number.isFinite(Number(d[k])) ? Number(d[k]) : 0;
      }
      for (const resolve of pendingStatusResolvers.splice(0)) {
        try { resolve(status); } catch {}
      }
      void report();
    }
  }

  function replySafely(reply, data) {
    try {
      reply(data);
    } catch (error) {
      failed(error);
    }
  }

  function waitForInitialStatus(timeoutMs = 250) {
    return new Promise(resolve => {
      if (status) {
        resolve(status);
        return;
      }
      let settled = false;
      const done = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => done(status), timeoutMs);
      pendingStatusResolvers.push(done);
    });
  }

  function onRuntimeMessage(message, sender, reply) {
    if (!alive()) return;
    if (message?.type === 'quality-status') {
      if (status) {
        requestStatus();
        replySafely(reply, { ok: true, status });
        return;
      }
      load(false)
        .then(() => {
          requestStatus();
          return waitForInitialStatus(250);
        })
        .then(fresh => {
          if (alive()) replySafely(reply, { ok: true, status: fresh });
        });
      return true;
    }
    if (message?.type === 'quality-apply') {
      load(true).then(() => {
        if (alive()) replySafely(reply, { ok: true });
      });
      return true;
    }
  }

  function onVisible() {
    if (document.visibilityState === 'visible') void load();
  }

  function onPageShow() {
    void load();
  }

  try {
    if (!alive()) return;
    chrome.storage.onChanged.addListener(onStorage);
    removers.push(() => chrome.storage.onChanged.removeListener(onStorage));
    chrome.runtime.onMessage.addListener(onRuntimeMessage);
    removers.push(() => chrome.runtime.onMessage.removeListener(onRuntimeMessage));
    window.addEventListener('message', onWindowMessage);
    removers.push(() => window.removeEventListener('message', onWindowMessage));
    document.addEventListener('visibilitychange', onVisible);
    removers.push(() => document.removeEventListener('visibilitychange', onVisible));
    window.addEventListener('pageshow', onPageShow);
    removers.push(() => window.removeEventListener('pageshow', onPageShow));
    void load();
  } catch (error) {
    failed(error);
    stop();
  }
})();
