import longArmSpotlight from './assets/long-arm-spotlight.png?inline'
import metalHalide from './assets/metal-halide.png?inline'
import type { GalleryImage } from './deck'

const builtInGallery: GalleryImage[] = [
  { id: 'builtin:long-arm-spotlight', name: '长臂射灯', data: longArmSpotlight, w: .48, h: .321 },
  { id: 'builtin:metal-halide', name: '金卤灯', data: metalHalide, w: .34, h: .317 },
]
const builtInIds = new Set(builtInGallery.map(item => item.id))

export function isBuiltInMaterial(id: string) {
  return builtInIds.has(id)
}

export function galleryWithBuiltIns(saved: GalleryImage[]) {
  const byId = new Map(saved.map(item => [item.id, item]))
  return [
    ...builtInGallery.map(item => byId.get(item.id) ?? item),
    ...saved.filter(item => !isBuiltInMaterial(item.id)),
  ]
}
