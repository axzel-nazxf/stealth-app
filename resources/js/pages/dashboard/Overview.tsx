import { Form, Head, Link } from '@inertiajs/react';
import {
  Activity,
  Search,
  Bell,
  Boxes,
  CircleAlert,
  CreditCard,
  Database,
  Globe,
  HardDrive,
  LifeBuoy,
  ListOrdered,
  Rocket,
  ScrollText,
  Server,
  Shield,
  UsersRound,
  Wallet,
  type LucideIcon,
  Check,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  SlidersHorizontal,
  Settings2,
  Sun,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useId, useState } from 'react';
import { PageSearch } from './WorkspaceTools';
import { motion, useReducedMotion } from 'motion/react';
import { StealthMark } from '../../components/StealthMark';
import {
  DashboardSection,
  type Section,
  type SectionData,
} from './DashboardSection';
import { Modal } from './Modal';
import { WorkspaceProjects, type Workspace } from './WorkspaceProjects';
import Support from './support/Support';
import './dashboard.css';
import './workspace-design.css';
import './sidebar.css';
import './insights.css';

type Props = SectionData & {
  name: string;
  auth: { name: string; email: string; role: 'admin' | 'customer' };
  navigation: { label: string; sections: Section[] }[];
  workspace?: Workspace;
};

const sectionIcons: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  projects: Boxes,
  deployments: Rocket,
  storage: HardDrive,
  databases: Database,
  domains: Globe,
  monitoring: Activity,
  notifications: Bell,
  'activity-logs': ScrollText,
  billing: CreditCard,
  settings: Settings2,
  support: LifeBuoy,
  incidents: CircleAlert,
  services: Boxes,
  'build-queue': ListOrdered,
  customers: UsersRound,
  infrastructure: Server,
  finance: Wallet,
  'system-settings': Shield,
  'admin-activity': ScrollText,
};

const themes = [
  { value: 'system', name: 'System', Icon: Monitor },
  { value: 'light', name: 'Light', Icon: Sun },
  { value: 'dark', name: 'Dark', Icon: Moon },
];

