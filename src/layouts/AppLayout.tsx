import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  Box,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Cloud,
  CloudOff,
  DoorOpen,
  Download,
  DraftingCompass,
  FileOutput,
  FolderKanban,
  HardDrive,
  LayoutDashboard,
  ListChecks,
  LogIn,
  LogOut,
  Menu,
  MoreVertical,
  Plus,
  RefreshCw,
  Scissors,
  Settings,
  Tags,
  Upload,
  Wand2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { BrandLogo } from '../components/ui/BrandLogo'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Dropdown, type DropdownItem } from '../components/ui/Dropdown'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { CurrencySelect } from '../components/workspace/CurrencySelect'
import { cn } from '../lib/cn'
import { useDialog } from '../hooks/useDialog'
import { useIsDesktop } from '../hooks/useMediaQuery'
import { useCurrency } from '../hooks/useCurrency'
import { useBackup } from '../hooks/useBackup'
import { useProjectContext } from '../context/ProjectContext'
import { useAuth } from '../context/AuthContext'
import { downloadTextFile } from '../services/exportService'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const WORKSPACE_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/calculator', label: 'Quick calculator', icon: Calculator },
  { to: '/house-model', label: '3D house model', icon: Box },
]

/** The sections of one project, in working order. Used by the sidebar and the tab strip. */
const PROJECT_SECTIONS: { path: string; label: string; icon: LucideIcon }[] = [
  { path: '', label: 'Overview', icon: LayoutDashboard },
  { path: 'plan-takeoff', label: 'Plan takeoff', icon: DraftingCompass },
  { path: 'walls', label: 'Walls', icon: ClipboardList },
  { path: 'openings', label: 'Openings', icon: DoorOpen },
  { path: 'materials', label: 'Prices', icon: Tags },
  { path: 'estimate', label: 'Estimate', icon: ListChecks },
  { path: 'cut-list', label: 'Cut list', icon: Scissors },
  { path: 'house-model', label: '3D model', icon: Box },
  { path: 'wizard', label: 'Guided setup', icon: Wand2 },
  { path: 'export', label: 'Export', icon: FileOutput },
  { path: 'settings', label: 'Settings', icon: Settings },
]

const TOP_LEVEL_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  projects: 'Projects',
  calculator: 'Quick calculator',
  'house-model': '3D house model',
}

function projectSectionNav(id: string): NavItem[] {
  return PROJECT_SECTIONS.map(({ path, label, icon }) => ({
    to: path ? `/projects/${id}/${path}` : `/projects/${id}`,
    label,
    icon,
    end: path === '',
  }))
}

interface Crumb {
  label: string
  to?: string
}

/** Breadcrumb trail for the current URL. The last crumb is the current page. */
function useBreadcrumbs(): Crumb[] {
  const { pathname } = useLocation()
  const { projects } = useProjectContext()
  const parts = pathname.split('/').filter(Boolean)

  if (parts[0] !== 'projects') {
    return [{ label: TOP_LEVEL_TITLES[parts[0] ?? ''] ?? 'Page not found' }]
  }
  if (parts.length === 1) return [{ label: 'Projects' }]
  if (parts[1] === 'new' && parts.length === 2) {
    return [{ label: 'Projects', to: '/projects' }, { label: 'New project' }]
  }

  const project = projects.find((p) => p.id === parts[1])
  const crumbs: Crumb[] = [{ label: 'Projects', to: '/projects' }]
  if (!project) {
    crumbs.push({ label: 'Project not found' })
    return crumbs
  }
  if (parts.length === 2) {
    crumbs.push({ label: project.name })
    return crumbs
  }
  crumbs.push({ label: project.name, to: `/projects/${project.id}` })
  const section = PROJECT_SECTIONS.find((s) => s.path === parts[2])
  crumbs.push({ label: section?.label ?? 'Page not found' })
  return crumbs
}

function relativeTime(from: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - from) / 1000))
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Date(from).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Re-renders on an interval so relative times stay honest. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

/**
 * Where the work is stored and whether the last save succeeded. Every state
 * shown here is read from the project store; nothing is decorative.
 */
function SaveStatus({ compact = false }: { compact?: boolean }) {
  const { saveError, lastSavedAt, cloudStatus } = useProjectContext()
  const now = useNow(20_000)

  let icon = <HardDrive className="h-4 w-4 shrink-0" aria-hidden="true" />
  let text = 'Saved on this device'
  let tone = 'text-zinc-700'

  if (saveError) {
    icon = <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
    text = 'Not saved'
    tone = 'text-rose-700'
  } else if (cloudStatus === 'syncing') {
    icon = <RefreshCw className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
    text = 'Syncing…'
  } else if (cloudStatus === 'error') {
    icon = <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
    text = 'Saved on this device; sync failed'
    tone = 'text-amber-800'
  } else if (cloudStatus === 'synced') {
    icon = <Cloud className="h-4 w-4 shrink-0" aria-hidden="true" />
    text = lastSavedAt ? `Synced ${relativeTime(lastSavedAt, now)}` : 'Synced to your account'
  } else if (lastSavedAt) {
    icon = <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
    text = `Saved on this device ${relativeTime(lastSavedAt, now)}`
  }

  return (
    <p
      role="status"
      aria-live="polite"
      title={saveError ?? undefined}
      className={cn('flex items-center gap-2 text-sm font-medium', tone, compact && 'text-xs')}
    >
      {icon}
      <span className={cn(compact && 'truncate')}>{text}</span>
    </p>
  )
}

