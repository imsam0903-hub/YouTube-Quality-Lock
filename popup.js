const C = globalThis.__YTQualityLockCore;
const L = globalThis.QualityLocale;
const el = id => document.getElementById(id);
const toggles = ['enabled', 'enforce', 'preferPremium', 'respectManual', 'showBadge'];
const profiles = ['quality', 'quality30', 'quality60', 'shortsQuality'];
const choices = [...profiles, 'recovery'];
const qualities = ['highest', 'auto', 'hd4320', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
const states = new Set(['waiting','matched','applying','ad','off','auto','unsupported','manual','recovery']);
const reasons = new Set(['openVideo','afterAd','manualHint','unsupported','levels','qualityError','requested','reduced','errorAuto','bufferAuto','connectionError']);
const premiumStates = { confirmed: 'confirmed', requested: 'requested', unavailable: 'standard', off: 'disabled' };
const oldReasons =
{
  "재생 오류가 감지되어 화질 고정을 해제했습니다. 오류가 계속되면 페이지를 새로고침해 주세요.": "errorAuto",
  "버퍼링이 계속되어 이 영상은 유튜브 자동 화질로 전환합니다.": "bufferAuto",
  "영상을 열면 자동 적용됩니다.": "openVideo",
  "광고 종료 후 본영상에 다시 적용합니다.": "afterAd",
  "수동으로 선택한 화질을 유지합니다. 다음 영상 또는 저장 버튼을 누르면 자동 설정을 다시 적용합니다.": "manualHint",
  "플레이어의 화질 제어 기능을 사용할 수 없습니다.": "unsupported",
  "제공 화질 목록을 기다리는 중입니다.": "levels",
  "화질 제어 요청에 실패했습니다. 새로고침 후 다시 확인해 주세요.": "qualityError",
  "Premium 화질을 요청했습니다. 실제 적용 여부를 확인 중입니다.": "requested"
};
let msg = key => chrome.i18n.getMessage(key);
let lastResponse;
let notice = '';
let counts = '';
let preference = 'system';
let refreshing = false;

function renderStatus() {
  const r = lastResponse;
  const s = r?.status;
  const state = !r ? 'checking' : r.notYouTube ? 'openTab' :
    s ? (states.has(s.state) ? s.state : 'checking') : r.ok ? 'connecting' : 'connectionError';
  el('state').textContent = msg(state);
  el('target').textContent = s?.target ? L.quality(s.target, msg) : '—';
  el('current').textContent = s?.current ? s.currentLabel || L.quality(s.current, msg) : '—';
  el('premium').textContent = Object.hasOwn(premiumStates, s?.premium) ? msg(premiumStates[s.premium]) : '—';
  el('frame').textContent = s?.width && s?.height ? s.width + ' × ' + s.height : '—';
  el('fps').textContent = s?.fps ? s.fps + ' fps' : msg('checking');
  const profile = s?.profile;
  const oldProfiles = { '30fps 이하': 'lowFps', '50/60fps': 'highFps', '기본 · FPS 확인 중': 'defaultProfile' };
  el('profile').textContent = profile === 'Shorts' ? profile :
    ['lowFps','highFps','defaultProfile'].includes(profile) ? msg(profile) :
    Object.hasOwn(oldProfiles, profile) ? msg(oldProfiles[profile]) : '—';
  const reason = s?.reason || r?.reason || '';
  const detail = reasons.has(reason) ? reason : Object.hasOwn(oldReasons, reason) ? oldReasons[reason] :
    reason.startsWith('반복 버퍼링으로 ') ? 'reduced' : 'statusHint';
  el('detail').textContent = msg(detail);
}

function renderLanguage() {
  document.documentElement.lang = L.resolve(preference).replace('_','-');
  for (const node of document.querySelectorAll('[data-msg]')) node.textContent = msg(node.dataset.msg);
  el('languageCue').hidden = L.resolve(preference) === 'en';
  el('language').options[0].textContent = msg('system');
  el('refresh').setAttribute('aria-label', msg('refresh'));
  for (const id of profiles) {
    for (const option of el(id).options) {
      option.textContent = option.value === 'inherit' ? msg(id === 'shortsQuality' ? 'inheritFps' : 'inherit') : L.quality(option.value, msg);
    }
  }
  renderStatus();
  el('notice').textContent = notice ? msg(notice) + counts : '';
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try { lastResponse = await chrome.runtime.sendMessage({type: 'get-active-status'}) || {ok: false}; }
  catch { lastResponse = {ok: false}; }
  finally { refreshing = false; renderStatus(); }
}

el('language').addEventListener('change', async () => {
  const select = el('language');
  select.disabled = true;
  try {
    const next = select.value;
    const nextMessages = await L.messages(next);
    await chrome.storage.local.set({uiLanguage: next});
    msg = nextMessages;
    preference = next;
    renderLanguage();
  } catch {
    select.value = preference;
    notice = 'saveError'; counts = '';
    renderLanguage();
  } finally { select.disabled = false; select.focus(); }
});

el('save').addEventListener('click', async () => {
  el('save').disabled = true;
  let stored = false;
  counts = '';
  try {
    const settings = {};
    for (const key of toggles) settings[key] = el(key).checked;
    for (const key of choices) settings[key] = el(key).value;
    await chrome.storage.local.set({settings: C.normalize(settings)});
    stored = true;
    const r = await chrome.runtime.sendMessage({type: 'apply-all'});
    notice = !r?.ok ? 'savedRetry' : r.total ? 'saved' : 'nextVideo';
    if (r?.ok && r.total) counts = ' · ' + r.connected + '/' + r.total;
  } catch { notice = stored ? 'savedRetry' : 'saveError'; }
  finally { el('save').disabled = false; renderLanguage(); }
  await refresh();
});

async function init() {
  el('language').disabled = el('save').disabled = true;
  el('language').add(new Option(msg('system'), 'system'));
  for (const [value, name] of Object.entries(L.names)) el('language').add(new Option(name, value));
  for (const id of profiles) {
    const values = id === 'quality' ? qualities : ['inherit', ...qualities];
    for (const value of values) el(id).add(new Option('', value));
  }
  try {
    const saved = await chrome.storage.local.get(['settings','uiLanguage']);
    preference = Object.hasOwn(L.names, saved.uiLanguage) ? saved.uiLanguage : 'system';
    const settings = C.normalize(saved.settings);
    for (const key of toggles) el(key).checked = settings[key];
    for (const key of choices) el(key).value = settings[key];
    msg = await L.messages(preference);
    el('save').disabled = false;
  } catch { notice = 'loadError'; }
  el('language').value = preference;
  el('language').disabled = false;
  renderLanguage();
  await refresh();
}
el('refresh').addEventListener('click', refresh);
init();
setInterval(refresh, 2000);
