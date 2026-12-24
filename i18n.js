// Shared by the popup and the background worker. The texts are in _locales/<language>/messages.json,
// Chrome picks the language of the browser and falls back to English.

function t(key, ...values) {
  return chrome.i18n.getMessage(key, values.map(String));
}

// Fills elements with data-i18n="key" and attributes with data-i18n-<attribute>="key"
function translatePage() {
  document.documentElement.lang = t('languageCode');
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  for (const attribute of ['placeholder', 'title', 'aria-label']) {
    document.querySelectorAll(`[data-i18n-${attribute}]`).forEach((element) => {
      element.setAttribute(attribute, t(element.getAttribute(`data-i18n-${attribute}`)));
    });
  }
}
