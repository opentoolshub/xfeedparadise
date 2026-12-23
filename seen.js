// Use the scored card's identity, then check the live DOM again at the end of the dwell.
function trackHomePosts(cards, enabled) {
  const observed = new Map();
  const send = data => chrome.runtime.sendMessage({ type: 'XFP_HIGHLIGHTS', ...data }).catch(() => {});
  function owner() {
    const { handle, account } = XFPContext.probeViewer(document, location.pathname);
    return account && account !== handle ? null : handle;
  }

  function check() {
    const active = enabled() && !document.hidden && document.hasFocus() &&
      /^\/home\/?$/.test(location.pathname) && !document.querySelector('[role="dialog"]');
    const viewer = active && owner();
    for (const [article, state] of observed) {
      if (cards.get(article) !== state.card || viewer !== state.viewer) {
        clearTimeout(state.timer);
        observed.delete(article);
      }
    }
    if (!viewer) return;
    for (const [article, card] of cards) {
      const { tweet, identity, presentation } = card;
      let state = observed.get(article);
      if (state?.seen) continue;
      const text = article.querySelector(XFPContext.selectors.text);
      const box = article.getBoundingClientRect();
      const visible = Math.min(innerHeight, box.bottom) - Math.max(0, box.top);
      const eligible = identity.author && !tweet.isOwn && tweet.text.trim() && !text?.closest(XFPContext.selectors.quote) &&
        !['stub', 'hidden'].includes(presentation) && article.isConnected && !article.hidden &&
        box.width > 0 && box.height > 0 && visible >= Math.min(box.height, innerHeight) / 2 &&
        box.left < innerWidth && box.right > 0 && article.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
      if (!eligible) {
        if (state) clearTimeout(state.timer);
        observed.delete(article);
        continue;
      }
      if (state) continue;
      state = { card, viewer };
      observed.set(article, state);
      state.timer = setTimeout(() => {
        check();
        if (observed.get(article) !== state) return;
        const live = XFPContext.tweetIdentity(article);
        if (live?.id !== tweet.id || live.author !== identity.author ||
            article.querySelector(XFPContext.selectors.text)?.textContent !== tweet.text) {
          observed.delete(article);
          return;
        }
        state.seen = true;
        card.seenRecord = { viewer, id: tweet.id, author: identity.author, at: Date.now(),
          video: !!article.querySelector('video, [data-testid="videoPlayer"]') };
        send({ action: 'seen', ...card.seenRecord, score: card.score, source: card.scoreSource });
      }, 1000);
    }
  }

  for (const event of ['scroll', 'resize', 'focus', 'blur', 'visibilitychange', 'pagehide']) {
    window.addEventListener(event, check, { passive: true });
  }
  return {
    check, owner,
    refine(card, score) {
      if (card.seenRecord && enabled() && owner() === card.seenRecord.viewer) {
        send({ action: 'refine', ...card.seenRecord, score, source: 'ai' });
      }
    }
  };
}
