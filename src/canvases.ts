import type { Project } from './project'
import type { LayoutCanvas } from './deck'

export function layoutCanvases(project: Project): LayoutCanvas[] {
  if (project.layouts) return project.layouts
  const front = project.front
  if (!front) return []
  return [
    { id: 'legacy-overview', name: '项目概况和配置清单', page: front.overview, legacy: 'overview' },
    { id: 'legacy-plan', name: '平面图和视图', page: front.plan, legacy: 'plan' },
  ]
}

export function canvasOrder(project: Project) {
  const ids = [...layoutCanvases(project).map(item => item.id), ...project.photos.map(photo => photo.id)]
  return [...new Set([...(project.order ?? []).filter(id => ids.includes(id)), ...ids])]
}
