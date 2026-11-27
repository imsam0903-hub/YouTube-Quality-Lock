globalThis.QualityLocale = (() => {
  const names = Object.freeze({
    ko: '한국어', en: 'English', ja: '日本語', zh_CN: '简体中文',
    es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano',
    pt_BR: 'Português (Brasil)', ro: 'Română', id: 'Bahasa Indonesia'
  });
  const cache = new Map();

  function resolve(preference) {
    if (Object.hasOwn(names, preference)) return preference;
    const ui = chrome.i18n.getUILanguage().replace(/_/g, '-').toLowerCase();
    if (/^zh-(cn|sg|hans)(-|$)/.test(ui)) return 'zh_CN';
    if (ui === 'pt-br' || ui === 'pt') return 'pt_BR';
    const base = ui.split('-')[0];
    return Object.hasOwn(names, base) ? base : 'ko';
  }

  async function messages(preference) {
    const locale = resolve(preference);
    if (!cache.has(locale)) {
      const url = chrome.runtime.getURL('_locales/' + locale + '/messages.json');
      cache.set(locale, fetch(url).then(response => {
        if (!response.ok) throw new Error('Missing locale: ' + locale);
        return response.json();
      }).catch(error => {
        cache.delete(locale);
        throw error;
      }));
    }
    const catalog = await cache.get(locale);
    return key => Object.hasOwn(catalog, key) ? catalog[key].message : '';
  }

  function quality(value, msg) {
    if (value === 'highres') return '8K+';
    if (value === 'highest' || value === 'auto') return msg(value);
    const heights = globalThis.__YTQualityLockCore.heights;
    return Object.hasOwn(heights, value) ? heights[value] + 'p' : msg('checking');
  }
  return { names, resolve, messages, quality };
})();
