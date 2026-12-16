import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cx, fmtDate, initials } from '../../lib/utils';
import { ChangePasswordModal } from '../ChangePasswordModal';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon, type IconName } from '../Icon';
import { PwaControls } from '../PwaControls';
import { SchoolBadge } from '../SchoolBadge';
import { SignatureModal } from '../SignatureModal';
import { useToast } from '../toast';
import { Modal } from '../ui';

import type { MouseEvent as ReactMouseEvent } from 'react';

import type { AppNotification, PendingApproval, Role, SchoolPublicInfo } from '../../lib/types';

type NavItem = { to: string; label: string; icon: IconName; roles: Role[]; section: string };

const NAV: NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    icon: 'home',
    roles: ['ADMIN', 'TEACHER', 'STUDENT', 'PARENT'],
    section: 'Academic',
  },
  {
    to: '/grade-entry',
    label: 'Grade entry',
    icon: 'edit',
    roles: ['TEACHER', 'ADMIN'],
    section: 'Academic',
  },
  {
    to: '/grades',
    label: 'My grades',
    icon: 'book',
    roles: ['STUDENT', 'PARENT'],
    section: 'Academic',
  },
  {
    to: '/report-cards',
    label: 'Report cards',
    icon: 'file-text',
    roles: ['ADMIN', 'TEACHER', 'STUDENT', 'PARENT'],
    section: 'Academic',
  },
  {
    to: '/analytics',
    label: 'Analytics',
    icon: 'bar-chart',
    roles: ['ADMIN', 'TEACHER'],
    section: 'Academic',
  },
  {
    to: '/students',
    label: 'Students',
    icon: 'student',
    roles: ['ADMIN', 'TEACHER'],
    section: 'People',
  },
  { to: '/teachers', label: 'Teachers', icon: 'teacher', roles: ['ADMIN'], section: 'People' },
  { to: '/parents', label: 'Parents', icon: 'parent', roles: ['ADMIN'], section: 'People' },
  {
    to: '/approvals',
    label: 'Approvals',
    icon: 'check-circle',
    roles: ['ADMIN'],
    section: 'Operations',
  },
  {
    to: '/questions',
    label: 'Questions',
    icon: 'inbox',
    roles: ['TEACHER', 'ADMIN'],
    section: 'Operations',
  },
  {
    to: '/broadcast',
    label: 'Announcements',
    icon: 'megaphone',
    roles: ['ADMIN'],
    section: 'Operations',
  },
  { to: '/audit-logs', label: 'Audit logs', icon: 'shield', roles: ['ADMIN'], section: 'System' },
  { to: '/admin', label: 'Administration', icon: 'settings', roles: ['ADMIN'], section: 'System' },
  {
    to: '/my-profile',
    label: 'My profile',
    icon: 'users',
    roles: ['TEACHER', 'STUDENT'],
    section: 'System',
  },
];

