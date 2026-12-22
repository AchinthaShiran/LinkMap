import { useCallback, useState } from 'react';
import { navigate } from '../router';
import { type Command, CommandMenu, useCommandShortcut } from './CommandMenu';
import { Sidebar } from './Sidebar';

/** Pages outside a workspace: sidebar, an optional command menu, and the page. */
export function Frame(props: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const open = useCallback(() => setMenu(true), []);
  useCommandShortcut(open);
  const commands: Command[] = [
    { id: 'home', label: 'Go to workspaces', icon: 'home', run: () => navigate({ page: 'home' }) },
    {
      id: 'settings',
      label: 'Open AI and agents settings',
      icon: 'settings',
      run: () => navigate({ page: 'settings' }),
    },
  ];
  return (
    <div className="shell home-shell">
      <Sidebar />
      <div className="workarea">
        <main>{props.children}</main>
      </div>
      {menu && <CommandMenu commands={commands} onClose={() => setMenu(false)} />}
    </div>
  );
}
