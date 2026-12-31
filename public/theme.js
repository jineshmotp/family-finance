// Set before the first paint, so a saved theme does not flash. A file of its own, so inline scripts can stay blocked.
try {
  const t = localStorage.getItem('family-finance:theme');
  if (t) document.documentElement.dataset.theme = t;
} catch {}
