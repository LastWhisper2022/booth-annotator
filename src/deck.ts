import type { BoothTemplate } from './booth-template'
import type { LabelLanguage, LabelTexts, Point } from './ppt'
export const slideWidth = 40 / 3
export const slideHeight = 7.5
export const deviceTypes = ['灯具', '插座'] as const
export type DeviceType = typeof deviceTypes[number]
export type DeviceSize = { w: number; h: number; rotation?: number }
export type Device = { type: DeviceType; x: number; y: number } & Partial<DeviceSize>
export const defaultDeviceSize: DeviceSize = { w: .27, h: .27 }
export const defaultGridColor = '#2b6caa'
export type Grid = { width: number; depth: number; step: number; color?: string }
export type SlideImage = {
  id: string; name: string; data: string; x: number; y: number; w: number; h: number
  grid?: Grid; counted?: boolean; locked?: boolean; cover?: boolean; devices: Device[]
}
export type CanvasAnchor = Point & { imageId?: string }
export type AnnotationAreaKind = 'rectangle' | 'rounded' | 'polygon'
export type AnnotationArea = { kind: AnnotationAreaKind; points: CanvasAnchor[]; color: string; glow: boolean; glowStrength?: number; filled?: boolean; transparency?: number; borderWidth?: number }

export function areaBounds(points: Point[]) {
  const x = Math.min(...points.map(point => point.x))
  const y = Math.min(...points.map(point => point.y))
  return { x, y, w: Math.max(...points.map(point => point.x)) - x, h: Math.max(...points.map(point => point.y)) - y }
}
export function resolveAnchor(anchor: CanvasAnchor, images: SlideImage[]): Point {
  const image = anchor.imageId && images.find(item => item.id === anchor.imageId)
  return image ? { x: image.x + image.w * anchor.x, y: image.y + image.h * anchor.y } : anchor
}
export type GalleryImage = { id: string; name: string; data: string } & DeviceSize
export const canvasFonts = [
  { name: 'Noto Sans SC', label: '思源黑体', fallback: 'sans-serif' },
  { name: 'Microsoft YaHei', label: '微软雅黑', fallback: 'PingFang SC, sans-serif' },
  { name: 'SimSun', label: '宋体', fallback: 'Songti SC, serif' },
  { name: 'KaiTi', label: '楷体', fallback: 'Kaiti SC, serif' },
  { name: 'Arial', label: 'Arial', fallback: 'sans-serif' },
  { name: 'Times New Roman', label: 'Times New Roman', fallback: 'serif' },
] as const
type CanvasFont = typeof canvasFonts[number]['name']

export type TextWeight = 300 | 400 | 500 | 600 | 700 | 900
export type TextList = 'ordered' | 'unordered'
export const defaultTextLineHeight = 1.2
export type TextStyle = { lineHeight?: number; letterSpacing?: number; weight?: TextWeight; font: number; fontFamily?: CanvasFont; bold?: boolean; color: string }
export const defaultTextStyle: TextStyle = { font: 24, color: '#202731' }

export type CanvasItem = { id: string; x: number; y: number; templateLightId?: string } & (
  ({ text: string; textWidth?: number; list?: TextList; listEnd?: number; anchor?: CanvasAnchor; area?: AnnotationArea; lineColor?: string; dashed?: boolean; texts?: LabelTexts } & TextStyle) | Omit<Device, 'x' | 'y'> | { material: GalleryImage }
)
export type FrontPage = { template?: BoothTemplate; images: SlideImage[]; trimToImageId?: string; background?: string; items?: CanvasItem[] }
export type LayoutCanvas = { id: string; name: string; page: FrontPage; legacy?: 'overview' | 'plan' }
export const emptyPage: FrontPage = { images: [] }
export type Front = { event: string; booth: string; size: string; overview: FrontPage; plan: FrontPage; rows: { name: string; quantity: string }[] }
export const emptyFront: Front = {
  event: '', booth: '', size: '', overview: { images: [] }, plan: { images: [] }, rows: [],
}
export function gridLines(length: number, step: number) {
  const count = Math.ceil(length / step)
  if (!Number.isFinite(count) || count < 1 || count > 40) return [0, length]
  return [...Array.from({ length: count }, (_, i) => i * step), length]
}
export function configuration(front: Front) {
  return [...front.rows, ...deviceTypes.flatMap(name => {
    const count = front.plan.images.reduce((sum, image) => sum + (image.counted === false ? 0 : image.devices.filter(device => device.type === name).length), 0)
    return count ? [{ name, quantity: String(count) }] : []
  })]
}

export function canvasText(item: Extract<CanvasItem, {text:string}>, language: LabelLanguage) {
  return item.texts?.[language] || item.text
}
export function canvasLabelBox(text: string, font: number) {
  const width = [...text].reduce((size, character) => size + (character.charCodeAt(0) > 255 ? 1 : .64), 0)
  return { w: Math.max(.6, width * font / 72 + .24), h: font / 72 + .18 }
}
