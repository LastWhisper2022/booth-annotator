import { slideWidth, slideHeight, type DeviceSize, type DeviceType, type Front, type FrontPage, type GalleryImage, type LayoutCanvas } from './deck'
import type { LabelLanguage, LabelTexts, Mark } from './ppt'

export type Material = { zh: string; zhHant?: string; en: string; aliases: string }
export type Photo = { id: string; name: string; blob: Blob; marks: Mark[] }
export type MaterialSelection = { text: string; texts?: LabelTexts }
export type Project = { deviceSizes?: Partial<Record<DeviceType, DeviceSize>>; gallery?: GalleryImage[]; lastMaterial?: MaterialSelection; layouts?: LayoutCanvas[]; order?: string[]; canvas?: string; front?: Front; language?: LabelLanguage; id: string; name: string; photos: Photo[]; active: string; materials: Material[]; recent: string[] }
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('booth-annotator', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('projects')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
  request.onblocked = () => reject(new Error('数据库升级被其他窗口阻止'))
})
function editableBackground(page: FrontPage) {
  const { backdrop, ...rest } = page as FrontPage & { backdrop?: string }
  if (!backdrop) return page
  return { ...rest, images: [{ id: crypto.randomUUID(), name: '原背景图', data: backdrop, x: 0, y: 0,
    w: slideWidth, h: slideHeight, devices: [], counted: false }, ...page.images] }
}

function migrateBackgrounds(project: Project): Project {
  const front = project.front
  return { ...project, front: front && { ...front, overview: editableBackground(front.overview), plan: editableBackground(front.plan) },
    layouts: project.layouts?.map(canvas => ({ ...canvas, page: editableBackground(canvas.page) })) }
}

export async function loadProject(): Promise<Project | undefined> {
  const db = await database
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').get('current')
    request.onsuccess = () => resolve(request.result && migrateBackgrounds(request.result))
    request.onerror = () => reject(request.error)
  })
}
export async function saveProject(project: Project) {
  const db = await database
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.objectStore('projects').put(project, 'current')
  })
}
export async function hasPreviousDraft() {
  const db = await database
  return new Promise<boolean>((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').getKey('previous')
    request.onsuccess = () => resolve(request.result !== undefined)
    request.onerror = () => reject(request.error)
  })
}

export async function switchDraft(current: Project, next?: Project) {
  const db = await database
  return new Promise<Project | undefined>((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite')
    const store = transaction.objectStore('projects')
    let active: Project | undefined
    transaction.oncomplete = () => resolve(active)
    transaction.onabort = () => reject(transaction.error)
    function swap(draft: Project) {
      active = { ...draft, materials: current.materials, gallery: current.gallery, deviceSizes: current.deviceSizes }
      store.put(current, 'previous')
      store.put(active, 'current')
    }
    if (next) swap(next)
    else {
      const request = store.get('previous')
      request.onsuccess = () => {
        if (request.result) swap(migrateBackgrounds(request.result))
      }
    }
  })
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = url
  })
}
export async function decodePhoto(blob: Blob) {
  const url = URL.createObjectURL(blob)
  try { return await loadImage(url) }
  finally { URL.revokeObjectURL(url) }
}
