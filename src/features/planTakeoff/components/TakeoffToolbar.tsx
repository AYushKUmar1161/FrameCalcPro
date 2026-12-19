import type { ReactNode } from 'react'
import {
  AppWindow,
  DoorOpen,
  Eraser,
  Magnet,
  MousePointer2,
  PenLine,
  Redo2,
  Ruler,
  Scaling,
  Undo2,
} from 'lucide-react'
import { Tooltip } from '../../../components/ui/Tooltip'
import { cn } from '../../../lib/cn'
import { TOOLS, type Tool } from '../tools'

const TOOL_ICONS: Record<Tool, ReactNode> = {
  select: <MousePointer2 className="h-4 w-4" />,
  wall: <PenLine className="h-4 w-4" />,
  door: <DoorOpen className="h-4 w-4" />,
  window: <AppWindow className="h-4 w-4" />,
  measure: <Ruler className="h-4 w-4" />,
  calibrate: <Scaling className="h-4 w-4" />,
}

interface ToolbarButtonProps {
  label: string
  tooltip: string
  pressed?: boolean
  /** Rendered as unavailable but still focusable, so the tooltip can explain why. */
  unavailable?: boolean
  onClick: () => void
  children: ReactNode
}

function ToolbarButton({
  label,
  tooltip,
  pressed,
  unavailable = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <Tooltip content={tooltip} position="bottom">
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        aria-disabled={unavailable || undefined}
        onClick={onClick}
        className={cn(
          'flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border text-zinc-700 transition-colors duration-150 lg:h-9 lg:w-9',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600',
          pressed
            ? 'border-brand-300 bg-brand-50 text-brand-700 shadow-2xs'
            : 'border-transparent hover:bg-zinc-100 hover:text-zinc-900',
          unavailable && 'cursor-not-allowed opacity-40 hover:bg-transparent',
        )}
      >
        {children}
      </button>
    </Tooltip>
  )
}

function Divider() {
  return <span className="mx-1 h-6 w-px shrink-0 bg-zinc-200" aria-hidden="true" />
}

export interface TakeoffToolbarProps {
  tool: Tool
  hasScale: boolean
  canUndo: boolean
  canRedo: boolean
  angleSnap: boolean
  planOpacity: number
  hasTracing: boolean
  onToolChange: (tool: Tool) => void
  onUndo: () => void
  onRedo: () => void
  onAngleSnapChange: (value: boolean) => void
  onPlanOpacityChange: (value: number) => void
  onClearTracing: () => void
}

export function TakeoffToolbar({
  tool,
  hasScale,
  canUndo,
  canRedo,
  angleSnap,
  planOpacity,
  hasTracing,
  onToolChange,
  onUndo,
  onRedo,
  onAngleSnapChange,
  onPlanOpacityChange,
  onClearTracing,
}: TakeoffToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Plan takeoff tools"
      className="flex items-center gap-1 overflow-x-auto rounded-xl border border-zinc-200/80 bg-white px-2 py-1.5 shadow-2xs scrollbar-thin lg:flex-wrap lg:overflow-visible"
    >
      {TOOLS.map((definition) => {
        const unavailable = definition.needsScale && !hasScale
        return (
          <ToolbarButton
            key={definition.id}
            label={`${definition.label} (${definition.shortcut})`}
            tooltip={
              unavailable
                ? `${definition.label} (${definition.shortcut}) — set the scale first`
                : `${definition.label} (${definition.shortcut})`
            }
            pressed={tool === definition.id}
            unavailable={unavailable}
            onClick={() => onToolChange(definition.id)}
          >
            {TOOL_ICONS[definition.id]}
          </ToolbarButton>
        )
      })}

      <Divider />

      <ToolbarButton
        label="Undo (Ctrl+Z)"
        tooltip="Undo (Ctrl+Z)"
        unavailable={!canUndo}
        onClick={onUndo}
      >
        <Undo2 className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Redo (Ctrl+Shift+Z)"
        tooltip="Redo (Ctrl+Shift+Z)"
        unavailable={!canRedo}
        onClick={onRedo}
      >
        <Redo2 className="h-4 w-4" />
      </ToolbarButton>

      <Divider />

      <ToolbarButton
        label="Snap to horizontal, vertical and 45 degrees"
        tooltip={
          angleSnap
            ? 'Angle snap is on. Hold Shift to force it.'
            : 'Angle snap is off. Hold Shift to constrain.'
        }
        pressed={angleSnap}
        onClick={() => onAngleSnapChange(!angleSnap)}
      >
        <Magnet className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Clear all traced walls and openings"
        tooltip="Clear tracing (can be undone)"
        unavailable={!hasTracing}
        onClick={onClearTracing}
      >
        <Eraser className="h-4 w-4" />
      </ToolbarButton>

      <Divider />

      <label className="flex shrink-0 items-center gap-2 px-1 text-sm font-medium text-zinc-700">
        <span className="whitespace-nowrap">Plan opacity</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(planOpacity * 100)}
          onChange={(event) => onPlanOpacityChange(Number(event.target.value) / 100)}
          aria-valuetext={`${Math.round(planOpacity * 100)} percent`}
          className="h-11 w-24 cursor-pointer accent-brand-600 lg:h-6"
        />
        <span className="w-10 tabular-nums text-zinc-600">{Math.round(planOpacity * 100)}%</span>
      </label>
    </div>
  )
}
