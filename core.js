(() => {
  const heights = {
    highres: 8640,
    hd4320: 4320,
    hd2880: 2880,
    hd2160: 2160,
    hd1440: 1440,
    hd1080: 1080,
    hd720: 720,
    large: 480,
    medium: 360,
    small: 240,
    tiny: 144
  };

  const defaults = {
    enabled: true,
    quality: 'highest',
    enforce: true,
    preferPremium: true,
    respectManual: true,
    recovery: 'lower',
    quality30: 'inherit',
    quality60: 'inherit',
    shortsQuality: 'inherit',
    showBadge: true
  };

  const valid = q => q === 'auto' || q === 'highest' || Object.hasOwn(heights, q);

  function normalize(s = {}) {
    if (!s || typeof s !== 'object') s = {};
    const out = { ...defaults };
    for (const k of ['enabled', 'enforce', 'preferPremium', 'respectManual', 'showBadge']) {
      if (typeof s[k] === 'boolean') out[k] = s[k];
    }
    if (valid(s.quality)) out.quality = s.quality;
    for (const k of ['quality30', 'quality60', 'shortsQuality']) {
      if (s[k] === 'inherit' || valid(s[k])) out[k] = s[k];
    }
    if (['lower', 'auto', 'off'].includes(s.recovery)) out.recovery = s.recovery;
    return out;
  }

  function choose(levels, quality) {
    const list = [...new Set(Array.isArray(levels) ? levels : [])]
      .filter(q => Object.hasOwn(heights, q))
      .sort((a, b) => heights[b] - heights[a]);
    if (quality === 'auto') return 'auto';
    if (!list.length) return null;
    if (quality === 'highest') return list[0];
    return list.find(q => heights[q] <= heights[quality]) || list.at(-1);
  }

  function profile(s, isShort, fps) {
    if (isShort && s.shortsQuality !== 'inherit') {
      return { quality: s.shortsQuality, profile: 'Shorts' };
    }
    // Use > 32 fps threshold to prevent 30fps estimation jitter (e.g. 30.6 -> 31)
    // from falsely triggering the high-FPS (>30fps) profile.
    const k = fps > 32 ? 'quality60' : fps > 0 ? 'quality30' : null;
    return {
      quality: k && s[k] !== 'inherit' ? s[k] : s.quality,
      profile: k ? (fps > 32 ? 'highFps' : 'lowFps') : 'defaultProfile'
    };
  }

  function lower(levels, current) {
    if (!Object.hasOwn(heights, current)) return null;
    return choose((levels || []).filter(q => heights[q] < heights[current]), 'highest');
  }

  function label(q) {
    return q === 'highest'
      ? '사용 가능한 최고 화질'
      : q === 'auto'
        ? '유튜브 자동'
        : q === 'highres'
          ? '최고 해상도 (8K 이상)'
          : heights[q]
            ? heights[q] + 'p'
            : '확인 중';
  }

  function isPremium(s) {
    return /premium|향상된\s*비트|enhanced\s*bitrate/i.test(String(s || ''));
  }

  function variant(data, quality, preferPremium) {
    if (!Array.isArray(data)) return null;
    const playable = data.filter(d => d && d.quality === quality && d.isPlayable === true);
    const enhanced = playable.find(
      d => (isPremium(d.qualityLabel) || d.paygatedQualityDetails) && d.formatId != null
    );
    const normal = playable.find(
      d => !isPremium(d.qualityLabel) && !d.paygatedQualityDetails
    );
    return (preferPremium && enhanced) || normal || null;
  }

  function fpsValue(data) {
    if (!Array.isArray(data)) return 0;
    return Math.max(
      0,
      ...data
        .filter(d => d && d.isPlayable !== false)
        .map(d => {
          const match = String(d.qualityLabel || '').match(/\d+p(\d{2,3})(?:\D|$)/i);
          const n = Number(d.fps) || Number(match?.[1]);
          return n >= 10 && n <= 240 ? n : 0;
        })
    );
  }

  function badge(s) {
    if (!s) return '';
    if (s.state === 'off') return 'OFF';
    if (s.state === 'ad') return 'AD';
    const q = s.current;
    return q === 'hd4320' || q === 'highres'
      ? '8K'
      : q === 'hd2880'
        ? '5K'
        : q === 'hd2160'
          ? '4K'
          : heights[q]
            ? String(heights[q])
            : '';
  }

  const C = {
    heights,
    defaults,
    normalize,
    choose,
    profile,
    lower,
    label,
    isPremium,
    variant,
    fpsValue,
    badge
  };

  if (typeof module === 'object') module.exports = C;
  else globalThis.__YTQualityLockCore = C;
})();
