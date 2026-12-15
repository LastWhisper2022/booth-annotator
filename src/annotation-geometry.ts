import { areaBounds, resolveAnchor, type AnnotationArea, type SlideImage } from './deck'
import type { Point } from './ppt'

export const defaultAnnotationLine = '#cf292f'
export const annotationDash = '.085 .055'
export const defaultPolygonBorderWidth = 2

export function areaBorderWidth(area: AnnotationArea) {
  if (area.kind === 'polygon' && area.borderWidth !== undefined) return area.borderWidth
  const glow = area.glow ? areaGlowStrength(area) / 60 : 0
  return (area.kind === 'polygon' ? defaultPolygonBorderWidth : 1.94) + 1.3 * Math.min(1, glow)
}

export function areaIsFilled(area: AnnotationArea) {
  return area.filled ?? area.kind === 'polygon'
}

export function areaGlowStrength(area: Pick<AnnotationArea, 'glowStrength'>) {
  return area.glowStrength ?? 60
}

export function areaTransparency(area: Pick<AnnotationArea, 'transparency' | 'glow'>) {
  return area.transparency ?? (area.glow ? 76 : 83)
}

export function roundedAreaRadius(w: number, h: number) {
  return Math.min(w, h) * .16
}

export function annotationLeader(point: Point, box: { x: number; y: number; w: number; h: number },
  area: AnnotationArea | undefined, images: SlideImage[]) {
  const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 }
  let start = point
  if (area) {
    const points = area.points.map(vertex => resolveAnchor(vertex, images))
    const { x, y, w, h } = areaBounds(points)
    let outline = points
    if (area.kind === 'rectangle') outline = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]
    if (area.kind === 'rounded') {
      const r = roundedAreaRadius(w, h)
      outline = [[x + w - r, y + r], [x + w - r, y + h - r], [x + r, y + h - r], [x + r, y + r]]
        .flatMap(([cx, cy], corner) => Array.from({ length: 17 }, (_, step) => {
          const angle = (corner - 1 + step / 16) * Math.PI / 2
          return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r }
        }))
    }
    let nearest = Infinity
    outline.forEach((a, index) => {
      const b = outline[(index + 1) % outline.length]
      const dx = b.x - a.x, dy = b.y - a.y
      const length = dx * dx + dy * dy
      const projection = length ? ((center.x - a.x) * dx + (center.y - a.y) * dy) / length : 0
      const offset = Math.max(0, Math.min(1, projection))
      const edge = { x: a.x + offset * dx, y: a.y + offset * dy }
      const distance = Math.hypot(edge.x - center.x, edge.y - center.y)
      if (distance < nearest) { nearest = distance; start = edge }
    })
  }
  return { start, end: {
    x: Math.max(box.x, Math.min(box.x + box.w, start.x)),
    y: Math.max(box.y, Math.min(box.y + box.h, start.y)),
  } }
}