const SECTIONS = ['Academic', 'People', 'Operations', 'System'];

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('sgs.theme', next ? 'dark' : 'light');
  };
  return (
    <button
      onClick={toggle}
      className="btn-ghost px-2.5 py-2"
      aria-label="Toggle theme"
      title="Toggle dark / light mode"
    >
      <Icon name={dark ? 'sun' : 'moon'} size={18} />
    </button>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearBusy, setClearBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const navigate = useNavigate();

  const load = async () => {
    try {
      const { data } = await api.get<{ data: AppNotification[]; unreadCount: number }>(
        '/notifications',
      );
      setItems(data.data);
      setUnread(data.unreadCount);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void load();
    const timer = setInterval(load, 60_000);
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      clearInterval(timer);
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const markRead = async (n: AppNotification) => {
    if (!n.isRead) {
      try {
        await api.patch(`/notifications/${n.id}/read`);
        setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
        setUnread((u) => Math.max(0, u - 1));
      } catch {
        /* ignore */
      }
    }
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  const markAll = async () => {
    await api.patch('/notifications/read-all');
    setItems((xs) => xs.map((x) => ({ ...x, isRead: true })));
    setUnread(0);
    toast('success', 'All notifications marked as read');
  };

  const remove = async (n: AppNotification) => {
    try {
      await api.delete(`/notifications/${n.id}`);
      setItems((xs) => xs.filter((x) => x.id !== n.id));
      if (!n.isRead) setUnread((u) => Math.max(0, u - 1));
      setDeletingId(null);
    } catch {
      toast('error', 'Could not delete the notification');
    }
  };

  const clearAll = async () => {
    setClearBusy(true);
    try {
      await api.delete('/notifications');
      setItems([]);
      setUnread(0);
      setConfirmClear(false);
      toast('success', 'All notifications cleared');
    } catch {
      toast('error', 'Could not clear notifications');
    } finally {
      setClearBusy(false);
    }
  };

  const pendingDelete = deletingId ? (items.find((x) => x.id === deletingId) ?? null) : null;

  return (
    <div className="relative" ref={ref}>
      <button
        className="btn-ghost relative min-w-10 px-2.5 py-2"
        onClick={() => {
          setOpen((o) => !o);
          if (!open) void load();
        }}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
      >
        <svg
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white ring-2 ring-white dark:ring-stone-900">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 shadow-lg shadow-brand-950/10 w-[min(20rem,calc(100vw-2rem))] overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-2.5 dark:border-stone-800">
            <span className="text-sm font-semibold text-stone-800 dark:text-stone-100">
              Notifications
            </span>
            <div className="flex items-center gap-3">
              {unread > 0 && (
                <button
                  className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300"
                  onClick={markAll}
                >
                  Mark all read
                </button>
              )}
              {items.length > 0 && (
                <button
                  className="text-xs text-stone-500 dark:text-stone-400 hover:text-rose-600"
                  onClick={() => setConfirmClear(true)}
                >
                  Clear all
                </button>
              )}
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 && (
              <div className="flex flex-col items-center gap-2 px-4 py-8 text-sm text-stone-500 dark:text-stone-400">
                <Icon name="bell" size={22} className="text-stone-300 dark:text-stone-600" />
                No notifications yet
              </div>
            )}
            {items.map((n) => (
              <div
                key={n.id}
                className={cx(
                  'group relative border-b border-stone-100 last:border-0 hover:bg-stone-50 dark:border-stone-800 dark:hover:bg-stone-800/60',
                  !n.isRead && 'bg-brand-50/70 dark:bg-brand-500/5',
                )}
              >
                <button
                  onClick={() => void markRead(n)}
                  className="block w-full px-4 py-3 pr-9 text-left"
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-stone-800 dark:text-stone-100">
                    {!n.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-gold-500" />}
                    {n.title}
                  </div>
                  <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                    {n.message}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                    {fmtDate(n.createdAt)}
                    {n.link && (
                      <span className="inline-flex items-center gap-1 font-semibold text-brand-700 dark:text-brand-300">
                        Open <Icon name="arrow-right" size={12} />
                      </span>
                    )}
                  </div>
                </button>
                <button
                  onClick={(e: ReactMouseEvent) => {
                    e.stopPropagation();
                    setDeletingId(n.id);
                  }}
                  title="Delete notification"
                  aria-label="Delete notification"
                  className="absolute right-2 top-2.5 rounded-md p-1 text-stone-300 transition hover:bg-rose-50 hover:text-rose-600 focus:opacity-100 dark:text-stone-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={!!pendingDelete}
        danger
        title="Delete notification"
        message={pendingDelete ? `Remove “${pendingDelete.title}”? This cannot be undone.` : ''}
        confirmText="Delete"
        onConfirm={() => {
          if (pendingDelete) void remove(pendingDelete);
        }}
        onCancel={() => setDeletingId(null)}
      />
      <ConfirmDialog
        open={confirmClear && items.length > 0 && !pendingDelete}
        danger
        busy={clearBusy}
        title="Clear all notifications"
        message={`Permanently delete all ${items.length} notification${items.length === 1 ? '' : 's'}? This cannot be undone.`}
        confirmText="Clear all"
        onConfirm={() => void clearAll()}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}

/** Short names so five tabs fit side by side on the narrowest phones. */
const TAB_LABELS: Record<string, string> = {
  '/': 'Home',
  '/grade-entry': 'Marks',
  '/grades': 'Grades',
  '/report-cards': 'Reports',
};

/** One bottom tab. The current one pops up out of the bar. */
function TabFace({
  icon,
  label,
  active,
  badge = 0,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  badge?: number;
}) {
  return (
    <>
      <span className={cx('tab-icon', active && 'tab-icon-active')}>
        <Icon name={icon} size={21} />
        {badge > 0 && (
          <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-gold-400 ring-2 ring-white dark:ring-stone-900">
            <span className="sr-only">{badge} waiting</span>
          </span>
        )}
      </span>
      <span
        className={cx(
          active
            ? 'font-semibold text-brand-800 dark:text-brand-200'
            : 'text-stone-600 dark:text-stone-400',
        )}
      >
        {label}
      </span>
    </>
  );
}

export function AppLayout() {
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [openQuestions, setOpenQuestions] = useState(0);
  const waiting: Record<string, number> = {
    '/approvals': pendingApprovals,
    '/questions': openQuestions,
  };

  const links = NAV.filter((n) => user && n.roles.includes(user.role));
  const [school, setSchool] = useState<SchoolPublicInfo | null>(null);
  const fetchSchool = () =>
    api
      .get<SchoolPublicInfo>('/school/public')
      .then((r) => setSchool(r.data))
      .catch(() => undefined);
  useEffect(() => {
    void fetchSchool();
  }, []);
  useEffect(() => {
    const handler = () => void fetchSchool();
    window.addEventListener('school-updated', handler);
    return () => window.removeEventListener('school-updated', handler);
  }, []);

  // Live count of grade submissions awaiting admin approval (sidebar badge).
  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    let cancelled = false;
    const loadCount = () =>
      api
        .get<{ data: PendingApproval[] }>('/grades/pending-approvals')
        .then((r) => {
          if (!cancelled) setPendingApprovals(r.data.data.length);
        })
        .catch(() => undefined);
    loadCount();
    const timer = setInterval(loadCount, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user?.role, location.pathname]);

  // Questions about marks waiting for this teacher (or any teacher, for admins).
  useEffect(() => {
    if (user?.role !== 'ADMIN' && user?.role !== 'TEACHER') return;
    let cancelled = false;
    const loadCount = () =>
      api
        .get<{ openCount: number }>('/mark-questions?status=open')
        .then((r) => {
          if (!cancelled) setOpenQuestions(r.data.openCount);
        })
        .catch(() => undefined);
    void loadCount();
    const timer = setInterval(loadCount, 60_000);
    window.addEventListener('questions-changed', loadCount);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('questions-changed', loadCount);
    };
  }, [user?.role]);

  // Dynamically update document title based on route and school context
  useEffect(() => {
    const titleMap: Record<string, string> = {
      '/': 'Dashboard',
      '/grade-entry': 'Grade entry',
      '/approvals': 'Approvals',
      '/questions': 'Questions',
      '/students': 'Students',
      '/teachers': 'Teachers',
      '/parents': 'Parents',
      '/grades': 'My grades',
      '/my-profile': 'My profile',
      '/report-cards': 'Report cards',
      '/analytics': 'Analytics',
      '/audit-logs': 'Audit logs',
      '/admin': 'Administration',
      '/announcements': 'Announcements',
      '/broadcast': 'Announcements',
    };
    const prefix = titleMap[location.pathname] || 'School Portal';
    const schoolName = school?.name || 'School Portal';
    document.title = `${prefix} | ${schoolName}`;
  }, [school, location.pathname]);

  const sidebar = (
    <div className="flex h-full flex-col bg-brand-900 text-brand-100">
      {/* Brand block */}
      <div className="flex items-center gap-3 px-4 pb-3 pt-5">
        <SchoolBadge name={school?.name} hasBadge={school?.hasBadge} />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 font-display text-base font-semibold leading-tight text-white">
            {school?.name ?? 'School Portal'}
          </div>
          {school?.motto && (
            <p className="mt-1 line-clamp-2 text-xs leading-snug text-brand-200">{school.motto}</p>
          )}
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-3" aria-label="Main">
        {SECTIONS.map((section) => {
          const items = links.filter((n) => n.section === section);
          if (items.length === 0) return null;
          return (
            <div key={section} className="mb-1">
              <div className="nav-section">{section}</div>
              {items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.to === '/'}
                  className={({ isActive }) =>
                    cx('navlink-sidebar', isActive && 'navlink-sidebar-active')
                  }
                >
                  <Icon name={n.icon} size={18} />
                  <span className="flex-1">{n.label}</span>
                  {(waiting[n.to] ?? 0) > 0 && (
                    <span
                      className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-gold-300 px-1.5 text-xs font-bold text-brand-950"
                      title={`${waiting[n.to]} waiting`}
                    >
                      {waiting[n.to]! > 99 ? '99+' : waiting[n.to]}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-white/10 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-700 text-xs font-bold text-white">
            {initials(user?.name ?? '?')}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-white">{user?.name}</div>
            <button
              className="text-xs text-brand-200 underline-offset-2 hover:text-white hover:underline"
              onClick={() => setPasswordOpen(true)}
            >
              Change password
            </button>
          </div>
          <button
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-brand-100 transition-colors hover:bg-white/10 hover:text-white"
            title="Sign out"
            aria-label="Sign out"
            onClick={() => void logout().then(() => navigate('/login'))}
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );

  const mobilePrimary = links
    .filter((n) => ['/', '/grades', '/grade-entry', '/students', '/report-cards'].includes(n.to))
    .slice(0, 4);
  const mobileMore = links.filter((n) => !mobilePrimary.includes(n));
  const onMorePage = mobileMore.some((n) => location.pathname.startsWith(n.to));

  const signOut = () => void logout().then(() => navigate('/login'));

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="btn-primary sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 bg-brand-900 lg:block">
        {sidebar}
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0 lg:pl-60">
        <header className="sticky top-0 z-20 flex items-center gap-1 border-b border-stone-200 bg-stone-100 px-2 py-1.5 dark:border-stone-800 dark:bg-stone-950 sm:px-4 lg:px-8">
          <div className="mx-1 lg:hidden">
            <SchoolBadge name={school?.name} hasBadge={school?.hasBadge} className="h-9 w-9" />
          </div>
          <div className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-800 dark:text-stone-100 lg:hidden">
            {school?.name ?? 'School Portal'}
          </div>
          <div className="hidden flex-1 text-sm text-stone-600 dark:text-stone-400 lg:block">
            {school?.academicYear && `Academic year ${school.academicYear}`}
          </div>
          <PwaControls />
          {hasRole('TEACHER', 'ADMIN') && (
            <button
              className="btn-ghost min-h-11 min-w-11 px-2.5"
              title="Signature printed on report cards"
              aria-label="My digital signature"
              onClick={() => setSignatureOpen(true)}
            >
              <Icon name="pen" size={18} />
              <span className="hidden lg:inline">My signature</span>
            </button>
          )}
          <NotificationBell />
          <ThemeToggle />
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 focus:outline-hidden sm:px-6 lg:px-8 lg:py-7"
        >
          <Outlet />
        </main>
        <nav
          className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white pb-safe dark:border-stone-800 dark:bg-stone-900 lg:hidden"
          aria-label="Primary"
        >
          <div className="mx-auto flex max-w-xl px-1">
            {mobilePrimary.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} className="tab">
                {({ isActive }) => (
                  <TabFace
                    icon={n.icon}
                    label={TAB_LABELS[n.to] ?? n.label}
                    active={isActive && !moreOpen}
                  />
                )}
              </NavLink>
            ))}
            <button
              type="button"
              className="tab"
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(true)}
            >
              <TabFace
                icon="menu"
                label="More"
                active={moreOpen || onMorePage}
                badge={pendingApprovals + openQuestions}
              />
            </button>
          </div>
        </nav>

        <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
          {mobileMore.length > 0 && (
            <ul className="grid grid-cols-3 gap-2">
              {mobileMore.map((n) => (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    onClick={() => setMoreOpen(false)}
                    className={({ isActive }) =>
                      cx(
                        'relative flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-lg px-1 py-3 text-center text-[13px] font-medium leading-tight transition-transform active:scale-95',
                        isActive
                          ? 'bg-brand-700 text-white dark:bg-brand-600'
                          : 'bg-stone-100 text-stone-800 dark:bg-stone-800 dark:text-stone-100',
                      )
                    }
                  >
                    <Icon name={n.icon} size={22} />
                    {n.label}
                    {(waiting[n.to] ?? 0) > 0 && (
                      <span className="absolute right-2 top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold-300 px-1.5 text-xs font-bold text-brand-950">
                        {waiting[n.to]! > 99 ? '99+' : waiting[n.to]}
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
          <div
            className={cx(
              'flex flex-wrap items-center gap-3',
              mobileMore.length > 0 && 'mt-4 border-t border-stone-200 pt-4 dark:border-stone-800',
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-stone-900 dark:text-white">
                {user?.name}
              </div>
              <div className="text-sm capitalize text-stone-600 dark:text-stone-400">
                {user?.role.toLowerCase()}
              </div>
            </div>
            <button
              className="btn-ghost"
              onClick={() => {
                setMoreOpen(false);
                setPasswordOpen(true);
              }}
            >
              Change password
            </button>
            <button className="btn-secondary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </Modal>
        <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
        <SignatureModal open={signatureOpen} onClose={() => setSignatureOpen(false)} />
      </div>
    </div>
  );
}
