const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const files = Object.fromEntries(['core.js', 'engine.js'].map(name => [name, fs.readFileSync(path.join(__dirname, '..', name), 'utf8')]));
const C = require('../core.js');

function fixture(initial = {}, overrides = {}) {
  const store = { watch: 'one', short: 'short1', current: 'medium', ad: '', calls: [], posts: [], active: true, hideWatch: false, hideShort: false, ...overrides };
  const loc = { pathname: '/watch', search: '?v=one', origin: 'https://www.youtube.com' };
  const events = new Map();
  const winEvents = new Map();
  const context = vm.createContext({
    URLSearchParams,
    location: loc,
    setTimeout: fn => fn(),
    setInterval() {},
    document: {
      addEventListener: (type, fn) => events.set(type, fn),
      querySelectorAll(selector) {
        if (selector.includes('[is-active]')) return store.active ? [short] : [];
        if (selector === '#shorts-player') return [short];
        if (selector === '#movie_player') return [short, watch];
        return [];
      }
    },
    postMessage: x => store.posts.push(JSON.parse(JSON.stringify(x))),
    addEventListener: (type, fn) => winEvents.set(type, fn)
  });
  vm.runInContext('window = globalThis;', context);
  function player(name) {
    const video = { currentTime: 4, paused: false, addEventListener() {}, removeEventListener() {} };
    return {
      getBoundingClientRect: () => ({ width: (name === 'watch' ? store.hideWatch : store.hideShort) ? 0 : 600, height: 600 }),
      querySelector: s => s === 'video' ? video : null,
      closest: s => name === 'short' && (s.includes('ytd-shorts') || (!store.active && s.includes(':not'))) ? {} : null,
      classList: { contains: value => store.ad === value },
      getVideoData: () => { store.idReads = (store.idReads || 0) + 1; return { video_id: store[name], fps: 30 }; },
      getAvailableQualityLevels: () => ['hd2160', 'hd1080', 'hd720', 'medium'],
      getPlaybackQuality: () => store.current,
      setPlaybackQualityRange: (low, high) => store.calls.push([name, low, high]),
      contains: () => true
    };
  }
  const watch = player('watch');
  const short = player('short');
  for (const [name, src] of Object.entries(files)) vm.runInContext(src, context, { filename: name });
  vm.runInContext(`globalThis.send = (fn, data) => fn({ source: window, origin: location.origin, data });`, context);
  const settings = data => context.send(winEvents.get('message'), { channel: 'YT_QUALITY_LOCK_V1', type: 'settings', data });
  settings({ quality: 'hd1440', enforce: false, ...initial });
  return {
    store, loc, settings,
    tick: () => context.__YTQualityLockEngine.tick(),
    status: () => store.posts.filter(x => x.type === 'status').at(-1)?.data.state,
    manual: () => events.get('click')({ isTrusted: true, target: { closest: () => ({
      querySelector: () => ({ textContent: '360p' }),
      closest: () => ({})
    }) } })
  };
}

test('preference uses a supported tier, never higher unless all tiers are higher', () => {
  assert.equal(C.choose(['hd2160', 'hd1080', 'medium', 'hd1080', 'auto'], 'hd1440'), 'hd1080');
  assert.equal(C.choose(['hd2160', 'hd1080'], 'tiny'), 'hd1080');
  assert.equal(C.choose(['auto', 'unknown'], 'hd1080'), null);
  assert.equal(C.choose(['medium', 'hd2160'], 'highest'), 'hd2160');
  assert.equal(C.choose([], 'auto'), 'auto');
});

test('regular next video reapplies once even with re-enforcement disabled', () => {
  const f = fixture();
  assert.deepEqual(f.store.calls, [['watch', 'hd1080', 'hd1080']]);
  f.loc.search = '?v=two&list=series';
  f.tick();
  assert.equal(f.store.calls.length, 1);
  assert.equal(f.status(), 'waiting');
  f.store.watch = 'two';
  f.tick(); f.tick();
  assert.deepEqual(f.store.calls, Array(2).fill(['watch', 'hd1080', 'hd1080']));
});

test('active Shorts profile applies after media and URL agree; watch route ignores visible stale Shorts', () => {
  const f = fixture({ shortsQuality: 'hd2160' });
  f.loc.pathname = '/shorts/short1'; f.loc.search = '';
  f.tick();
  assert.deepEqual(f.store.calls.at(-1), ['short', 'hd2160', 'hd2160']);
  f.loc.pathname = '/shorts/short2'; f.store.active = false; f.tick();
  assert.equal(f.store.calls.length, 2);
  f.store.active = true; f.store.short = 'short2'; f.tick();
  assert.deepEqual(f.store.calls.at(-1), ['short', 'hd2160', 'hd2160']);
  f.loc.pathname = '/watch'; f.loc.search = '?v=one'; f.tick();
  assert.deepEqual(f.store.calls.at(-1), ['watch', 'hd1080', 'hd1080']);
});

