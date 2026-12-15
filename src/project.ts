import { slideWidth, slideHeight, type DeviceSize, type DeviceType, type Front, type FrontPage, type GalleryImage, type LayoutCanvas, type TextStyle } from './deck'
import type { LabelLanguage, LabelTexts, Mark } from './ppt'

export type Material = { zh: string; zhHant?: string; en: string; aliases: string }
export type Photo = { id: string; name: string; blob: Blob; marks: Mark[] }
export type MaterialSelection = { text: string; texts?: LabelTexts }
export type Project = { updatedAt?: number; deviceSizes?: Partial<Record<DeviceType, DeviceSize>>; gallery?: GalleryImage[]; lastMaterial?: MaterialSelection; lastTextStyle?: TextStyle; polygonBorderWidth?: number; layouts?: LayoutCanvas[]; order?: string[]; canvas?: string; front?: Front; language?: LabelLanguage; id: string; name: string; photos: Photo[]; active: string; materials: Material[]; recent: string[] }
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

const projectKey = (id: string) => 'project:' + id

export async function initializeProjects(): Promise<Project | undefined> {
  const db = await database
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite')
    const store = transaction.objectStore('projects')
    const current = store.get('current')
    const migration = store.get('project-manager-migrated')
    let active: Project | undefined
    transaction.oncomplete = () => resolve(active)
    transaction.onabort = () => reject(transaction.error)
    current.onsuccess = () => { active = current.result && migrateBackgrounds(current.result) }
    migration.onsuccess = () => {
      if (migration.result) return
      if (active) store.put(active, projectKey(active.id))
      const previous = store.get('previous')
      previous.onsuccess = () => {
        if (previous.result && previous.result.id !== active?.id) {
          const migrated = migrateBackgrounds(previous.result)
          store.put(migrated, projectKey(migrated.id))
        }
        store.put(true, 'project-manager-migrated')
      }
    }
  })
}

export type ProjectSummary = Pick<Project, 'id' | 'name' | 'updatedAt'> & { pages: number }
export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await database
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects')
      .openCursor(IDBKeyRange.bound('project:', 'project:￿'))
    const projects: ProjectSummary[] = []
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve(projects.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)))
        return
      }
      const { id, name, updatedAt, layouts, front, photos } = cursor.value as Project
      projects.push({ id, name, updatedAt, pages: (layouts?.length ?? (front ? 2 : 0)) + photos.length })
      cursor.continue()
    }
  })
}

export async function getProject(id: string): Promise<Project | undefined> {
  const db = await database
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').get(projectKey(id))
    request.onsuccess = () => resolve(request.result && migrateBackgrounds(request.result))
    request.onerror = () => reject(request.error)
  })
}

export async function saveProject(project: Project) {
  const db = await database
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite')
    const store = transaction.objectStore('projects')
    const snapshot = { ...project, updatedAt: Date.now() }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    store.put(snapshot, projectKey(project.id))
    store.put(snapshot, 'current')
  })
}

export async function deleteProject(id: string) {
  const db = await database
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite')
    const store = transaction.objectStore('projects')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    store.delete(projectKey(id))
    const current = store.get('current')
    current.onsuccess = () => { if (current.result?.id === id) store.delete('current') }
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
