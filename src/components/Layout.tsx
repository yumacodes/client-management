import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, ChevronsLeft, ChevronsRight, LayoutDashboard, LineChart, LogOut, Search, Settings, ScrollText, BarChart3, CalendarClock,
  Menu, Lock, Building2, Network,
} from 'lucide-react'
import { resources } from '../resources'
import { logout } from '../lib/auth'
import { useAsync, usePref, useSession, useSettings } from '../lib/hooks'
import { q } from '../lib/db'
import { session } from '../lib/session'
import { cx } from './ui'
import { SearchPalette } from './SearchPalette'
import { ReminderList } from './ReminderList'

const R = resources
const NAV: { group: string; items: { to: string; label: string; icon: typeof Bell }[] }[] = [
  { group: 'Overview', items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }] },
  { group: 'Business', items: [R.clients, R.projects, R.applications, R.tasks].map((r) => ({ to: r.path, label: r.title, icon: r.icon })) },
  {
    group: 'Infrastructure', items: [
      ...[R.domains, R.hosting, R.credentials, R.deployments].map((r) => ({ to: r.path, label: r.title, icon: r.icon })),
      { to: R.infrastructure.path, label: 'Resources', icon: Network }, { to: R.providers.path, label: 'Providers', icon: Building2 },
    ],
  },
  {
    group: 'Finance', items: [
      { to: '/finance', label: 'Overview', icon: LineChart },
      ...[R.transactions, R.invoices, R.payments, R.expenses].map((r) => ({ to: r.path, label: r.title, icon: r.icon })),
    ],
  },
  {
    group: 'Operations', items: [
      ...[R.maintenance, R.subscriptions, R.documents].map((r) => ({ to: r.path, label: r.title, icon: r.icon })),
      { to: '/reminders', label: 'Reminders', icon: CalendarClock },
    ],
  },
  { group: 'Analytics', items: [{ to: '/reports', label: 'Reports', icon: BarChart3 }, { to: '/activity', label: 'Activity Logs', icon: ScrollText }] },
  { group: 'System', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
]

const ALL_ITEMS = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))

function crumbs(pathname: string) {
  const match = [...ALL_ITEMS].sort((a, b) => b.to.length - a.to.length).find((i) => i.to !== '/' && pathname.startsWith(i.to))
  if (pathname === '/') return [{ label: 'Dashboard' }]
  if (!match) return [{ label: pathname.split('/')[1] ?? '' }]
  const out: { label: string; to?: string }[] = [{ label: match.group }, { label: match.label, to: match.to }]
  const rest = pathname.slice(match.to.length).split('/').filter(Boolean)
  if (rest.length) out.push({ label: rest[0] === 'new' ? 'New' : 'Details' })
  return out
}

