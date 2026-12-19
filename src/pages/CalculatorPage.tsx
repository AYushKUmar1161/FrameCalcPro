import { useCallback, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useProjectContext } from '../context/ProjectContext'
import { useToast } from '../context/ToastContext'
import { StepByStepCalculator } from '../components/calculator/StepByStepCalculator'
import { clearCalculatorDraft, loadCalculatorDraft, storeCalculatorDraft } from '../services/calculatorDraft'
import { getProject } from '../services/projectStorage'
import { createDraftProject } from '../utils/projectEdits'
import type { Project } from '../types/project'

/**
 * `/calculator`: an unsaved estimate that can be turned into a project.
 * `/projects/:id/wizard`: the same steps over an existing project.
 */
export function CalculatorPage() {
  const { id } = useParams<{ id: string }>()
  return id ? <GuidedSetup /> : <QuickCalculator />
}

function GuidedSetup() {
  const { activeProject, saveProject } = useProjectContext()
  // ProjectLayout only renders this page once the project is loaded.
  if (!activeProject) return null
  return (
    <StepByStepCalculator key={activeProject.id} mode="saved" project={activeProject} onChange={saveProject} />
  )
}

function QuickCalculator() {
  const { saveProject } = useProjectContext()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [draft, setDraft] = useState<Project>(() => loadCalculatorDraft() ?? createDraftProject())

  const handleChange = useCallback((next: Project) => {
    const updated = { ...next, updatedAt: new Date().toISOString() }
    setDraft(updated)
    storeCalculatorDraft(updated)
  }, [])

  const handleStartOver = () => {
    clearCalculatorDraft()
    setDraft(createDraftProject(draft.measurementSystem))
  }

  const handleSave = (project: Project) => {
    saveProject(project)
    // saveProject keeps an edit on screen even when the device refuses to
    // store it, so confirm it is really in storage before discarding the draft.
    if (!getProject(project.id)) {
      showToast('This device could not store the project. Free up browser storage and try again; your estimate is still here.', 'error')
      return
    }
    clearCalculatorDraft()
    showToast(`Saved "${project.name}" as a project.`, 'success')
    navigate(`/projects/${project.id}`)
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <StepByStepCalculator
        key={draft.id}
        mode="draft"
        project={draft}
        onChange={handleChange}
        onSave={handleSave}
        onStartOver={handleStartOver}
      />
    </div>
  )
}
