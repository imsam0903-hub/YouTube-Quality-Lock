const C = globalThis.__YTQualityLockCore;
const L = globalThis.QualityLocale;
const el = id => document.getElementById(id);

const toggles = ['enabled', 'enforce', 'preferPremium', 'respectManual', 'showBadge'];
const profiles = ['quality', 'quality30', 'quality60', 'shortsQuality'];
const choices = [...profiles, 'recovery'];
const qualities = ['highest', 'auto', 'hd4320', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
const states = new Set(['waiting', 'matched', 'applying', 'ad', 'off', 'auto', 'unsupported', 'manual', 'recovery']);
const reasons = new Set([
  'openVideo',
  'afterAd',
  'manualHint',
  'unsupported',
  'levels',
  'qualityError',
  'requested',
  'reduced',
  'errorAuto',
  'bufferAuto',
  'connectionError',
  'needsRefresh'
]);
const premiumStates = {
  confirmed: 'confirmed',
  requested: 'requested',
  unavailable: 'standard',
  off: 'disabled'
};
const oldReasons = {
  '재생 오류가 감지되어 화질 고정을 해제했습니다. 오류가 계속되면 페이지를 새로고침해 주세요.': 'errorAuto',
  '버퍼링이 계속되어 이 영상은 유튜브 자동 화질로 전환합니다.': 'bufferAuto',
  '영상을 열면 자동 적용됩니다.': 'openVideo',
  '광고 종료 후 본영상에 다시 적용합니다.': 'afterAd',
  '수동으로 선택한 화질을 유지합니다. 다음 영상 또는 저장 버튼을 누르면 자동 설정을 다시 적용합니다.': 'manualHint',
  '플레이어의 화질 제어 기능을 사용할 수 없습니다.': 'unsupported',
  '제공 화질 목록을 기다리는 중입니다.': 'levels',
  '화질 제어 요청에 실패했습니다. 새로고침 후 다시 확인해 주세요.': 'qualityError',
  'Premium 화질을 요청했습니다. 실제 적용 여부를 확인 중입니다.': 'requested'
};
const oldProfiles = {
  '30fps 이하': 'lowFps',
  '50/60fps': 'highFps',
  '기본 · FPS 확인 중': 'defaultProfile'
};

let msg = key => chrome.i18n.getMessage(key);
let lastResponse;
let notice = '';
let noticeTone = '';
let counts = '';
let preference = 'system';
let refreshing = false;
let savedSnapshot = '';

function readFormSettings() {
  const settings = {};
  for (const key of toggles) settings[key] = el(key).checked;
  for (const key of choices) settings[key] = el(key).value;
  return C.normalize(settings);
}

function updateControlStates() {
  const enabled = el('enabled').checked;
  for (const id of ['qualityControls', 'profilesControls', 'behaviorControls']) {
    el(id).classList.toggle('is-disabled', !enabled);
  }
  const hasCustomProfile = ['quality30', 'quality60', 'shortsQuality'].some(id => el(id).value !== 'inherit');
  el('profilesDot').hidden = !hasCustomProfile;
  const dirty = savedSnapshot !== '' && JSON.stringify(readFormSettings()) !== savedSnapshot;
  el('dirtyDot').hidden = !dirty;
}

function renderStatus() {
  const r = lastResponse;
  const s = r?.status;
  const state = !r
    ? 'checking'
    : r.notYouTube
      ? 'openTab'
      : s
        ? states.has(s.state)
          ? s.state
          : 'checking'
        : r.ok
          ? 'connecting'
          : r.reason === 'needsRefresh'
            ? 'needsRefresh'
            : 'connectionError';

  el('statusPill').dataset.state = state;
  el('state').textContent = msg(state);

  const showMetrics = !!s && !r?.notYouTube && !(s.state === 'waiting' && s.reason === 'openVideo');
  el('metrics').hidden = !showMetrics;

  if (showMetrics) {
    el('target').textContent = s.target ? L.quality(s.target, msg) : '—';
    el('current').textContent = s.current ? s.currentLabel || L.quality(s.current, msg) : '—';
    el('premium').textContent = Object.hasOwn(premiumStates, s.premium) ? msg(premiumStates[s.premium]) : '—';
    el('frame').textContent = s.width && s.height ? s.width + ' × ' + s.height : '—';
    const isPlayingVideo = !['waiting', 'ad', 'off'].includes(s.state);
    el('fps').textContent = s.fps ? s.fps + ' fps' : isPlayingVideo ? msg('checking') : '—';
    const profile = s.profile;
    el('profile').textContent =
      profile === 'Shorts'
        ? profile
        : ['lowFps', 'highFps', 'defaultProfile'].includes(profile)
          ? msg(profile)
          : Object.hasOwn(oldProfiles, profile)
            ? msg(oldProfiles[profile])
            : '—';
  }

  const reason = s?.reason || r?.reason || '';
  const detail = reasons.has(reason)
    ? reason
    : Object.hasOwn(oldReasons, reason)
      ? oldReasons[reason]
      : reason.startsWith('반복 버퍼링으로 ')
        ? 'reduced'
        : r?.notYouTube
          ? 'openVideo'
          : 'statusHint';
  el('detail').textContent = state === 'needsRefresh' ? '' : msg(detail);
}

function renderLanguage() {
  const resolved = L.resolve(preference);
  document.documentElement.lang = resolved.replace('_', '-');
  for (const node of document.querySelectorAll('[data-msg]')) {
    node.textContent = msg(node.dataset.msg);
  }
  const langLabel = resolved === 'en' ? msg('language') : msg('language') + ' / Language';
  el('language').setAttribute('aria-label', langLabel);
  el('languageLabel').setAttribute('title', langLabel);
  el('language').options[0].textContent = msg('system');
  el('refresh').setAttribute('aria-label', msg('refresh'));
  el('refresh').setAttribute('title', msg('refresh'));

  for (const id of profiles) {
    for (const option of el(id).options) {
      option.textContent =
        option.value === 'inherit'
          ? msg(id === 'shortsQuality' ? 'inheritFps' : 'inherit')
          : L.quality(option.value, msg);
    }
  }
  renderStatus();
  el('notice').textContent = notice ? msg(notice) + counts : '';
  el('notice').dataset.tone = noticeTone;
}

async function refresh(manual = false) {
  if (refreshing) return;
  refreshing = true;
  if (manual) el('refresh').classList.add('spinning');
  try {
    lastResponse = (await chrome.runtime.sendMessage({ type: 'get-active-status' })) || { ok: false };
  } catch {
    lastResponse = { ok: false };
  } finally {
    refreshing = false;
    el('refresh').classList.remove('spinning');
    renderStatus();
  }
}

el('language').addEventListener('change', async () => {
  const select = el('language');
  select.disabled = true;
  try {
    const next = select.value;
    const nextMessages = await L.messages(next);
    await chrome.storage.local.set({ uiLanguage: next });
    msg = nextMessages;
    preference = next;
    renderLanguage();
  } catch {
    select.value = preference;
    notice = 'saveError';
    noticeTone = 'error';
    counts = '';
    renderLanguage();
  } finally {
    select.disabled = false;
    select.focus();
  }
});

for (const id of [...toggles, ...choices]) {
  el(id).addEventListener('change', () => {
    updateControlStates();
    if (notice) {
      notice = '';
      noticeTone = '';
      counts = '';
      el('notice').textContent = '';
    }
  });
}

el('save').addEventListener('click', async () => {
  el('save').disabled = true;
  let stored = false;
  counts = '';
  try {
    const normalized = readFormSettings();
    await chrome.storage.local.set({ settings: normalized });
    stored = true;
    savedSnapshot = JSON.stringify(normalized);
    updateControlStates();
    const r = await chrome.runtime.sendMessage({ type: 'apply-all' });
    notice = !r?.ok ? 'savedRetry' : r.total ? 'saved' : 'nextVideo';
    noticeTone = !r?.ok ? 'warn' : 'success';
    if (r?.ok && r.total) counts = ' · ' + r.connected + '/' + r.total;
  } catch {
    notice = stored ? 'savedRetry' : 'saveError';
    noticeTone = stored ? 'warn' : 'error';
  } finally {
    el('save').disabled = false;
    renderLanguage();
  }
  await refresh();
});

async function init() {
  try {
    const manifestVersion = chrome.runtime.getManifest?.()?.version;
    if (manifestVersion) el('version').textContent = 'v' + manifestVersion;
  } catch {}

  el('language').disabled = el('save').disabled = true;
  el('language').add(new Option(msg('system'), 'system'));
  for (const [value, name] of Object.entries(L.names)) {
    el('language').add(new Option(name, value));
  }
  for (const id of profiles) {
    const values = id === 'quality' ? qualities : ['inherit', ...qualities];
    for (const value of values) el(id).add(new Option('', value));
  }
  try {
    const saved = await chrome.storage.local.get(['settings', 'uiLanguage']);
    preference = Object.hasOwn(L.names, saved.uiLanguage) ? saved.uiLanguage : 'system';
    const settings = C.normalize(saved.settings);
    for (const key of toggles) el(key).checked = settings[key];
    for (const key of choices) el(key).value = settings[key];
    savedSnapshot = JSON.stringify(settings);
    msg = await L.messages(preference);
    el('save').disabled = false;
  } catch {
    notice = 'loadError';
    noticeTone = 'error';
  }
  el('language').value = preference;
  el('language').disabled = false;
  updateControlStates();
  renderLanguage();
  await refresh();
}

el('refresh').addEventListener('click', () => refresh(true));
init();
setInterval(() => {
  if (!document.hidden) refresh();
}, 2000);
