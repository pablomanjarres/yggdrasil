import { useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight, BookOpen, Box, ChevronDown, ChevronsUpDown, CircleHelp, Database, FileInput,
  Home, Link2, Menu, Moon, PanelLeft, Plus, Settings2, Sun, Undo2, X, GitBranch, MessageSquare, SquarePen } from 'lucide-react';
import light from '../../brand/lockup-horizontal.svg';
import night from '../../brand/lockup-dark.svg';
import { Badge } from './bench/Appearance';
import { appearance } from './bench/layout';
import { deck } from './bench/engine';
import { hosted, openSource } from './host';
import { visiblePlugins } from '../../src/store';
import type { Desk } from './useDesk';

export function JiraMark() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="#357bea">
    <path d="M1 15h8a2 2 0 0 1 2 2v6a5 5 0 0 1-5-5 5 5 0 0 1-5-3Z" />
    <path d="M5 8h10q2 0 2 2v9a5 5 0 0 1-5-5v-1H10a5 5 0 0 1-5-5Z" />
    <path d="M10 1h11q2 0 2 2v11a5 5 0 0 1-5-5V6h-3a5 5 0 0 1-5-5Z" />
  </svg>;
}

export function Shell({ d, children }: { d: Desk; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(!hosted);
  const [menu, setMenu] = useState(false);
  const { workspace, setPanel, page, active, setPage } = d;
  const tools = visiblePlugins(workspace).filter(p => !workspace.disabled.includes(p.id));
  const pinned = hosted ? [] : deck(workspace).filter(t => t.enabled && appearance(t).shortcut);
  const person = hosted ? 'My workspace' : d.profile === 'alex' ? 'Alex Morgan' : 'Sam Rivera';
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
      if (e.altKey && e.code === 'KeyN' && !d.panel) { e.preventDefault(); d.create(); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [d]);
  function close() { setMenu(false); }
  return <div className={'app' + (d.dark ? ' dark' : '') + (collapsed ? ' collapsed' : '') + (menu ? ' expanded' : '')}
    data-color={workspace.accent} data-density={workspace.density}>
    {menu && <button aria-label="Close menu" className="shade" onClick={close} />}
    <aside onClick={close}>
      <div className="brand"><img src={(d.dark ? night : light).src} alt="Yggdrasil" />
        <button className="icon" aria-label="Collapse sidebar" onClick={() => setCollapsed(true)}><PanelLeft/></button>
      </div>
      <button className="new-tool" onClick={d.create}><Plus/>{page === 'bench' ? 'Add plugin' : 'New tool'}<kbd>⌥ N</kbd></button>
      <nav>
        {!hosted && <button aria-current={page === 'bench' ? 'page' : undefined}
          onClick={() => setPage('bench')}><MessageSquare/>Chat</button>}
        <button aria-current={page === 'home' && !active ? 'page' : undefined}
          onClick={() => { setPage('home'); d.setActive(''); }}><Home/>{hosted ? 'Workspace' : 'Jira workspace'}</button>
        <button aria-current={page === 'tools' ? 'page' : undefined} onClick={() => setPage('tools')}>
          <Box/>{hosted ? 'My tools' : 'Jira tools'}{workspace.plugins.length > 0 && <small>{workspace.plugins.length}</small>}
        </button>
        <button onClick={() => setPanel('import')}><FileInput/>Import plugin</button>
      </nav>
      <nav className="grow overflow-auto">
        {!!pinned.length && <h3>Pinned plugins</h3>}
        {pinned.map(t => <button key={t.id} onClick={() => {
          setPage('bench');
          d.selectShortcut(t.id);
        }}><Badge t={t}/><span className="truncate">{t.name}</span></button>)}
        <h3>Jira shortcuts</h3>
        {tools.map(p => <button key={p.id} aria-current={page === 'home' && active === p.id ? 'page' : undefined}
          onClick={() => d.refresh(d.key, p.id)}><Box/><span className="truncate">{p.name}</span></button>)}
        <button onClick={() => d.refresh(d.key, '')}><Link2/>All links</button>
        {!tools.length && <button className="subtle" onClick={() => d.edit()}><Plus/>Add a shortcut</button>}
      </nav>
      <nav>
        {d.revision > 0 && <button onClick={d.undo}><Undo2/>Undo change<small>v{d.revision}</small></button>}
        <button onClick={() => setPanel('help')}><CircleHelp/>Quick guide</button>
        <button onClick={() => setPanel('settings')}><Settings2/>Settings</button>
      </nav>
      <button className="profile" onClick={() => setPanel(hosted ? 'settings' : 'profile')}>
        <span className="avatar">{hosted ? 'Y' : d.profile === 'alex' ? 'AM' : 'SR'}</span>
        <span>{person}<small>{hosted ? 'Only you' : 'Local workspace'}</small></span>
        {!hosted && <ChevronsUpDown/>}
      </button>
    </aside>
    <main>
      <header>
        <button className="icon mobile" aria-label="Open navigation" onClick={() => setMenu(true)}><Menu/></button>
        {collapsed && <button className="icon desktop" aria-label="Show sidebar" onClick={() => setCollapsed(false)}><PanelLeft/></button>}
        {page === 'bench' ? <button className="context" onClick={() => setPanel('profile')}>
          {collapsed ? <img className="mini-brand" src={(d.dark ? night : light).src} alt="Yggdrasil"/> : <GitBranch/>}
          <span>{person}</span><ChevronDown/>
        </button> : <button className="context" onClick={() => d.locked ? openSource(d.key) : setPanel('issue')}>
          <JiraMark/><strong>{d.key || 'Select issue'}</strong>
          {d.data && <span className="truncate">{d.data.issue.summary}</span>}
          {d.locked ? <ArrowUpRight/> : <ChevronDown/>}
        </button>}
        {page === 'bench' && <button className="icon" aria-label="New chat" title="New chat" onClick={d.newThread}><SquarePen/></button>}
        <div className="flex-1"/>
        {d.draft && <button className="draft" aria-label="Review draft" onClick={() => setPanel('preview')}><BookOpen/>Draft</button>}
        {!hosted && page !== 'bench' && <button className="sample" onClick={() => setPanel('profile')}><Database/>Sample data</button>}
        <button className="icon" aria-label={d.dark ? 'Light mode' : 'Dark mode'} onClick={() => {
          d.setDark(!d.dark);
          if (!hosted) localStorage.setItem('ygg.theme', d.dark ? 'light' : 'dark');
        }}>{d.dark ? <Sun/> : <Moon/>}</button>
      </header>
      {children}
    </main>
  </div>;
}

export function Notice({ d }: { d: Desk }) {
  if (!d.notice) return null;
  return <div role="status" className={'notice' + (d.notice.error ? ' error' : '')}>
    {d.notice.text}
    {d.notice.error ? <button onClick={() => d.key ? d.refresh() : location.reload()}>Try again</button> :
      d.revision > 0 && <button onClick={d.undo}>Undo</button>}
    <button className="icon" aria-label="Dismiss" onClick={() => d.setNotice(undefined)}><X/></button>
  </div>;
}
