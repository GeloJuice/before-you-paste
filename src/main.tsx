import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App';
import './styles.css';

function applyInitialTheme(): void {
  let theme: 'dark' | 'light' = 'dark';
  try {
    const saved = localStorage.getItem('byp-theme');
    if (saved === 'dark' || saved === 'light') theme = saved;
    else if (!window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'light';
  } catch {
    theme = 'dark';
  }
  document.documentElement.dataset.theme = theme;
}

applyInitialTheme();

const root = document.getElementById('app');
if (root) render(<App />, root);

if ('serviceWorker' in navigator) {
  registerSW({ immediate: true });
}
