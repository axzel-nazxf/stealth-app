import { Form, Head, Link } from '@inertiajs/react';
import {
  Activity,
  Clock3,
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
  PanelLeft,
  Settings2,
  Sun,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useState } from 'react';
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
  const [dialog, setDialog] = useState<'Menu' | 'Preferences' | 'Account'>();
  const { theme, setTheme } = useTheme();
  const close = () => setDialog(undefined);
  const sidebar = (
    <>
      <nav aria-label="Workspace">
        {navigation.map((group) => (
          <div className="sd-nav-group" key={group.label}>
            <small>{group.label}</small>
            {group.sections.map((item) => {
              const Icon = sectionIcons[item.key];
              const active = item.key === section.key;
              return (
                <Link
                  key={item.key}
                  href={item.url}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.title}
                  aria-description={item.status}
                  title={
                    item.status ? `${item.title} · ${item.status}` : item.title
                  }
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
                  {item.status === 'Unavailable' && (
                    <span className="sd-nav-status" aria-hidden="true">
                      <Clock3 />
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="sd-bottom">
        <button
          aria-label="Preferences"
          onClick={() => setDialog('Preferences')}
        >
          <Settings2 aria-hidden="true" />
          <span>Preferences</span>
        </button>
        <button aria-label="Account" onClick={() => setDialog('Account')}>
          <i aria-hidden="true">{Array.from(auth.name)[0]}</i>
          <span>{auth.name}</span>
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </>
  );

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
            onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeft aria-hidden="true" />
          </button>
        </div>
        <div className="sd-topbar-content">
          {!admin && (
            <>
              <span className="sd-workspace-label">Personal workspace</span>
              <ChevronRight aria-hidden="true" />
            </>
          )}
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
          close={close}
          variant={dialog === 'Menu' ? 'menu' : 'dialog'}
        >
          {dialog === 'Menu' && sidebar}
          {dialog === 'Account' && (
            <>
              <div className="sd-identity">
                <b>{auth.name}</b>
                <p>{auth.email}</p>
              </div>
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
