import { useEffect, useState } from 'react';

/** Where the app is: the workspace list, or one workspace. */
export type Location = { page: 'home' } | { page: 'settings' } | { page: 'workspace'; id: string };

function read(): Location {
  if (window.location.pathname === '/settings') return { page: 'settings' };
  const match = /^\/w\/([^/]+)/.exec(window.location.pathname);
  return match?.[1] ? { page: 'workspace', id: decodeURIComponent(match[1]) } : { page: 'home' };
}

export function navigate(to: Location): void {
  const path =
    to.page === 'home'
      ? '/'
      : to.page === 'settings'
        ? '/settings'
        : `/w/${encodeURIComponent(to.id)}`;
  if (path !== window.location.pathname) window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function useLocation(): Location {
  const [location, setLocation] = useState(read);
  useEffect(() => {
    const update = () => setLocation(read());
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  return location;
}
