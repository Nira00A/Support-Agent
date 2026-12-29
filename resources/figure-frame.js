// Draws one lesson figure. The page around it only sends a name and a theme, and gets back a height.
const root = document.getElementById('root');
const send = (message) => parent.postMessage(message, '*');

addEventListener('message', async ({ data, source }) => {
  if (source !== parent || typeof data?.figure !== 'string') return;
  document.documentElement.classList.toggle('light', data.theme === 'light');
  try {
    AIFSFigureRuntime.disposeRoot(root);
    const host = document.createElement('div');
    host.className = 'lesson-figure';
    host.dataset.figure = data.figure;
    root.replaceChildren(host);
    await AIFS_loadFigureProviders(root);
    mountLessonFigures(root);
    send({ drawn: host.dataset.lfMounted === '1', height: root.scrollHeight });
  } catch {
    send({ drawn: false, height: 0 });
  }
});

new ResizeObserver(() => send({ height: root.scrollHeight })).observe(root);
send({ ready: true });
