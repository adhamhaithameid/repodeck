(() => {
  const root = document.documentElement;
  const toast = document.querySelector('.toast');
  let timer;
  const say = (message) => {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove('show'), 1800);
  };
  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      say(toast.dataset.copied);
    } catch {
      say(url);
    }
  };
  document.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-theme-toggle],[data-share],[data-copy]');
    if (!target) return;
    if ('themeToggle' in target.dataset) {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('repodeck-theme', root.dataset.theme); } catch { /* storage is blocked */ }
      return;
    }
    const url = new URL(target.dataset.share ?? target.dataset.copy, location.href).href;
    if (!('share' in target.dataset) || !navigator.share) return copy(url);
    try {
      await navigator.share({ title: target.dataset.title, url });
    } catch (error) {
      if (error.name !== 'AbortError') copy(url);
    }
  });
})();
