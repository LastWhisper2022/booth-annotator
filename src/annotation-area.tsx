import { useId } from 'react'
import { annotationDash, areaBorderWidth, areaGlowStrength, areaIsFilled, areaTransparency, roundedAreaRadius } from './annotation-geometry'
import type { Point } from './ppt'
import { areaBounds, resolveAnchor, type AnnotationArea, type SlideImage } from './deck'

export function AnnotationAreaShape({ area, images, dashed = false, interactive = false }: {
  area: AnnotationArea
  images: SlideImage[]
  dashed?: boolean
  interactive?: boolean
}) {
  const points = area.points.map(point => resolveAnchor(point, images))
  const bounds = areaBounds(points)
  const glow = area.glow ? areaGlowStrength(area) / 60 : 0
  const attributes = {
    fill: areaIsFilled(area) ? area.color : 'none',
    fillOpacity: (100 - areaTransparency(area)) / 100,
    stroke: area.color,
    strokeDasharray: dashed ? annotationDash : undefined,
    strokeWidth: areaBorderWidth(area) / 72,
    strokeLinejoin: 'round' as const,
    pointerEvents: interactive ? 'visible' : 'none',
    style: glow > 0 ? { filter: `drop-shadow(0 0 ${3 * glow}px ${area.color}) drop-shadow(0 0 ${6 * glow}px ${area.color})` } : undefined,
  }
  return area.kind === 'polygon'
    ? <polygon className={interactive ? 'annotation-area-shape movable-annotation-area' : 'annotation-area-shape'} points={points.map(point => `${point.x},${point.y}`).join(' ')} {...attributes}/>
    : <rect className={interactive ? 'annotation-area-shape movable-annotation-area' : 'annotation-area-shape'} x={bounds.x} y={bounds.y} width={bounds.w} height={bounds.h}
      rx={area.kind === 'rounded' ? roundedAreaRadius(bounds.w, bounds.h) : undefined} {...attributes}/>
}

export function AnnotationArrow({ start, end, color, dashed }: { start: Point; end: Point; color: string; dashed?: boolean }) {
  const marker = useId()
  return <g pointerEvents="none">
    <defs><marker id={marker} markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
      <path d="M0 0L6 3L0 6Z" fill={color}/>
    </marker></defs>
    <line x1={start.x} y1={start.y} x2={end.x} y2={end.y}
      stroke={color} strokeWidth=".018" strokeDasharray={dashed ? annotationDash : undefined} markerEnd={`url(#${marker})`}/>
  </g>
}
