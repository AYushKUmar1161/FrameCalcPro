import { lazy, Suspense, type ComponentType } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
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

function RouteFallback() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#080C14]"
      role="status"
      aria-label="Loading"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-[#FF5F6D]" />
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
            <Route path="/ai-framing" element={<Navigate to="/house-model" replace />} />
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
              <Route path="ai-framing" element={<Navigate to="house-model" replace />} />
            </Route>
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <ToastContainer />
      <AuthModal />
    </>
  )
}
