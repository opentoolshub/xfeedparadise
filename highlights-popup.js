(() => {
  const el = id => document.getElementById(id);
  const request = (action, args = {}) => chrome.runtime.sendMessage({ type: 'XFP_HIGHLIGHTS', action, ...args });
  const node = (tag, text) => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const link = (text, url) => {
    const a = node('a', text);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  function error() {
    el('highlightStatus').textContent = 'History unavailable. Reload XFeed Paradise and refresh X.';
    el('logSeen').disabled = true;
    el('reviewLocal').hidden = true;
    el('highlightResults').replaceChildren();
  }
  async function render() {
    const viewer = (await sendToContentScript({ type: 'XFP_VIEWER' }))?.viewer;
    const data = await request('read', { viewer });
    if (!data || data.error) return error();
    el('logSeen').checked = data.enabled;
    el('logSeen').disabled = false;
    el('highlightCount').textContent = viewer ? '(' + data.recent.length + ')' : '';
    el('highlightStatus').textContent = viewer ?
      '@' + viewer + ' · ' + data.recent.length + ' of ' + data.total + ' scored +20 or higher. History stays in this browser.' :
      'Open X Home while signed in to see your history.';
    const results = el('highlightResults');
    results.replaceChildren();
    const review = el('reviewLocal');
    review.hidden = !data.recent.length;
    review.removeAttribute('href');
    if (!viewer) return;
    const authors = data.consistent.slice(0, 10);
    results.append(node('h2', 'Consistently uplifting'), node('p', 'At least 80% of 5+ posts, with highlights on two or more days.'));
    for (const a of authors) {
      const line = node('div', '');
      line.append(link('@' + a.author, 'https://x.com/' + a.author), ' · ' + a.high + '/' + a.total);
      results.append(line);
    }
    if (!authors.length) results.append(node('p', 'No accounts meet that threshold yet.'));
    const posts = data.recent.slice(0, 20).map(({id, author, score, source, video}) => ({id, author, score, source, video}));
    if (!posts.length) return;
    review.href = 'http://127.0.0.1:9862/#xfp=' + encodeURIComponent(JSON.stringify({ v: 1, posts, authors }));
    results.append(node('h2', 'Recent highlights'));
    for (const row of posts.slice(0, 5)) {
      const div = node('div', '');
      div.className = 'highlight-row';
      div.append(link('@' + row.author, 'https://x.com/' + row.author + '/status/' + row.id),
        link('Phone ↗', XFPHighlights.handoff(row)),
        node('small', '+' + row.score + ' · ' + (row.source === 'ai' ? 'AI + keywords' : 'Keywords') +
          (row.video ? ' · Caption only' : ' · Text')));
      results.append(div);
    }
  }
  el('logSeen').onchange = async e => {
    try {
      if (!(await request('toggle', { enabled: e.target.checked }))?.error) return await render();
    } catch {}
    error();
  };
  el('clearHighlights').onclick = async () => {
    if (!confirm('Clear high vibration history for all X accounts in this browser?')) return;
    try {
      if (!(await request('clear'))?.error) return await render();
    } catch {}
    error();
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[XFPHighlights.key]) render().catch(error);
  });
  render().catch(error);
})();
