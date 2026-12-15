import type { FrontPage, GalleryImage } from './deck'
import { textBoxLines } from './text-layout'

export const templateFields = ['Show', 'Date', 'Venue', 'Exhibitor', 'Booth', 'Space', 'Open side'] as const
export const structureOptions = [
  'Main structures are wooden with roll painted & laminated',
  'Counters are wooden with spray painted',
  '5cm platform with stainless steel edge trim & carpet',
]
const referenceMaterials = [
  ['75’’ TV mounted (with USB and HDMI port and cable)', '1'],
  ['60’’ TV mounted (with USB and HDMI port and cable)', '4'],
  ['55’’ TV mounted (with USB and HDMI port and cable)', '2'],
  ['Three-seated sofa', '1'], ['Two-seated sofa', '1'], ['Meeting table', '2'], ['Office chairs', '14'],
  ['Floor lamp', '2'], ['Up and Down light', '2'], ['Table flower', '7'], ['A4 brochure holder', '2'],
  ['Bar stool', '2'], ['Coffee machine', '1 + 500 capsules of coffee'], ['Disposable cups', '600 pcs'],
  ['Water dispenser', '1'], ['Bottled water (18.9 Litre)', '4 bottles'], ['Water 330ml', '4 boxes (96 pcs each)'],
  ['Storage rack (storage room)', '1'], ['Clothes hanger (storage room)', '2'], ['Airport belt', '2'],
]
export const materialOptions = referenceMaterials.map(([name]) => name)
export const lightKinds = {
  arm: 'Arm light',
  down: 'Down light',
  hqi: 'HQI',
  socket: 'Socket',
  extension: 'Extension cord',
} as const
export type LightKind = keyof typeof lightKinds
export type TemplateLight = { id: string; kind: LightKind; name: string }
export type BoothTemplate = {
  details: Record<typeof templateFields[number], string>
  structures: string[]
  materials: { id: string; name: string; quantity: string }[]
  customMaterials: string[]
  lights: TemplateLight[]
}
const referenceTemplate: BoothTemplate = {
  details: { Show: 'IBC 2026', Date: 'Sept.11–14, 2026', Venue: 'RAI Amsterdam',
    Exhibitor: 'SDMC', Booth: '1.B33', Space: '10*12=120sqm', 'Open side': '3 open sides' },
  structures: structureOptions,
  materials: referenceMaterials.map(([name, quantity], index) => ({ id: 'reference-' + index, name, quantity })),
  customMaterials: [],
  lights: Object.entries(lightKinds).map(([kind, name]) => ({ id: 'reference-' + kind, kind: kind as LightKind, name })),
}
const key = 'booth-annotator:template-defaults:v1'
export function readTemplateDefaults(): BoothTemplate {
  try {
    const value = localStorage.getItem(key)
    if (value) return JSON.parse(value) as BoothTemplate
  } catch { /* Use reference defaults when storage is unavailable. */ }
  return referenceTemplate
}
export function rememberTemplate(template: BoothTemplate) {
  try { localStorage.setItem(key, JSON.stringify(template)) }
  catch { /* The canvas keeps its own saved copy. */ }
}
export const templateBulletX = .40
export const templateLightIconX = .59
export const templateImageFrame = { x: 5.85, y: .68, w: 7.02, h: 6.12 }
export function templateLightCounts(page: FrontPage) {
  const counts = new Map<string, number>()
  for (const item of page.items ?? []) {
    if (item.templateLightId) counts.set(item.templateLightId, (counts.get(item.templateLightId) ?? 0) + 1)
  }
  return counts
}

const builtInLightIds: Partial<Record<LightKind, string>> = { arm: 'builtin:long-arm-spotlight', hqi: 'builtin:metal-halide' }
const iconPaths: Record<'down' | 'socket' | 'extension', string> = {
  down: '<circle cx="12" cy="12" r="9" fill="#fff" stroke="#9c5300" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="#f6aa38"/>',
  socket: '<rect x="3" y="3" width="18" height="18" rx="3" fill="#fff" stroke="#145898" stroke-width="2"/><path d="M9 8v5m6-5v5m-3 2v3" stroke="#145898" stroke-width="2"/>',
  extension: '<rect x="3" y="4" width="11" height="14" rx="2" fill="#fff" stroke="#347550" stroke-width="2"/><path d="M7 8h3m-3 3h3m-3 3h3m4-1h3a4 4 0 0 1 0 8h-3" fill="none" stroke="#347550" stroke-width="2"/>',
}
export function templateLightGraphic(kind: LightKind, gallery: GalleryImage[]): GalleryImage {
  const existing = gallery.find(item => item.id === builtInLightIds[kind])
  if (existing) return existing
  const path = iconPaths[kind as keyof typeof iconPaths]
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24">' + (path ?? '') + '</svg>'
  return { id: 'template-icon:' + kind, name: lightKinds[kind], data: 'data:image/svg+xml;base64,' + btoa(svg), w: .30, h: .30 }
}

export function templateLayout(page: FrontPage) {
  const template = page.template
  if (!template) return []
  const counts = templateLightCounts(page)
  const rows = [
    ...templateFields.map(field => ({ text: field + ': ' + template.details[field], color: '202731' })),
    { text: '', color: '202731' },
    ...template.structures.map(text => ({ text, color: 'C62828' })),
    { text: '', color: '202731' },
    ...template.materials.filter(item => item.name.trim()).map(item => ({
      text: item.quantity ? item.name + ' × ' + item.quantity : item.name, color: '202731',
    })),
    { text: '', color: '202731' },
    ...template.lights.map(light => ({
      text: (light.name || lightKinds[light.kind]) + ' × ' + (counts.get(light.id) ?? 0), light: light.kind, color: '202731',
    })),
  ]
  const buildLines = (font: number) => rows.flatMap(row => {
    const light = 'light' in row ? row.light as LightKind : undefined
    const x = light ? .87 : .58
    const w = 5.55 - x
    return textBoxLines(row.text, { font, color: '#202731', fontFamily: 'Arial' }, w).map((text, index) => ({
      text, bullet: index === 0 && Boolean(text.trim()), color: row.color, light: index === 0 ? light : undefined, x, w,
      h: (text ? 1.25 : .55) * font / 72, font,
    }))
  })
  let font = Math.min(13, 410 / Math.max(1, rows.length))
  let lines = buildLines(font)
  for (let pass = 0; pass < 3; pass++) {
    const height = lines.reduce((sum, line) => sum + line.h, 0)
    if (height <= 6.8) break
    font *= 6.8 / height
    lines = buildLines(font)
  }
  let y = .36
  return lines.map(line => {
    const position = { ...line, y }
    y += line.h
    return position
  })
}
