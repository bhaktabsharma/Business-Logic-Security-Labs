const root = document.documentElement;
root.dataset.theme = localStorage.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const flip = () => { localStorage.theme = root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; };