test('no ad-time writes or content identifier reads; wait for real content and reapply', () => {
  const f = fixture();
  const reads = f.store.idReads;
  f.store.watch = 'adtest'; f.store.ad = 'ad-showing'; f.tick();
  f.store.ad = 'ad-interrupting'; f.tick();
  assert.equal(f.status(), 'ad');
  assert.equal(f.store.idReads, reads);
  assert.equal(f.store.calls.length, 1);
  f.store.ad = ''; f.tick();
  assert.equal(f.store.calls.length, 1);
  assert.equal(f.status(), 'waiting');
  f.store.watch = 'one'; f.tick(); f.tick();
  assert.deepEqual(f.store.calls, Array(2).fill(['watch', 'hd1080', 'hd1080']));
});

test('manual quality stays the same through an ad, then next content reapplies', () => {
  const f = fixture();
  f.manual();
  assert.equal(f.status(), 'manual');
  f.store.watch = 'adtest'; f.store.ad = 'ad-showing'; f.tick();
  f.store.watch = 'one'; f.store.ad = ''; f.tick();
  assert.equal(f.status(), 'manual');
  assert.equal(f.store.calls.length, 1);
  f.store.watch = 'two'; f.loc.search = '?v=two'; f.tick();
  assert.equal(f.store.calls.length, 2);
});

test('disabled setting does not request quality when navigating or after ads', () => {
  const f = fixture({ enabled: false });
  f.store.ad = 'ad-showing'; f.tick();
  f.store.ad = ''; f.store.watch = 'two'; f.loc.search = '?v=two'; f.tick();
  assert.equal(f.store.calls.length, 0);
  assert.equal(f.status(), 'off');
});

test('SPA Next and preroll: withhold writes from old, ad, or unidentified media; confirm only after playback reports the new target', () => {
  const f = fixture();
  const expected = ['watch', 'hd1080', 'hd1080'];
  f.store.current = 'hd1080'; f.tick();
  assert.equal(f.status(), 'matched');
  assert.deepEqual(f.store.calls, [expected]);
  f.loc.search = '?v=two&list=playlist'; f.store.current = 'medium'; f.tick();
  assert.equal(f.status(), 'waiting');
  const reads = f.store.idReads;
  f.store.ad = 'ad-showing'; f.store.watch = 'ad-id'; f.tick();
  assert.equal(f.status(), 'ad');
  f.store.ad = 'ad-interrupting'; f.tick();
  assert.equal(f.status(), 'ad');
  assert.equal(f.store.idReads, reads);
  assert.deepEqual(f.store.calls, [expected]);
  f.store.ad = ''; f.tick();
  assert.equal(f.status(), 'waiting');
  assert.deepEqual(f.store.calls, [expected]);
  f.store.watch = ''; f.tick();
  assert.equal(f.status(), 'waiting');
  assert.deepEqual(f.store.calls, [expected]);
  f.store.watch = 'two'; f.tick();
  assert.equal(f.status(), 'applying');
  assert.deepEqual(f.store.calls, [expected, expected]);
  f.store.current = 'hd1080'; f.tick(); f.tick();
  assert.equal(f.status(), 'matched');
  assert.deepEqual(f.store.calls, [expected, expected]);
});

test('a player that never reports an ID retains URL fallback after ads, including live and Shorts routes', () => {
  for (const route of [
    ['/watch', '?v=live', 'watch', 'hd1080'],
    ['/shorts/short1', '', 'short', 'hd2160']
  ]) {
    const [pathname, search, name, quality] = route;
    const f = fixture({shortsQuality:'hd2160'}, {watch:'',short:''});
    f.loc.pathname = pathname; f.loc.search = search; f.tick();
    const before = f.store.calls.length;
    f.store.ad = 'ad-showing'; f.tick();
    assert.equal(f.status(), 'ad');
    assert.equal(f.store.calls.length, before);
    f.store.ad = ''; f.tick();
    assert.deepEqual(f.store.calls.at(-1), [name, quality, quality]);
    assert.equal(f.store.calls.length, before + 1);
    f.store.current = quality; f.tick();
    assert.equal(f.status(), 'matched');
  }
});