function SidebarNavLink({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600',
          isActive
            ? 'bg-brand-50 text-brand-900 font-semibold'
            : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950',
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{item.label}</span>
    </NavLink>
  )
}

function SidebarContent({
  onNavigate,
  onClose,
  onOpenWorkspace,
}: {
  onNavigate: () => void
  onClose?: () => void
  onOpenWorkspace: () => void
}) {
  const { pathname } = useLocation()
  const { projects, isCloudConnected } = useProjectContext()
  const { user, openAuthModal } = useAuth()

  const match = pathname.match(/^\/projects\/([^/]+)/)
  const project = match && match[1] !== 'new' ? projects.find((p) => p.id === match[1]) : undefined

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200 pl-5 pr-2">
        <BrandLogo to="/" theme="light" size="sm" className="min-h-11" />
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto overscroll-contain px-3 py-4">
        <ul className="space-y-0.5">
          {WORKSPACE_NAV.map((item) => (
            <li key={item.to}>
              <SidebarNavLink item={item} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>

        {project && (
          <div className="mt-5 border-t border-zinc-200 pt-4">
            <p className="px-3 text-xs font-semibold uppercase tracking-wide text-zinc-600">
              Current project
            </p>
            <p className="mt-1 px-3 text-sm font-semibold text-zinc-900 break-words">
              {project.name}
            </p>
            <ul className="mt-2 space-y-0.5">
              {projectSectionNav(project.id).map((item) => (
                <li key={item.to}>
                  <SidebarNavLink item={item} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-zinc-200 bg-zinc-50/70 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SaveStatus />
        {isCloudConnected && (
          <button
            type="button"
            onClick={() => {
              onNavigate()
              openAuthModal('signin')
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 text-left text-sm font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer"
          >
            {user ? (
              <>
                <Cloud className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{user.email}</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Sign in to sync</span>
              </>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onNavigate()
            onOpenWorkspace()
          }}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 text-left text-sm font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer"
        >
          <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Currency &amp; backup</span>
        </button>
      </div>
    </div>
  )
}

/** Workspace-level settings: display currency and backups. */
function WorkspaceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { projects, isCloudConnected } = useProjectContext()
  const { user } = useAuth()
  const backup = useBackup()

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Currency & backup"
      size="md"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="space-y-6">
        <CurrencySelect />

        <section aria-labelledby="backup-heading" className="space-y-3 border-t border-zinc-200 pt-5">
          <h3 id="backup-heading" className="text-sm font-semibold text-zinc-900">
            Backup
          </h3>
          <p className="text-sm leading-relaxed text-zinc-600">
            {user
              ? 'Your projects sync to your account and are also kept in this browser.'
              : `Your ${projects.length} project${projects.length === 1 ? ' is' : 's are'} stored only in this browser on this device. Clearing browser data removes them, so keep a backup file somewhere safe.`}
            {!user && isCloudConnected && ' Signing in also syncs them to your account.'}
          </p>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button variant="secondary" onClick={backup.downloadBackup} disabled={projects.length === 0}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Download backup
            </Button>
            <Button variant="secondary" onClick={backup.chooseFile}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import backup
            </Button>
            <input {...backup.inputProps} />
          </div>
          <p className="text-xs leading-relaxed text-zinc-600">
            Importing adds projects. It never replaces or deletes the ones already here.
          </p>
        </section>
      </div>
    </Modal>
  )
}

/** Banners for storage problems the user must know about. */
function StorageNotices() {
  const { storageError, saveError, getUnreadableData, dismissStorageError } = useProjectContext()
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const backup = useBackup()
  if (!storageError && !saveError) return null

  return (
    <div className="no-print space-y-2 px-4 pt-4 sm:px-6">
      {saveError && (
        <div
          role="alert"
          className="mx-auto flex max-w-7xl flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-950 sm:flex-row sm:items-center"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">Your latest changes were not saved</p>
            <p className="mt-0.5">{saveError}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={backup.downloadBackup}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Download backup
          </Button>
        </div>
      )}
      {storageError && (
        <div
          role="alert"
          className="mx-auto flex max-w-7xl flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950 sm:flex-row sm:items-center"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">Saved projects on this device could not be read</p>
            <p className="mt-0.5">
              The damaged data was set aside and the app started clean. You can download it to
              try to recover it, or import a backup file.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const raw = getUnreadableData()
                if (raw !== null) {
                  downloadTextFile('framecalcpro-unreadable-data.txt', raw, 'text/plain')
                }
              }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download data
            </Button>
            <Button variant="secondary" size="sm" onClick={backup.chooseFile}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import backup
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDiscard(true)}>
              Discard it
            </Button>
            <input {...backup.inputProps} />
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard the damaged data?"
        confirmLabel="Discard data"
        destructive
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false)
          dismissStorageError()
        }}
      >
        <p>
          The project data that could not be read will be deleted from this device. Download it
          first if you might want to try recovering it.
        </p>
        <p>This cannot be undone.</p>
      </ConfirmDialog>
    </div>
  )
}

function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  const current = crumbs[crumbs.length - 1]
  const parent = crumbs.length > 1 ? crumbs[crumbs.length - 2] : undefined

  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      {/* Phones: back link to the parent plus the current page. */}
      <div className="flex min-w-0 items-center gap-1 md:hidden">
        {parent?.to && (
          <Link
            to={parent.to}
            aria-label={`Back to ${parent.label}`}
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}
        <span aria-current="page" className="truncate text-base font-semibold text-zinc-900">
          {current.label}
        </span>
      </div>

      <ol className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1
          return (
            <li key={`${crumb.label}-${index}`} className={cn('flex items-center gap-1.5', isLast ? 'min-w-0' : 'min-w-0 shrink')}>
              {index > 0 && (
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
              )}
              {crumb.to && !isLast ? (
                <Link
                  to={crumb.to}
                  className="max-w-[16rem] truncate rounded font-medium text-zinc-600 hover:text-zinc-900 hover:underline underline-offset-4"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className="truncate font-semibold text-zinc-900"
                >
                  {crumb.label}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const currency = useCurrency()
  const crumbs = useBreadcrumbs()
  const backup = useBackup()
  const { projects, isCloudConnected, cloudStatus, syncWithCloud } = useProjectContext()
  const { user, openAuthModal, signOut } = useAuth()

  // The drawer is open only for the path it was opened on, so any navigation closes it.
  const [drawerPath, setDrawerPath] = useState<string | null>(null)
  const drawerOpen = !isDesktop && drawerPath === location.pathname
  const closeDrawer = () => setDrawerPath(null)
  const drawerRef = useRef<HTMLDivElement>(null)
  useDialog(drawerOpen, drawerRef, closeDrawer)

  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)

  const pageTitle = crumbs.map((c) => c.label).reverse().join(' · ')
  useEffect(() => {
    document.title = `${pageTitle} · FrameCalcPro`
  }, [pageTitle])

  // A new page starts at the top.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  const onNewProjectPage = location.pathname === '/projects/new'

  const menuItems: DropdownItem[] = [
    ...(onNewProjectPage
      ? []
      : [
          {
            label: 'New project',
            icon: <Plus className="h-4 w-4" />,
            onClick: () => navigate('/projects/new'),
          },
        ]),
    {
      label: 'Currency & backup',
      icon: <Settings className="h-4 w-4" />,
      onClick: () => setWorkspaceOpen(true),
    },
    {
      label: 'Download backup',
      icon: <Download className="h-4 w-4" />,
      onClick: backup.downloadBackup,
      disabled: projects.length === 0,
    },
    {
      label: 'Import backup',
      icon: <Upload className="h-4 w-4" />,
      onClick: backup.chooseFile,
    },
  ]
  if (isCloudConnected) {
    if (user) {
      if (cloudStatus === 'error') {
        menuItems.push({
          label: 'Retry sync',
          icon: <RefreshCw className="h-4 w-4" />,
          onClick: () => void syncWithCloud(),
        })
      }
      menuItems.push({
        label: 'Sign out',
        icon: <LogOut className="h-4 w-4" />,
        onClick: () => void signOut(),
      })
    } else {
      menuItems.push({
        label: 'Sign in to sync',
        icon: <LogIn className="h-4 w-4" />,
        onClick: () => openAuthModal('signin'),
      })
    }
  }

  return (
    <div
      className="app-shell flex h-dvh overflow-hidden bg-[#FAF9F6] text-zinc-900"
      style={{ colorScheme: 'light' }}
    >
      <a href="#main-content" className="skip-link no-print">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-zinc-200 lg:block">
        <SidebarContent onNavigate={() => {}} onOpenWorkspace={() => setWorkspaceOpen(true)} />
      </aside>

      {/* Off-canvas drawer below lg */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={closeDrawer}
            aria-hidden="true"
          />
          <div
            ref={drawerRef}
            id="app-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            tabIndex={-1}
            className="absolute inset-y-0 left-0 w-80 max-w-[85vw] shadow-2xl outline-none pl-safe"
          >
            <SidebarContent
              onNavigate={closeDrawer}
              onClose={closeDrawer}
              onOpenWorkspace={() => setWorkspaceOpen(true)}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print z-30 flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-white pt-safe">
          <div className="flex h-14 min-w-0 flex-1 items-center gap-2 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:h-16 sm:gap-3 sm:px-6 lg:pl-6">
            <button
              type="button"
              onClick={() => setDrawerPath(location.pathname)}
              aria-label="Open navigation"
              aria-expanded={drawerOpen}
              aria-controls="app-navigation-drawer"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <Breadcrumbs crumbs={crumbs} />

            <div className="hidden xl:block">
              <SaveStatus />
            </div>

            {!onNewProjectPage && (
              <Link
                to="/projects/new"
                className="hidden h-10 shrink-0 items-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white hover:bg-zinc-800 sm:inline-flex"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New project
              </Link>
            )}

            <Dropdown
              align="right"
              trigger={
                <button
                  type="button"
                  aria-label="More actions"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer"
                >
                  <MoreVertical className="h-5 w-5" aria-hidden="true" />
                </button>
              }
              items={menuItems}
            />
            <input {...backup.inputProps} />
          </div>
        </header>

        <main
          id="main-content"
          ref={mainRef}
          tabIndex={-1}
          className="app-main relative flex-1 overflow-y-auto overflow-x-hidden outline-none pb-safe"
        >
          <StorageNotices />
          {/* Re-mount on currency change so every amount on the page re-formats. */}
          <div key={currency} className="px-safe">
            <Outlet />
          </div>
        </main>
      </div>

      <WorkspaceDialog open={workspaceOpen} onClose={() => setWorkspaceOpen(false)} />
    </div>
  )
}

/** Horizontal tab strip that scrolls, shows a fade where more tabs are hidden, and keeps the active tab in view. */
function ProjectTabs({ id }: { id: string }) {
  const { pathname } = useLocation()
  const scrollerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return

    const updateFades = () => {
      const { scrollLeft, scrollWidth, clientWidth } = scroller
      scroller.dataset.fadeStart = String(scrollLeft > 4)
      scroller.dataset.fadeEnd = String(scrollLeft + clientWidth < scrollWidth - 4)
    }

    const active = scroller.querySelector<HTMLElement>('[aria-current="page"]')
    if (active) {
      // Centre the active tab without moving the page itself.
      const target = active.offsetLeft - (scroller.clientWidth - active.offsetWidth) / 2
      scroller.scrollTo({ left: Math.max(0, target) })
    }
    updateFades()

    scroller.addEventListener('scroll', updateFades, { passive: true })
    const observer = new ResizeObserver(updateFades)
    observer.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', updateFades)
      observer.disconnect()
    }
  }, [pathname])

  return (
    <div className="no-print sticky top-0 z-20 border-b border-zinc-200 bg-white">
      <div className="mx-auto max-w-7xl">
        <div ref={scrollerRef} className="scroll-fade-x overflow-x-auto scrollbar-none">
          <nav aria-label="Project sections" className="flex w-max gap-1 px-2 sm:px-4">
            {projectSectionNav(id).map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors',
                    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600',
                    isActive
                      ? 'border-brand-600 text-brand-800 font-semibold'
                      : 'border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-900',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
    </div>
  )
}

export function ProjectLayout() {
  const { id = '' } = useParams<{ id: string }>()
  const { projects, activeProject, loadProject } = useProjectContext()
  const exists = projects.some((p) => p.id === id)

  // Make the project in the URL the active one (deep links, back/forward).
  useEffect(() => {
    if (exists && activeProject?.id !== id) loadProject(id)
  }, [exists, id, activeProject?.id, loadProject])

  if (!exists) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <h1 className="sr-only">Project not found</h1>
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" aria-hidden="true" />}
          title="This project could not be found"
          description="It may have been deleted, or the link points to a project saved in a different browser or on another device. Projects are stored on the device where they were created."
          action={
            <>
              <Link
                to="/projects"
                className="inline-flex h-11 items-center rounded-lg bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-800"
              >
                Go to projects
              </Link>
              <Link
                to="/dashboard"
                className="inline-flex h-11 items-center rounded-lg border border-zinc-300 bg-white px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
              >
                Dashboard
              </Link>
            </>
          }
        />
      </div>
    )
  }

  return (
    <div>
      <ProjectTabs id={id} />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {activeProject?.id === id ? (
          <Outlet />
        ) : (
          <div className="flex items-center justify-center gap-3 py-20 text-zinc-600" role="status">
            <span className="spinner" aria-hidden="true" />
            <span className="text-sm">Opening project…</span>
          </div>
        )}
      </div>
    </div>
  )
}
