import { useEffect, useState } from 'react';

/** Where the app is: the workspace list, or one workspace. */
export type Location =
  | { page: 'home' }
  | { page: 'settings' }
  | { page: 'audit' }
  | { page: 'account' }
  | { page: 'workspace'; id: string };

function read(): Location {
  if (window.location.pathname === '/settings') return { page: 'settings' };
  if (window.location.pathname === '/audit') return { page: 'audit' };
  if (window.location.pathname === '/account') return { page: 'account' };
  const match = /^\/w\/([^/]+)/.exec(window.location.pathname);
  return match?.[1] ? { page: 'workspace', id: decodeURIComponent(match[1]) } : { page: 'home' };
}

export function navigate(to: Location): void {
  const path =
    to.page === 'workspace'
      ? `/w/${encodeURIComponent(to.id)}`
      : to.page === 'home'
        ? '/'
        : `/${to.page}`;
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
