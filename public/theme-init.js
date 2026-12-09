(() => {
  try {
    const stored = localStorage.getItem('aether6_theme') || 'system';
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = stored === 'system' ? (dark ? 'dark' : 'light') : stored;
    document.documentElement.dataset.themePreference = stored;
  } catch {
    document.documentElement.dataset.theme = 'dark';
  }
})();
