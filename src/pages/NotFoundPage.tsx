import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { EmptyState } from '../components/ui/EmptyState'

const linkBase = 'inline-flex h-11 items-center rounded-lg px-5 text-sm font-semibold'

/** Shown for any URL the app does not know. Works inside or outside the app shell. */
export function NotFoundPage({ standalone = false }: { standalone?: boolean }) {
  const { pathname } = useLocation()

  useEffect(() => {
    if (standalone) document.title = 'Page not found · FrameCalcPro'
  }, [standalone])

  const content = (
    <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <EmptyState
        titleAs="h1"
        icon={<Compass className="h-6 w-6" aria-hidden="true" />}
        title="Page not found"
        description={`There is nothing at ${pathname.length > 60 ? `${pathname.slice(0, 57)}…` : pathname}. The link may be out of date.`}
        action={
          <>
            <Link to="/dashboard" className={`${linkBase} bg-zinc-900 text-white hover:bg-zinc-800`}>
              Go to dashboard
            </Link>
            <Link
              to="/projects"
              className={`${linkBase} border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50`}
            >
              Projects
            </Link>
            <Link
              to="/"
              className={`${linkBase} border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50`}
            >
              Home page
            </Link>
          </>
        }
      />
    </div>
  )

  if (!standalone) return content
  return (
    <main
      className="flex min-h-dvh items-center bg-[#FAF9F6] text-zinc-900"
      style={{ colorScheme: 'light' }}
    >
      {content}
    </main>
  )
}

export function StandaloneNotFoundPage() {
  return <NotFoundPage standalone />
}
