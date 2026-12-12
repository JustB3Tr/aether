(() => {
  try {
    // Older clients stored a JSON string, newer ones use the raw preference.
    const value = localStorage.getItem('aether6_theme')?.replace(/^"|"$/g, '');
    const stored = ['system', 'light', 'dark', 'oled'].includes(value) ? value : 'dark';
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = stored === 'system' ? (dark ? 'dark' : 'light') : stored;
    document.documentElement.dataset.themePreference = stored;
  } catch {
    document.documentElement.dataset.theme = 'dark';
  }
})();
