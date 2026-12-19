import { lazy, Suspense, type ComponentType } from 'react'
import { Route, Routes } from 'react-router-dom'
import { ToastContainer } from './components/ui/Toast'
import { AuthModal } from './components/auth/AuthModal'

/**
 * Route-level code splitting: each page (and the three.js / jsPDF code it
 * pulls in) is fetched only when its route is visited, instead of shipping
 * everything in one ~2 MB bundle.
 */
function lazyNamed<M extends Record<string, unknown>, K extends keyof M>(
  load: () => Promise<M>,
  name: K,
) {
  return lazy(async () => ({ default: (await load())[name] as ComponentType }))
}

const PublicLayout = lazyNamed(() => import('./layouts/PublicLayout'), 'PublicLayout')
const LandingPageContent = lazyNamed(() => import('./layouts/PublicLayout'), 'LandingPageContent')
const AppLayout = lazyNamed(() => import('./layouts/AppLayout'), 'AppLayout')
const ProjectLayout = lazyNamed(() => import('./layouts/AppLayout'), 'ProjectLayout')
const DashboardPage = lazyNamed(() => import('./pages/DashboardPage'), 'DashboardPage')
const ProjectsPage = lazyNamed(() => import('./pages/ProjectsPage'), 'ProjectsPage')
const NewProjectPage = lazyNamed(() => import('./pages/NewProjectPage'), 'NewProjectPage')
const ProjectOverviewPage = lazyNamed(() => import('./pages/ProjectOverviewPage'), 'ProjectOverviewPage')
const WallsPage = lazyNamed(() => import('./pages/WallsPage'), 'WallsPage')
const OpeningsPage = lazyNamed(() => import('./pages/OpeningsPage'), 'OpeningsPage')
const MaterialsPage = lazyNamed(() => import('./pages/MaterialsPage'), 'MaterialsPage')
const EstimatePage = lazyNamed(() => import('./pages/EstimatePage'), 'EstimatePage')
const ExportPage = lazyNamed(() => import('./pages/ExportPage'), 'ExportPage')
const SettingsPage = lazyNamed(() => import('./pages/SettingsPage'), 'SettingsPage')
const CalculatorPage = lazyNamed(() => import('./pages/CalculatorPage'), 'CalculatorPage')
const HouseModelPage = lazyNamed(() => import('./pages/HouseModelPage'), 'HouseModelPage')
const CutListPage = lazyNamed(() => import('./pages/CutListPage'), 'CutListPage')
const PlanTakeoffPage = lazyNamed(() => import('./pages/PlanTakeoffPage'), 'PlanTakeoffPage')
const NotFoundPage = lazyNamed(() => import('./pages/NotFoundPage'), 'NotFoundPage')
const StandaloneNotFoundPage = lazyNamed(
  () => import('./pages/NotFoundPage'),
  'StandaloneNotFoundPage',
)

function RouteFallback() {
  // the landing page already has its opening still painted behind the empty page
  if (document.documentElement.classList.contains('landing-boot')) return null
  return (
    <div
      className="flex min-h-dvh items-center justify-center bg-[#FAF9F6]"
      role="status"
      aria-label="Loading"
    >
      <span className="spinner" aria-hidden="true" />
    </div>
  )
}

export function AppRouter() {
  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public landing page */}
          <Route element={<PublicLayout />}>
            <Route index element={<LandingPageContent />} />
          </Route>

          {/* App shell with sidebar */}
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/calculator" element={<CalculatorPage />} />
            <Route path="/house-model" element={<HouseModelPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/new" element={<NewProjectPage />} />

            {/* Project sub-routes */}
            <Route path="/projects/:id" element={<ProjectLayout />}>
              <Route index element={<ProjectOverviewPage />} />
              <Route path="plan-takeoff" element={<PlanTakeoffPage />} />
              <Route path="walls" element={<WallsPage />} />
              <Route path="openings" element={<OpeningsPage />} />
              <Route path="materials" element={<MaterialsPage />} />
              <Route path="estimate" element={<EstimatePage />} />
              <Route path="cut-list" element={<CutListPage />} />
              <Route path="export" element={<ExportPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="wizard" element={<CalculatorPage />} />
              <Route path="house-model" element={<HouseModelPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>

          {/* Unknown URLs get a real not-found page, not a silent redirect. */}
          <Route path="*" element={<StandaloneNotFoundPage />} />
        </Routes>
      </Suspense>
      <ToastContainer />
      <AuthModal />
    </>
  )
}
