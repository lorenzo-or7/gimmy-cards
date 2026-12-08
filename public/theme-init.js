// Applies the saved theme before the first paint (no flash). External file so
// the production Content-Security-Policy can forbid inline scripts.
try {
  var t = localStorage.getItem('gimmy-theme')
  if (!t) t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.dataset.theme = t
} catch (e) {}
