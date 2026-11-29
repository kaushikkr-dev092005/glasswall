import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  Bell,
  ChartNoAxesCombined,
  Check,
  CircleUserRound,
  Clock3,
  Database,
  FlaskConical,
  History,
  LayoutGrid,
  LogOut,
  Moon,
  Search,
  Settings2,
  ShieldCheck,
  SquareStack,
  Sun,
  Workflow,
} from 'lucide-react';

export const sections = [
  { key: 'overview', title: 'Overview', icon: LayoutGrid },
  { key: 'pipeline', title: 'Inference pipeline', icon: Workflow },
  { key: 'privacy', title: 'Privacy firewall', icon: ShieldCheck },
  { key: 'performance', title: 'Performance', icon: ChartNoAxesCombined },
  { key: 'history', title: 'Analysis history', icon: History },
  { key: 'settings', title: 'Settings', icon: Settings2 },
] as const;
export type View = (typeof sections)[number]['key'];
export type Theme = 'dark' | 'light';
type Profile = { email?: string | null; status: string; onAccount: () => void };
export function useConsoleTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem('glasswall-console-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem('glasswall-console-theme', next);
    } catch {
      /* Theme still applies in this tab. */
    }
  }
  return { theme, toggle };
}
export function ThemeToggle({ theme, toggle }: { theme: Theme; toggle: () => void }) {
  return (
    <button
      className="round"
      aria-label={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme'}
      title={'Current theme: ' + theme}
      onClick={toggle}
    >
      {theme === 'dark' ? <Sun /> : <Moon />}
    </button>
  );
}
function Avatar({ email }: Pick<Profile, 'email'>) {
  return (
    <span className="avatar" aria-hidden="true">
      {email ? email.slice(0, 1).toUpperCase() : <CircleUserRound />}
    </span>
  );
}
export function Rail({
  view,
  navigate,
  email,
  onAccount,
  onSignOut,
}: Profile & { view: View; navigate: (v: View) => void; onSignOut: () => void }) {
  return (
    <nav className="rail" aria-label="Console views">
      {sections.map(({ key, title, icon: Icon }) => (
        <button
          key={key}
          onClick={() => navigate(key)}
          aria-label={title}
          title={title}
          aria-current={view === key ? 'page' : undefined}
          className={'rail-item rail-' + key}
        >
          <i>
            <Icon />
          </i>
          <span>{title}</span>
        </button>
      ))}
      <button
        className="rail-item rail-extra"
        onClick={onSignOut}
        disabled={!email}
        aria-label="Sign out of Firebase"
        title={email ? 'Sign out of Firebase' : 'Sign in to use this action'}
      >
        <i>
          <LogOut />
        </i>
        <span>Sign out</span>
      </button>
      <button
        className="rail-item rail-extra"
        onClick={onAccount}
        aria-label="Open profile"
        title="Open profile"
      >
        <Avatar email={email} />
        <span>Profile</span>
      </button>
    </nav>
  );
}
export function TopBar({
  children,
  navigate,
  theme,
  toggle,
  onLab,
  alerts,
  email,
  status,
  onAccount,
}: Profile & {
  children: ReactNode;
  navigate: (view: View) => void;
  theme: Theme;
  toggle: () => void;
  onLab: () => void;
  alerts: string[];
}) {
  const [panel, setPanel] = useState<'search' | 'alerts'>();
  const [query, setQuery] = useState('');
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const matches = sections.filter((section) => section.title.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => {
    if (!panel) return;
    if (panel === 'search') searchInput.current?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) setPanel(undefined);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPanel(undefined);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [panel]);
  function choose(v: View) {
    navigate(v);
    setPanel(undefined);
    setQuery('');
    trigger.current?.focus();
  }
  return (
    <header ref={header} className="topbar">
      <a className="brand" href="/" aria-label="GlassWall home">
        <span className="brand-mark">
          <SquareStack />
        </span>
        GlassWall
      </a>
      <div className="control-pill">
        {children}
        <button
          className="round search-trigger"
          aria-label="Search console"
          aria-expanded={panel === 'search'}
          onClick={(e) => {
            trigger.current = e.currentTarget;
            setPanel(panel === 'search' ? undefined : 'search');
          }}
        >
          <Search />
        </button>
      </div>
      <div className="top-actions">
        <button className="round" aria-label="Fixture lab" title="Fixture lab" onClick={onLab}>
          <FlaskConical />
        </button>
        <ThemeToggle theme={theme} toggle={toggle} />
        <button
          className="round alert-trigger"
          aria-label="Notifications"
          aria-expanded={panel === 'alerts'}
          title="Notifications"
          onClick={(e) => {
            trigger.current = e.currentTarget;
            setPanel(panel === 'alerts' ? undefined : 'alerts');
          }}
        >
          <Bell />
          {alerts.length > 0 && <i />}
        </button>
        <button className="profile" onClick={onAccount} aria-label={'Firebase connection: ' + status}>
          <Avatar email={email} />
          <span>
            <small>Firebase connection</small>
            <b>{status}</b>
          </span>
        </button>
      </div>
      {panel === 'search' && (
        <div className="shell-popup search-popup">
          <input
            ref={searchInput}
            aria-label="Find a console view"
            placeholder="Find a view…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches[0]) choose(matches[0].key);
            }}
          />
          {matches.map(({ key, title, icon: Icon }) => (
            <button key={key} onClick={() => choose(key)}>
              <Icon />
              {title}
              {key === 'overview' && <Activity />}
            </button>
          ))}
          {!matches.length && <p>No matching views.</p>}
        </div>
      )}
      {panel === 'alerts' && (
        <div className="shell-popup alert-popup">
          <strong>Notifications</strong>
          {alerts.length ? (
            alerts.map((a) => (
              <p key={a}>
                <Clock3 />
                {a}
              </p>
            ))
          ) : (
            <p>
              <Check />
              No alerts in this selection.
            </p>
          )}
          <button onClick={() => choose('history')}>
            <Database />
            View analysis history
          </button>
        </div>
      )}
    </header>
  );
}
