import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Box, Frame, Image as ImageIcon, Info } from 'lucide-react'
import { useProjectContext } from '../context/ProjectContext'
import { FrameModelViewer } from '../features/frameModel/FrameModelViewer'
import { House3DViewer } from '../components/houseModel/House3DViewer'
import { HOUSE_REFERENCE_VIEWS } from '../components/houseModel/types'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'

type PageTab = 'frame' | '3d' | 'references'

const TABS: { id: PageTab; label: string; icon: typeof Box }[] = [
  { id: 'frame', label: 'Your walls', icon: Frame },
  { id: '3d', label: 'Sample cabin', icon: Box },
  { id: 'references', label: 'Reference images', icon: ImageIcon },
]

const FACTS: [string, string, string][] = [
  ['Footprint with deck', 'about 11.6 m × 8.4 m', 'Porch wraps all four sides'],
  ['Walls', 'Horizontal logs', 'Saddle-notch corners'],
  ['Roof', 'Gable with two rear dormers', 'Exposed king truss at the front'],
  ['Foundation', 'Raised stone piers', 'Stacked stone chimney'],
]

export function HouseModelPage() {
  const { id } = useParams()
  const { activeProject } = useProjectContext()
  // Outside a project there are no walls to draw, so only the sample cabin is offered.
  const project = id && activeProject?.id === id ? activeProject : null
  const [activeTab, setActiveTab] = useState<PageTab>(project ? 'frame' : '3d')

  return (
    <div className="mx-auto max-w-7xl space-y-4 pb-10">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight text-zinc-900">3D House Model</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-600">
            {activeTab === 'frame' && project
              ? `The framing of ${project.name}, piece by piece, from its walls, openings and settings. It is for checking a takeoff, not a construction drawing.`
              : 'A sample log cabin you can turn, cut open and take apart. It was modelled procedurally by eye from five reference images, so it is an illustration, not an engineering drawing or a measured survey, and it is not generated from a project.'}
          </p>
        </div>

        <div role="tablist" aria-label="House model views" className="inline-flex shrink-0 self-start rounded-xl bg-zinc-100 p-1 md:self-auto">
          {TABS.filter((tab) => tab.id !== 'frame' || project).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`house-tab-${id}`}
              aria-selected={activeTab === id}
              aria-controls={`house-panel-${id}`}
              onClick={() => setActiveTab(id)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors ${
                activeTab === id ? 'bg-white text-zinc-950 shadow-sm ring-1 ring-zinc-200' : 'text-zinc-700 hover:text-zinc-950'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'frame' && project ? (
        <div role="tabpanel" id="house-panel-frame" aria-labelledby="house-tab-frame">
          <FrameModelViewer project={project} />
        </div>
      ) : activeTab === 'references' ? (
        <div role="tabpanel" id="house-panel-references" aria-labelledby="house-tab-references">
          <Card className="space-y-5 p-4 sm:p-6">
            <div>
              <h2 className="text-base font-bold text-zinc-900">Reference images</h2>
              <p className="mt-1 text-sm text-zinc-600">
                The five views the 3D model is based on. Proportions and details were matched by eye, so expect differences
                between the images and the model.
              </p>
            </div>

            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {HOUSE_REFERENCE_VIEWS.map((rv) => (
                <li key={rv.id} className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white">
                  <div className="flex aspect-[4/3] w-full items-center justify-center bg-zinc-900 p-3">
                    <img src={rv.imageUrl} alt={rv.title} loading="lazy" className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="flex-1 border-t border-zinc-100 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-zinc-900">{rv.title}</h3>
                      <Badge variant="brand">{rv.angle}</Badge>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-700">{rv.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ) : (
        <div role="tabpanel" id="house-panel-3d" aria-labelledby="house-tab-3d" className="space-y-4">
          {/* Height follows the visible viewport (dvh), so the viewer never needs its own scrollbar */}
          <div className="h-[clamp(440px,calc(100dvh-12rem),860px)] w-full">
            <House3DViewer onShowReferences={() => setActiveTab('references')} />
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Approximate model: dimensions shown here are estimates read off the reference images. Drag to rotate, scroll
              or pinch to zoom, right-drag or use two fingers to pan, and select any part to read about it.
            </p>
          </div>

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FACTS.map(([term, value, note]) => (
              <div key={term} className="rounded-xl border border-zinc-200 bg-white p-4">
                <dt className="text-sm font-medium text-zinc-600">{term}</dt>
                <dd className="mt-1 text-base font-bold text-zinc-900">{value}</dd>
                <dd className="text-sm text-zinc-600">{note}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  )
}