export function Layout() {
  const user = useSession()
  const { settings } = useSettings()
  const loc = useLocation()
  const nav = useNavigate()
  const [collapsed, setCollapsed] = usePref('sidebar.collapsed', false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [bellOpen, setBellOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const reminders = useAsync(() => q<{ overdue: number; total: number }>(
    `select count(*) filter (where urgency = 'overdue')::int as overdue, count(*)::int as total from upcoming_reminders where urgency <> 'upcoming'`), [loc.pathname])

  useEffect(() => setMobileOpen(false), [loc.pathname])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Auto-lock after inactivity
  const last = useRef(Date.now())
  useEffect(() => {
    const bump = () => (last.current = Date.now())
    const evs = ['mousemove', 'keydown', 'click', 'scroll']
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const t = setInterval(() => {
      if (Date.now() - last.current > (settings.auto_lock_minutes || 15) * 60_000) session.lock()
    }, 15_000)
    return () => { evs.forEach((e) => window.removeEventListener(e, bump)); clearInterval(t) }
  }, [settings.auto_lock_minutes])

  const badge = reminders.data?.[0]
  const sidebar = (
    <aside className={cx('flex h-full flex-col border-r border-line bg-surface/60', collapsed ? 'w-[60px]' : 'w-[232px]')}>
      <div className={cx('flex h-14 items-center gap-2.5 border-b border-line', collapsed ? 'justify-center' : 'px-4')}>
        <div className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-[#5b4bd6] text-[13px] font-bold text-white shadow-[0_0_20px_#8b7cf633]">M</div>
        {!collapsed && <div className="min-w-0"><div className="truncate text-[13px] font-semibold">{settings.business_name || 'Mortech'}</div><div className="text-[10.5px] text-faint">Operations</div></div>}
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {NAV.map((g) => (
          <div key={g.group} className="mb-3">
            {!collapsed && <div className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">{g.group}</div>}
            {g.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === '/' || i.to === '/finance'} title={collapsed ? i.label : undefined}
                className={({ isActive }) => cx('group flex items-center gap-2.5 rounded-md px-2 py-[5px] text-[13px] transition-colors',
                  collapsed && 'justify-center', isActive ? 'bg-hover text-fg' : 'text-muted hover:bg-hover/60 hover:text-fg')}>
                {({ isActive }) => <>
                  <i.icon className={cx('size-4 shrink-0', isActive ? 'text-accent' : 'text-faint group-hover:text-muted')} />
                  {!collapsed && <span className="truncate">{i.label}</span>}
                  {!collapsed && i.to === '/reminders' && !!badge?.total && <span className={cx('ml-auto rounded px-1.5 text-[10.5px] tabular-nums', badge.overdue ? 'bg-bad/15 text-bad' : 'bg-white/5 text-muted')}>{badge.total}</span>}
                </>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <button onClick={() => setCollapsed(!collapsed)} className="hidden h-10 items-center justify-center gap-2 border-t border-line text-[12px] text-faint hover:text-fg lg:flex">
        {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" />Collapse</>}
      </button>
    </aside>
  )

  return (
    <div className="print-root flex h-screen overflow-hidden">
      <div className="no-print hidden lg:block">{sidebar}</div>
      {mobileOpen && <div className="no-print fixed inset-0 z-40 flex lg:hidden"><div className="animate-in">{sidebar}</div><div className="flex-1 bg-black/60" onClick={() => setMobileOpen(false)} /></div>}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur">
          <button className="lg:hidden text-muted" onClick={() => setMobileOpen(true)} aria-label="Menu"><Menu className="size-5" /></button>
          <ol className="hidden min-w-0 items-center gap-1.5 text-[13px] sm:flex">
            {crumbs(loc.pathname).map((c, i, a) => (
              <li key={i} className="flex items-center gap-1.5 truncate">
                {c.to && i < a.length - 1 ? <Link to={c.to} className="text-muted hover:text-fg">{c.label}</Link> : <span className={i === a.length - 1 ? 'text-fg' : 'text-faint'}>{c.label}</span>}
                {i < a.length - 1 && <span className="text-faint">/</span>}
              </li>
            ))}
          </ol>
          <button onClick={() => setSearchOpen(true)} className="ml-auto flex h-8 w-full max-w-xs items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-faint hover:border-line-strong">
            <Search className="size-3.5" /><span className="flex-1 text-left">Search everything…</span><span className="kbd">Ctrl K</span>
          </button>
          <div className="relative">
            <button onClick={() => setBellOpen(!bellOpen)} className="relative flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg" aria-label="Notifications">
              <Bell className="size-4" />
              {!!badge?.total && <span className={cx('absolute right-1 top-1 size-2 rounded-full ring-2 ring-bg', badge.overdue ? 'bg-bad' : 'bg-warn')} />}
            </button>
            {bellOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setBellOpen(false)} />
                <div className="animate-in absolute right-0 top-10 z-40 w-[380px] overflow-hidden rounded-xl border border-line-strong bg-surface shadow-2xl shadow-black/50">
                  <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-[13px] font-medium">
                    Needs attention
                    <Link to="/reminders" onClick={() => setBellOpen(false)} className="text-[12px] font-normal text-muted hover:text-fg">View all</Link>
                  </div>
                  <div className="max-h-[60vh] overflow-y-auto" onClick={() => setBellOpen(false)}><ReminderList limit={12} /></div>
                </div>
              </>
            )}
          </div>
          <div className="relative">
            <button onClick={() => setMenuOpen(!menuOpen)} className="flex size-8 items-center justify-center rounded-full bg-raised text-[12px] font-semibold ring-1 ring-line-strong hover:ring-accent" aria-label="Account">
              {user?.display_name?.[0]?.toUpperCase() ?? 'A'}
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                <div className="animate-in absolute right-0 top-10 z-40 w-56 rounded-xl border border-line-strong bg-surface p-1.5 shadow-2xl" onClick={() => setMenuOpen(false)}>
                  <div className="px-2.5 py-2"><div className="text-[13px] font-medium">{user?.display_name}</div><div className="text-[11.5px] text-faint">@{user?.username} · {user?.role}</div></div>
                  <div className="my-1 h-px bg-line" />
                  <button onClick={() => nav('/settings')} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-muted hover:bg-hover hover:text-fg"><Settings className="size-3.5" />Settings</button>
                  <button onClick={() => session.lock()} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-muted hover:bg-hover hover:text-fg"><Lock className="size-3.5" />Lock now</button>
                  <button onClick={logout} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-muted hover:bg-hover hover:text-fg"><LogOut className="size-3.5" />Sign out</button>
                </div>
              </>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8"><Outlet /></div>
        </main>
      </div>
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}
