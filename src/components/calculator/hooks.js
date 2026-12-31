import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

const VIEWS = ['calculator', 'optimization', 'reference'];
const readView = () => {
  const id = window.location.hash.slice(1);
  return VIEWS.includes(id) ? id : 'calculator';
};

/** Current page, kept in the URL hash so pages can be linked and the back button works. */
export function useView() {
  const [view, setView] = useState(readView);
  useEffect(() => {
    const handleChange = () => setView(readView());
    window.addEventListener('hashchange', handleChange);
    return () => window.removeEventListener('hashchange', handleChange);
  }, []);
  // Layout effect: it must run before the tour scrolls to an element of the new page
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  const navigate = useCallback((id) => {
    if (readView() !== id) window.location.hash = id;
    setView(id);
  }, []);
  return [view, navigate];
}

/** Light or dark. Follows the system until the visitor chooses. index.html sets it before first paint. */
export function useTheme() {
  const [theme, setTheme] = useState(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event) => {
      if (!localStorage.getItem('azurePTUTheme')) setTheme(event.matches ? 'dark' : 'light');
    };
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('azurePTUTheme', next);
    setTheme(next);
  };
  return [theme, toggle];
}

/** True below the width where wide layouts stop fitting. */
export function useIsNarrow() {
  const [query] = useState(() => window.matchMedia('(max-width: 639px)'));
  const [narrow, setNarrow] = useState(query.matches);
  useEffect(() => {
    const handleChange = (event) => setNarrow(event.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, [query]);
  return narrow;
}
