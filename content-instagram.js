// Instagram Home visibility only. Keep all decisions on the page.
(() => {
  const marker = 'data-xfp-instagram-suggested';
  const feed = 'main article, [role="main"] article';
  const rootMode = 'data-xfp-instagram-home';
  let mode = 'off';
  let enabled = true;
  let scheduled = false;
  let lastPath;
  let routeTimer;

  function recommendationLabel(label) {
    return [label.textContent, label.getAttribute('aria-label')].some(
      value => value?.trim().toLowerCase() === 'suggested for you');
  }

  function isSuggested(post) {
    if (Array.from(post.querySelectorAll('header span, header [aria-label]')).some(recommendationLabel)) return true;
    // On newer Home cards the byline has no <header>. Only inspect labels
    // between the linked timestamp and the options menu, before any caption.
    const time = post.querySelector('a[href^="/p/"] time, a[href^="/reel/"] time');
    const menu = post.querySelector('svg[aria-label="More options"]');
    if (!time || !menu) return false;
    for (const label of post.querySelectorAll('span, [aria-label]')) {
      if (label === menu) break;
      if ((time.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING)
          && recommendationLabel(label)) return true;
    }
    return false;
  }

  function refresh() {
    scheduled = false;
    lastPath = location.pathname;
    const home = enabled && lastPath === '/' && ['all', 'suggested'].includes(mode);
    if (!home) {
      document.documentElement.removeAttribute(rootMode);
      return;
    }
    if (mode === 'suggested') {
      for (const post of document.querySelectorAll(feed)) {
        post.toggleAttribute(marker, isSuggested(post));
      }
    }
    document.documentElement.setAttribute(rootMode, mode);
  }

  function schedule() {
    if (location.pathname !== lastPath) {
      refresh();
      return;
    }
    if (mode !== 'suggested' || lastPath !== '/' || scheduled) return;
    scheduled = true;
    requestAnimationFrame(refresh);
  }

  const observer = new MutationObserver(schedule);
  function configure() {
    observer.disconnect();
    clearInterval(routeTimer);
    if (enabled && ['all', 'suggested'].includes(mode)) {
      // Older WebKit can change routes without a navigation event or DOM edit.
      routeTimer = setInterval(() => {
        if (location.pathname !== lastPath) refresh();
      }, 250);
      observer.observe(document.documentElement, {
        childList: true, subtree: true, characterData: true, attributeFilter: ['aria-label', 'href'],
      });
    }
    refresh();
  }
  let revision = 0;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !('instagramHomeMode' in changes || 'vibeFilterSettings' in changes)) return;
    load();
  });
  async function load() {
    const current = ++revision;
    const settings = await chrome.storage.sync.get(['instagramHomeMode', 'vibeFilterSettings']);
    if (current !== revision) return;
    mode = settings.instagramHomeMode ?? 'suggested';
    enabled = settings.vibeFilterSettings?.enabled !== false;
    configure();
  }
  window.addEventListener('popstate', refresh);
  window.addEventListener('pageshow', refresh);
  window.navigation?.addEventListener('currententrychange', refresh);
  load();
})();