function Sidebar({
  navigation,
  current,
  auth,
  close,
  open,
}: Pick<Props, 'navigation' | 'auth'> & {
  current: string;
  close: () => void;
  open: (dialog: 'Preferences' | 'Account') => void;
}) {
  const [folded, setFolded] = useState<string[]>([]);
  const id = useId();
  const reduced = useReducedMotion();
  const initials = auth.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
  return (
    <>
      <nav aria-label="Workspace">
        {navigation.map((group, index) => {
          const expanded = !folded.includes(group.label);
          const controls = id + '-' + index;
          return (
            <div className="sd-nav-group" key={group.label}>
              <button
                type="button"
                className="sd-group-toggle"
                aria-expanded={expanded}
                aria-controls={controls}
                onClick={() =>
                  setFolded(
                    expanded
                      ? [...folded, group.label]
                      : folded.filter((label) => label !== group.label),
                  )
                }
              >
                {group.label}
                <ChevronDown aria-hidden="true" />
              </button>
              <div id={controls} className="sd-group-links">
                {group.sections.map((item) => {
                  const Icon = sectionIcons[item.key];
                  const active = item.key === current;
                  const detail =
                    item.key === 'billing' ? 'Estimate only' : item.status;
                  return (
                    <Link
                      key={item.key}
                      href={item.url}
                      aria-current={active ? 'page' : undefined}
                      aria-label={item.title}
                      aria-description={detail}
                      title={detail ? item.title + ' · ' + detail : item.title}
                      data-initial-focus={active ? '' : undefined}
                      onClick={close}
                      onSuccess={() =>
                        document
                          .getElementById('sd-content')
                          ?.focus({ preventScroll: true })
                      }
                    >
                      <Icon aria-hidden="true" />
                      <span>{item.title}</span>
                      {active && (
                        <motion.i
                          aria-hidden="true"
                          className="sd-nav-highlight"
                          layoutId={id + '-current'}
                          transition={{
                            duration: reduced ? 0 : 0.18,
                            ease: 'easeOut',
                          }}
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="sd-bottom">
        <button
          type="button"
          className="sd-profile"
          aria-label="Account"
          title="Account"
          onClick={() => open('Account')}
        >
          <span className="sd-avatar" aria-hidden="true">
            {initials}
          </span>
          <span className="sd-profile-info">
            <span>{auth.name}</span>
            <small>
              {auth.role === 'admin' ? 'Administrator' : 'Personal workspace'}
            </small>
          </span>
        </button>
        <button
          type="button"
          className="sd-preferences"
          aria-label="Preferences"
          title="Preferences"
          onClick={() => open('Preferences')}
        >
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

export default function Overview({
  name,
  auth,
  workspace,
  navigation,
  ...sectionData
}: Props) {
  const admin = auth.role === 'admin';
  const section = sectionData.section;
  const project = workspace?.project;
  const Icon = sectionIcons[section.key];
  const [collapsed, setCollapsed] = useState(false);
  const [dialog, setDialog] = useState<
    'Menu' | 'Preferences' | 'Account' | 'Search pages'
  >();
  const { theme, setTheme } = useTheme();
  const close = () => setDialog(undefined);
  useEffect(() => {
    try {
      setCollapsed(
        sessionStorage.getItem('stealth:compact-sidebar') === 'true',
      );
    } catch {
      setCollapsed(false);
    }
    const desktop = window.matchMedia('(min-width: 901px)');
    function closeDrawer() {
      if (desktop.matches)
        setDialog((current) => (current === 'Menu' ? undefined : current));
    }
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        setDialog('Search pages');
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);
  const sidebar = (
    <Sidebar
      navigation={navigation}
      current={section.key}
      auth={auth}
      close={close}
      open={setDialog}
    />
  );
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  function toggleRail() {
    setCollapsed(!collapsed);
    try {
      sessionStorage.setItem('stealth:compact-sidebar', String(!collapsed));
    } catch {
      // The toggle still works when browser storage is blocked.
    }
  }

  return (
    <div
      className="sd sd-redesign"
      data-collapsed={collapsed}
      data-dashboard-role={auth.role}
      data-palette="graphite"
    >
      <Head title={project?.name ?? section.title} />
      <a className="sd-skip" href="#sd-content">
        Skip to dashboard content
      </a>
      <header className="sd-topbar">
        <div className="sd-topbar-brand">
          <button
            className="sd-menu"
            aria-label="Open menu"
            data-focus-return
            onClick={() => setDialog('Menu')}
          >
            <Menu aria-hidden="true" />
          </button>
          <Link href="/" aria-label={name} className="sd-wordmark">
            <StealthMark />
            <span>{name}</span>
          </Link>
          <button
            className="sd-rail-toggle"
            aria-label="Toggle sidebar"
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={toggleRail}
          >
            <ToggleIcon aria-hidden="true" />
          </button>
        </div>
        <div className="sd-topbar-content">
          <span className="wi-workspace-icon">
            <Boxes aria-hidden="true" />
          </span>
          <span className="sd-workspace-label">
            {admin ? 'Admin console' : 'Personal workspace'}
          </span>
          <ChevronRight aria-hidden="true" />
          {project ? (
            <Link href="/dashboard">{section.title}</Link>
          ) : (
            <b>{section.title}</b>
          )}
          {project && (
            <>
              <ChevronRight className="sd-project-crumb" aria-hidden="true" />
              <span className="sd-project-crumb">{project.name}</span>
            </>
          )}
          <button
            className="sd-search"
            aria-label="Search pages"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={() => setDialog('Search pages')}
          >
            <Search aria-hidden="true" />
            <span>Search pages</span>
            <kbd>Ctrl K</kbd>
          </button>
          <Link
            className="wi-inbox"
            href={admin ? '/admin/support' : '/dashboard/notifications'}
            aria-label={admin ? 'Review support inbox' : 'View notifications'}
            title={admin ? 'Support inbox' : 'Notifications'}
          >
            {admin ? <LifeBuoy /> : <Bell />}
          </Link>
        </div>
      </header>
      <aside className="sd-rail">{sidebar}</aside>
      <div className="sd-body">
        <div id="sd-content" className="sd-content" tabIndex={-1}>
          {section.key === 'projects' ? (
            <WorkspaceProjects {...workspace} />
          ) : section.key === 'support' ? (
            <Support admin={admin} workspace="Personal workspace" />
          ) : (
            <DashboardSection
              {...sectionData}
              auth={auth}
              Icon={Icon}
              openPreferences={() => setDialog('Preferences')}
            />
          )}
        </div>
      </div>
      {dialog && (
        <Modal
          key={dialog}
          title={dialog}
          heading={
            dialog === 'Menu' ? (
              <Link className="sd-wordmark" href="/" onClick={close}>
                <StealthMark />
                {name}
              </Link>
            ) : undefined
          }
          close={close}
          variant={dialog === 'Menu' ? 'menu' : 'dialog'}
        >
          {dialog === 'Menu' && sidebar}
          {dialog === 'Search pages' && (
            <PageSearch
              sections={navigation.flatMap((group) => group.sections)}
              close={close}
            />
          )}
          {dialog === 'Account' && (
            <>
              <div className="sd-identity">
                <b>{auth.name}</b>
                <p>{auth.email}</p>
              </div>
              <Link
                className="sd-border"
                href={admin ? '/admin/system-settings' : '/dashboard/settings'}
                onClick={close}
              >
                <Settings2 />
                Account settings
              </Link>
              <Form action="/logout" method="post" disableWhileProcessing>
                <button className="sd-border" type="submit" data-initial-focus>
                  <LogOut aria-hidden="true" /> Sign out
                </button>
              </Form>
            </>
          )}
          {dialog === 'Preferences' && (
            <>
              <p>Appearance</p>
              {themes.map(({ value, name, Icon }) => (
                <button
                  className="sd-option"
                  key={value}
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                >
                  <Icon aria-hidden="true" />
                  {name}
                  {theme === value && <Check aria-hidden="true" />}
                </button>
              ))}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
