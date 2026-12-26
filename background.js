importScripts('core.js', 'locale.js');

const C = globalThis.__YTQualityLockCore;
const isYT = url => /^https:\/\/(www\.|m\.)youtube\.com\//.test(url || '');

async function connect(tabId, message) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, message);
    return res || { ok: false, reason: 'needsRefresh' };
  } catch {
    return { ok: false, reason: 'needsRefresh' };
  }
}

function getBadgeColor(config, s) {
  if (!config.enabled || s?.state === 'off' || s?.state === 'ad') return '#64748b';
  if (s?.state === 'manual') return '#7c3aed';
  if (s?.state === 'recovery') return '#d97706';
  if (s?.state === 'unsupported') return '#dc2626';
  return '#2563eb';
}

function getTooltipTitle(config, s, msg) {
  const base = msg('title');
  if (!config.enabled || s?.state === 'off') return base + ' · ' + msg('off');
  if (s?.state === 'ad') return base + ' · ' + msg('ad');
  const label = QualityLocale.quality(s?.current, msg);
  const state =
    s?.state === 'manual'
      ? ' · ' + msg('manual')
      : s?.state === 'recovery'
        ? ' · ' + msg('recovery')
        : '';
  return base + ' · ' + label + state;
}

async function setBadge(tabId, s) {
  const { settings, uiLanguage } = await chrome.storage.local.get(['settings', 'uiLanguage']);
  const msg = await QualityLocale.messages(uiLanguage);
  const config = C.normalize(settings);
  const text = config.showBadge ? (config.enabled ? C.badge(s) : 'OFF') : '';
  await chrome.action.setBadgeText({ tabId, text });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: getBadgeColor(config, s) });
  if (chrome.action.setBadgeTextColor) {
    await chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' }).catch(() => {});
  }
  await chrome.action.setTitle({ tabId, title: getTooltipTitle(config, s, msg) });
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type === 'quality-report') {
    if (sender.tab?.id != null && isYT(sender.url || sender.tab.url) && (!sender.frameId || sender.frameId === 0)) {
      setBadge(sender.tab.id, message.status).catch(() => {});
    }
    return;
  }
  if (message?.type === 'apply-all') {
    (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id == null || (tab.url && !isYT(tab.url))) {
        reply({ ok: true, total: 0, connected: 0 });
        return;
      }
      const result = await connect(tab.id, { type: 'quality-apply' });
      const connected = result?.ok === true ? 1 : 0;
      reply({
        ok: connected === 1,
        total: 1,
        connected,
        ...(result?.reason ? { reason: result.reason } : {})
      });
    })().catch(() => reply({ ok: false, reason: 'needsRefresh' }));
    return true;
  }
  if (message?.type === 'get-active-status') {
    (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id == null || (tab.url && !isYT(tab.url))) {
        reply({ ok: true, notYouTube: true });
        return;
      }
      reply(await connect(tab.id, { type: 'quality-status' }));
    })().catch(() => reply({ ok: false, reason: 'needsRefresh' }));
    return true;
  }
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading') {
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
    chrome.action.setTitle({ tabId, title: '' }).catch(() => {});
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.uiLanguage) {
    updateDefaultTitle().catch(() => {});
  }
});

async function updateDefaultTitle() {
  const { uiLanguage } = await chrome.storage.local.get('uiLanguage');
  const msg = await QualityLocale.messages(uiLanguage);
  await chrome.action.setTitle({ title: msg('title') });
}

chrome.runtime.onStartup.addListener(() => updateDefaultTitle().catch(() => {}));
chrome.runtime.onInstalled.addListener(() => updateDefaultTitle().catch(() => {}));
