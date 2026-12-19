import { Link } from 'react-router-dom'
import { BrandLogo } from '../ui/BrandLogo'
import { CONTAINER, DEMO_PROJECT_PATH, ESTIMATOR_PATH } from './ui'

const LINK = 'inline-flex min-h-11 items-center rounded-md text-base text-zinc-300 underline-offset-4 hover:text-white hover:underline'

export function LandingFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#080C14]">
      <div className={`${CONTAINER} py-10`}>
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md">
            <div className="flex [&>a]:min-h-11">
              <BrandLogo to="/" theme="dark" size="md" showSubtitle={false} />
            </div>
            <p className="mt-4 text-sm leading-relaxed text-zinc-400">
              A wood-framing material takeoff and cost estimator. Results are estimates for planning and ordering, not
              structural design or a building-code check. Verify before you build.
            </p>
          </div>

          <nav aria-label="Footer">
            <ul className="grid grid-cols-2 gap-x-10 sm:flex sm:flex-wrap sm:gap-x-8">
              <li>
                <Link to={ESTIMATOR_PATH} className={LINK}>
                  Estimator
                </Link>
              </li>
              <li>
                <Link to={DEMO_PROJECT_PATH} className={LINK}>
                  Demo project
                </Link>
              </li>
              <li>
                <Link to="/projects" className={LINK}>
                  Your projects
                </Link>
              </li>
              <li>
                <Link to={{ pathname: '/', hash: '#features' }} className={LINK}>
                  Features
                </Link>
              </li>
              <li>
                <Link to={{ pathname: '/', hash: '#scope' }} className={LINK}>
                  Scope and limits
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <p className="mt-8 border-t border-white/10 pt-6 text-sm text-zinc-400">FrameCalcPro</p>
      </div>
    </footer>
  )
}
