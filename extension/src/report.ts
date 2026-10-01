const node = document.getElementById('url');
const raw = new URLSearchParams(location.search).get('page') ?? '';
let shown = 'No page address was included.';
try {
  const url = new URL(raw);
  if (url.protocol === 'http:' || url.protocol === 'https:') shown = url.href.slice(0, 2000);
} catch {
  /* Keep the fallback sentence. */
}
if (node) node.textContent = shown;
