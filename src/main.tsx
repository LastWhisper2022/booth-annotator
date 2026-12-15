/// <reference types="vite/client" />

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Stage, Layer, Image as Picture, Arrow, Rect, Text, Circle, Group } from 'react-konva'
import { appendSlides, photoFont, labelWidth, labelEdge, type LabelLanguage, type LabelTexts, type Mark, type Point } from './ppt'
import { decodePhoto, deleteProject, getProject, initializeProjects, listProjects, saveProject, type ProjectSummary, type Material, type MaterialSelection, type Photo, type Project } from './project'
import { defaultDeviceSize, emptyFront, emptyPage, type LayoutCanvas, type Front, type GalleryImage, type DeviceType, type DeviceSize } from './deck'
import { canvasOrder, layoutCanvases } from './canvases'
import { FrontEditor } from './front-editor'
import { Popover, PopoverTrigger, PopoverContent, PopoverClose } from './components/ui/popover'
import { Badge } from './components/ui/badge'
import { Input } from './components/ui/input'
import { Dialog, DialogContent, DialogTitle } from './components/ui/dialog'
import '@fontsource-variable/noto-sans-sc'
import './shadcn.css'
import { Button, IconButton, LabelLanguageSelect } from './ui'
import { ChevronLeftIcon, ChevronRightIcon, CounterClockwiseClockIcon, LayersIcon,
  Cross2Icon, FileTextIcon, EnterFullScreenIcon, HandIcon, Pencil2Icon, PlusIcon, ReaderIcon,
  ReloadIcon, TrashIcon, ZoomInIcon, ZoomOutIcon } from '@radix-ui/react-icons'
import './style.css'

const projectsPerPage = 8

const materials = [
  ['刻字贴', 'Vinyl-cut sticker', '贴字 logo'],
  ['透明亚克力', 'Clear acrylic', '压克力'],
  ['灯带', 'Lighting strips', '发光'],
  ['喷漆木作', 'Spray-painted wood', '木板 木结构'],
  ['灯箱', 'Light box', '发光画面'],
  ['地毯', 'Carpet', '地面'],
]
const traditionalNames: Record<string, string> = {
  刻字贴: '刻字貼', 透明亚克力: '透明壓克力', 灯带: '燈帶',
  喷漆木作: '噴漆木作', 灯箱: '燈箱', 地毯: '地毯',
}
const termTexts = ({ zh, zhHant, en }: Material): LabelTexts => ({
  zh, zhHant: zhHant || traditionalNames[zh], en,
})
const localize = (mark: Mark, language: LabelLanguage): Mark => ({
  ...mark, text: mark.texts?.[language] || mark.texts?.en || mark.text,
})
const PdfImport = lazy(() => import('./pdf-import'))
const builtIn = materials.map(([zh, en, aliases]) => ({ zh, zhHant: traditionalNames[zh], en, aliases }))
const newProject = (name: string): Project => ({
  id: crypto.randomUUID(), name, photos: [], active: '', materials: builtIn, recent: [],
})
const pptBaseName = (name: string) => name.trim().replace(/\.pptx$/i, '').replace(/[\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '') || '展位标注'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

type PageConfiguration = Pick<Front, 'event' | 'booth' | 'size' | 'rows'>
type CanvasSnapshot = { canvas: LayoutCanvas; config: PageConfiguration; label: string }
type CanvasHistory = { steps: CanvasSnapshot[]; cursor: number; batch?: string }

function pageConfiguration(front?: Front): PageConfiguration {
  const { event, booth, size, rows } = front ?? emptyFront
  return { event, booth, size, rows }
}

function App() {
  const canvasHistories = useRef(new Map<string, CanvasHistory>())
  const [project, setProject] = useState<Project>()
  const restoredProject = useRef<Project | undefined>(undefined)
  const [saveResult, setSaveResult] = useState<{ snapshot: Project; message: string }>()
  const saved = !project ? '' : saveResult?.snapshot === project ? saveResult.message : '保存中…'
  const layouts = project ? layoutCanvases(project) : []
  const order = project ? canvasOrder(project) : []
  const currentCanvas = project?.canvas && order.includes(project.canvas) ? project.canvas :
    project?.active && order.includes(project.active) ? project.active : order[0]
  const frontPage = layouts.find(item => item.id === currentCanvas)
  const canvasHistory = frontPage && canvasHistories.current.get(frontPage.id)
  const [pdfFile, setPdfFile] = useState<File>()
  const [importingPdf, setImportingPdf] = useState(false)
  const pdfInput = useRef<HTMLInputElement>(null)
  const [managerContent, setManagerContent] = useState<HTMLDivElement | null>(null)
  const [projectManager, setProjectManager] = useState(false)
  const [projectsReady, setProjectsReady] = useState(false)
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [projectPage, setProjectPage] = useState(1)
  const projectPageCount = Math.max(1, Math.ceil(projects.length / projectsPerPage))
  const currentProjectPage = Math.min(projectPage, projectPageCount)
  const firstProjectIndex = (currentProjectPage - 1) * projectsPerPage
  const [projectName, setProjectName] = useState('')
  const [projectToExport, setProjectToExport] = useState<string>()
  const [exportName, setExportName] = useState('')
  const [lexicon, setLexicon] = useState(false)
  const [canvasListCollapsed, setCanvasListCollapsed] = useState(false)
  const [draggedPhoto, setDraggedPhoto] = useState('')
  const [dropTarget, setDropTarget] = useState('')
  const photo = project?.photos.find(item => item.id === currentCanvas)
  const photoId = photo?.id
  const photoBlob = photo?.blob
  const [picture, setPicture] = useState<HTMLImageElement>()
  const [size, setSize] = useState({ width: 800, height: 500 })
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 })
  const [panning, setPanning] = useState(false)
  const [histories, setHistories] = useState<Record<string, { steps: Mark[][]; cursor: number }>>({})
  const [selected, setSelected] = useState('')
  const [drag, setDrag] = useState<{ id: string; label?: Point; tip?: Point }>()
  const [picker, setPicker] = useState<{ tip: Point; id?: string; reuse?: MaterialSelection }>()
  const [query, setQuery] = useState('')
  const [legacyMarkMode, setLegacyMarkMode] = useState(false)
  const [locked, setLocked] = useState<Pick<Mark, 'text' | 'texts'>>()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const canvas = useRef<HTMLDivElement>(null)
  const activePicture = picture && picture.dataset.id === photoId ? picture : undefined
  const language = project?.language ?? 'en'
  const changeLanguage = (language: LabelLanguage) => setProject(previous => previous && { ...previous, language })
  const marks = photo?.marks ?? []
  const lockedText = locked?.texts?.[language] || locked?.texts?.en || locked?.text
  const { steps: history, cursor } = (photoId && histories[photoId]) || { steps: [marks], cursor: 0 }
  const width = activePicture?.naturalWidth ?? 1
  const height = activePicture?.naturalHeight ?? 1
  const font = photoFont(width)
  const scale = Math.max(.01, Math.min((size.width - 32) / width, (size.height - 32) / height)) * zoom
  const origin = { x: (size.width - width * scale) / 2 + pan.x, y: (size.height - height * scale) / 2 + pan.y }
  const results = (project?.materials ?? []).filter(term =>
    [...Object.values(termTexts(term)), term.aliases].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => {
      const recent = project?.recent ?? []
      const rank = (text: string) => recent.includes(text) ? recent.indexOf(text) : recent.length
      const exact = (entry: Material) => Object.values(termTexts(entry)).some(word => word?.toLowerCase() === query.trim().toLowerCase())
      return Number(exact(b)) - Number(exact(a)) || rank(a.en) - rank(b.en)
    })

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(canvas.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    void initializeProjects().then(current => {
      restoredProject.current = current
      setProject(current)
      if (current) setSaveResult({ snapshot: current, message: '已保存到此浏览器' })
    }).catch(() => setStatus('无法读取本地项目')).finally(() => setProjectsReady(true))
  }, [])
  useEffect(() => {
    if (!project || project === restoredProject.current) return
    restoredProject.current = undefined
    let current = true
    saveProject(project).then(() => {
      if (current) setSaveResult({ snapshot: project, message: '已保存到此浏览器' })
    }, () => {
      if (current) setSaveResult({ snapshot: project, message: '保存失败，当前修改尚未保存' })
    })
    return () => { current = false }
  }, [project])
  useEffect(() => {
    if (!photoBlob || !photoId) return
    let current = true
    decodePhoto(photoBlob).then(next => {
      if (current) { next.dataset.id = photoId; setPicture(next) }
    }, () => { if (current) setStatus('读取图片失败') })
    return () => { current = false }
  }, [photoBlob, photoId])

  function storeMarks(next: Mark[]) {
    setProject(previous => previous && { ...previous, photos: previous.photos.map(item =>
      item.id === photoId ? { ...item, marks: next } : item) })
  }
  function commit(next: Mark[]) {
    if (!photoId) return
    setHistories({ ...histories, [photoId]: { steps: [...history.slice(0, cursor + 1), next], cursor: cursor + 1 } })
    storeMarks(next)
  }
  function update(id: string, patch: Partial<Mark>) {
    commit(marks.map(mark => mark.id === id ? { ...mark, ...patch } : mark))
  }
  function remove() {
    if (!marks.some(mark => mark.id === selected)) return
    commit(marks.filter(mark => mark.id !== selected))
    setSelected('')
  }
  function goToHistory(next: number) {
    if (!photoId || next < 0 || next >= history.length) return
    setHistories({ ...histories, [photoId]: { steps: history, cursor: next } })
    storeMarks(history[next])
    setPicker(undefined)
  }
  function undo() { goToHistory(cursor - 1) }
  function redo() { goToHistory(cursor + 1) }
  useEffect(() => {
    setSelected('')
    setPicker(undefined)
    setLegacyMarkMode(false)
    setDrag(undefined)
    setPan({ x: 0, y: 0 })
    setZoom(1)
  }, [photoId])
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      if (target.closest?.('[role=dialog]')) return
      if (event.key === 'Escape') {
        if (picker) setPicker(undefined)
        else { setLocked(undefined); setLegacyMarkMode(false); setPanning(false); setSelected('') }
      }
      if (target.closest?.('input, textarea, [contenteditable]')) return
      const key = event.key.toLowerCase()
      if ((event.metaKey || event.ctrlKey) && (key === 'z' || key === 'y')) {
        event.preventDefault()
        const direction = event.shiftKey || key === 'y' ? 1 : -1
        if (frontPage && canvasHistory) goToCanvasHistory(canvasHistory.cursor + direction)
        else if (photo) goToHistory(cursor + direction)
      }
      if (event.key === 'Delete' || event.key === 'Backspace') remove()
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })

  const clamp = (point: Point, w = 0, h = 0): Point => ({
    x: Math.max(0, Math.min(width - w, point.x)),
    y: Math.max(0, Math.min(height - h, point.y)),
  })
  function add(tip: Point, text: string, texts?: LabelTexts) {
    const w = labelWidth(texts?.[language] || text, font)
    const h = font * 1.8
    const candidates = [2.5, 4, 6, 9].flatMap(gap => [
      { x: tip.x + font * gap, y: tip.y - h - font * gap },
      { x: tip.x - w - font * gap, y: tip.y - h - font * gap },
      { x: tip.x + font * gap, y: tip.y + font * gap },
      { x: tip.x - w - font * gap, y: tip.y + font * gap },
    ]).map(point => clamp(point, w, h))
    const label = candidates.find(point => marks.every(mark =>
      point.x + w + font < mark.label.x || point.x > mark.label.x + labelWidth(localize(mark, language).text, font) + font ||
      point.y + h + font < mark.label.y || point.y > mark.label.y + h + font
    )) ?? candidates[0]
    const id = crypto.randomUUID()
    commit([...marks, { id, tip, label, text, texts }])
    setSelected(id)
  }
  function choose(value: string, texts?: LabelTexts) {
    const text = value.trim()
    if (!picker || !text) return
    if (picker.id) {
      const mark = marks.find(item => item.id === picker.id)!
      if (text !== localize(mark, language).text) {
        update(picker.id, { text, texts: undefined, label: clamp(mark.label, labelWidth(text, font), font * 1.8) })
      }
    } else {
      add(picker.tip, text, texts)
      setProject(previous => previous && { ...previous, lastMaterial: { text, texts }, recent: [text, ...previous.recent.filter(item => item !== text)].slice(0, 20) })
    }
    setPicker(undefined)
  }
  function edit(mark: Mark) { setSelected(mark.id); setQuery(localize(mark, language).text); setPicker({ id: mark.id, tip: mark.label }) }
  function selectCanvas(id: string) {
    setProject(previous => previous && { ...previous, canvas: id,
      active: previous.photos.some(photo => photo.id === id) ? id : previous.active })
  }
  function addCanvases(items: LayoutCanvas[]) {
    setProject(previous => previous && {
      ...previous, layouts: [...layoutCanvases(previous), ...items], order: [...canvasOrder(previous), ...items.map(item => item.id)],
      canvas: items[0].id,
    })
  }
  function addCanvas() {
    addCanvases([{ id: crypto.randomUUID(), name: '画布 ' + (order.length + 1), page: emptyPage }])
  }
  function choosePdf() { pdfInput.current?.click() }
  function moveCanvas(id: string, to: number) {
    setProject(previous => {
      if (!previous) return previous
      const order = canvasOrder(previous)
      const from = order.indexOf(id)
      if (from < 0 || to < 0 || to >= order.length || from === to) return previous
      order.splice(from, 1)
      order.splice(to, 0, id)
      return { ...previous, order, photos: order.flatMap(id => previous.photos.filter(photo => photo.id === id)) }
    })
  }
  function removeCanvas(id: string) {
    canvasHistories.current.delete(id)
    setHistories(previous => {
      if (!(id in previous)) return previous
      const remaining = { ...previous }
      delete remaining[id]
      return remaining
    })
    setProject(previous => {
      if (!previous) return previous
      const order = canvasOrder(previous)
      const index = order.indexOf(id)
      if (index < 0) return previous
      const next = order.filter(item => item !== id)
      const current = previous.canvas || previous.active || order[0]
      const canvas = current === id ? next[Math.min(index, next.length - 1)] : current
      const photos = previous.photos.filter(item => item.id !== id)
      return { ...previous, layouts: layoutCanvases(previous).filter(item => item.id !== id), photos,
        order: next, canvas, active: photos.some(item => item.id === previous.active) ? previous.active :
          photos.find(item => item.id === canvas)?.id ?? photos[0]?.id ?? '' }
    })
  }
  function endCanvasDrag() { setDraggedPhoto(''); setDropTarget('') }
  function applyCanvasSnapshot(snapshot: CanvasSnapshot) {
    setProject(previous => {
      if (!previous || previous.id !== project?.id) return previous
      const layouts = layoutCanvases(previous)
      if (!layouts.some(item => item.id === snapshot.canvas.id)) return previous
      return { ...previous, layouts: layouts.map(item => item.id === snapshot.canvas.id ? snapshot.canvas : item),
        front: snapshot.canvas.legacy === 'overview' ? { ...(previous.front ?? emptyFront), ...snapshot.config } : previous.front }
    })
  }
  function updateCanvas(canvas: LayoutCanvas, label: string, batch?: string, front?: Front) {
    if (!frontPage || frontPage.id !== canvas.id) return
    const initial: CanvasSnapshot = { canvas: frontPage, config: pageConfiguration(project?.front), label: '打开画布' }
    const history = canvasHistories.current.get(canvas.id) ?? { steps: [initial], cursor: 0 }
    const snapshot: CanvasSnapshot = { canvas, config: pageConfiguration(front ?? project?.front), label }
    const merge = batch && history.batch === batch && history.cursor === history.steps.length - 1
    const steps = [...history.steps.slice(0, history.cursor + (merge ? 0 : 1)), snapshot]
    canvasHistories.current.set(canvas.id, { steps, cursor: steps.length - 1, batch })
    applyCanvasSnapshot(snapshot)
  }
  function goToCanvasHistory(index: number) {
    const snapshot = canvasHistory?.steps[index]
    if (!frontPage || !canvasHistory || !snapshot || index === canvasHistory.cursor) return
    canvasHistories.current.set(frontPage.id, { ...canvasHistory, cursor: index, batch: undefined })
    applyCanvasSnapshot(snapshot)
  }
  function endCanvasHistoryBatch() {
    if (!frontPage) return
    const history = canvasHistories.current.get(frontPage.id)
    if (history) history.batch = undefined
  }
  async function run(message: string, operation: () => Promise<string>) {
    setBusy(true)
    setStatus(message)
    try { setStatus(await operation()) }
    catch (error) { setStatus('操作失败 · ' + (error instanceof Error ? error.message : '请重试')) }
    finally { setBusy(false) }
  }
  function openProjectManager() {
    setProjectPage(1)
    setProjectToExport(undefined)
    setProjectManager(true)
    void listProjects().then(setProjects, () => setStatus('无法读取本地项目'))
  }
  function activateProject(next: Project | undefined) {
    canvasHistories.current.clear()
    setHistories({})
    setLocked(undefined)
    setPicker(undefined)
    setSelected('')
    setProject(next)
  }
  function createProject() {
    if (busy) return
    const name = projectName.trim() || '未命名项目'
    void run('正在新建项目…', async () => {
      if (project) await saveProject(project)
      const canvas: LayoutCanvas = { id: crypto.randomUUID(), name: '画布 1', page: emptyPage }
      const next = {
        ...newProject(name), materials: project?.materials ?? builtIn, gallery: project?.gallery,
        deviceSizes: project?.deviceSizes, language: project?.language, lastTextStyle: project?.lastTextStyle, polygonBorderWidth: project?.polygonBorderWidth,
        layouts: [canvas], order: [canvas.id], canvas: canvas.id,
      }
      await saveProject(next)
      activateProject(next)
      setProjectName('')
      setProjectManager(false)
      return '已新建项目'
    })
  }
  function openProject(id: string) {
    if (busy) return
    if (id === project?.id) { setProjectManager(false); return }
    void run('正在打开项目…', async () => {
      if (project) await saveProject(project)
      const next = await getProject(id)
      if (!next) throw new Error('找不到该项目')
      await saveProject(next)
      activateProject(next)
      setProjectManager(false)
      return '已打开项目'
    })
  }
  function removeProject(id: string) {
    if (busy) return
    void run('正在删除项目…', async () => {
      await deleteProject(id)
      if (project?.id === id) activateProject(undefined)
      setProjects(previous => previous.filter(item => item.id !== id))
      return '已删除项目'
    })
  }
  async function exportPpt(id: string, name: string) {
    await run('正在生成可编辑 PPT…', async () => {
      const target = project?.id === id ? project : await getProject(id)
      if (!target) throw new Error('找不到该项目')
      const layouts = layoutCanvases(target)
      const order = canvasOrder(target)
      if (!order.length) throw new Error('该项目没有画布')
      const language = target.language ?? 'en'
      const placeholder: LayoutCanvas = { id: '', name: '', page: emptyPage }
      const basePages = layouts.length ? layouts : [placeholder]
      const front = { ...(target.front ?? emptyFront), plan: layouts.find(item => item.legacy === 'plan')?.page ?? emptyPage }
      const template = await (await import('./new-ppt')).createFront(target.name, front, basePages, language)
      const pages = []
      for (const item of target.photos) {
        const photo = await decodePhoto(item.blob)
        pages.push({ image: item.blob, width: photo.naturalWidth, height: photo.naturalHeight,
          marks: item.marks.map(mark => localize(mark, language)), font: photoFont(photo.naturalWidth) })
      }
      const pageIds = [...basePages.map(item => item.id), ...target.photos.map(item => item.id)]
      const content = await appendSlides(template, pages, order.map(id => pageIds.indexOf(id)))
      const filename = pptBaseName(name) + '.pptx'
      download(content, filename)
      setProjectToExport(undefined)
      return '已导出 ' + filename
    })
  }
  function saveGalleryImage(image: GalleryImage) {
    setProject(previous => {
      if (!previous) return previous
      const gallery = previous.gallery ?? []
      return { ...previous, gallery: gallery.some(item => item.id === image.id) ?
        gallery.map(item => item.id === image.id ? image : item) : [...gallery, image] }
    })
  }
  function removeGalleryImage(id: string) {
    setProject(previous => previous && { ...previous, gallery: previous.gallery?.filter(item => item.id !== id) })
  }
  function useTerm(term: Material, index?: number) {
    setProject(previous => {
      if (!previous) return previous
      const entries = [...previous.materials]
      if (index === undefined) {
        if (!entries.some(item => item.en.toLowerCase() === term.en.toLowerCase())) entries.push(term)
      } else entries[index] = term
      return { ...previous, materials: entries }
    })
  }
  const chosen = marks.find(mark => mark.id === selected)

  return <>
    <input ref={pdfInput} hidden type="file" accept=".pdf,application/pdf" aria-label="选择 PDF 文件" onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) setPdfFile(file)
    }}/>
    <main className={!project ? 'no-project' : canvasListCollapsed ? 'canvas-list-collapsed' : undefined}>
      {project && <nav className="photos" aria-label="画布列表">
        <div className="sidebar-heading">
          {!canvasListCollapsed && <h2>画布 <Badge variant="secondary">{order.length}</Badge></h2>}
          <div className="sidebar-actions">
            {!canvasListCollapsed && <IconButton className="primary add-canvas-button" size="1"
              label="新增画布" icon={PlusIcon} disabled={!project || busy} onClick={addCanvas}/>}
          </div>
        </div>
        <div id="canvas-list-body" className="canvas-list-body" hidden={canvasListCollapsed}>
        <div className="photo-list">{order.map((id, index) => {
          const item = project?.photos.find(photo => photo.id === id)
          const layout = layouts.find(canvas => canvas.id === id)
          const dropSide = draggedPhoto && dropTarget === id && draggedPhoto !== id ?
            order.indexOf(draggedPhoto) < index ? 'after' : 'before' : undefined
          return <div key={id} className="photo-row" draggable={!busy} data-dragging={draggedPhoto === id || undefined} data-drop-side={dropSide}
            onDragStart={event => {
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', id)
              setDraggedPhoto(id)
            }}
            onDragEnd={endCanvasDrag}
            onDragOver={event => {
              if (!draggedPhoto || busy) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              setDropTarget(id)
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                setDropTarget(previous => previous === id ? '' : previous)
              }
            }}
            onDrop={event => {
              if (!draggedPhoto || busy) return
              event.preventDefault()
              moveCanvas(draggedPhoto, index)
              endCanvasDrag()
            }}>
            <Button className="photo-button" disabled={busy} aria-pressed={id === currentCanvas} onClick={() => selectCanvas(id)}
              onKeyDown={event => {
                if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
                event.preventDefault()
                moveCanvas(id, index + (event.key === 'ArrowUp' ? -1 : 1))
              }} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown">
              <span className="canvas-thumbnail" aria-hidden="true"
                style={{ backgroundColor: layout?.page.background }}>
                {item ? <Thumbnail blob={item.blob}/> : layout?.page.images[0] ?
                  <img src={layout.page.images[0].data} alt="" loading="lazy"/> : <span className="blank-thumbnail"/>}
              </span>
              <span className="canvas-list-label"><strong>{index + 1}. {item?.name ?? layout?.name}</strong>
                {item && <small>{item.marks.length} 条标注</small>}</span>
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <IconButton danger className="canvas-card-delete" size="1" label="移除画布" title="移除画布" icon={TrashIcon} disabled={busy}/>
              </PopoverTrigger>
              <PopoverContent side="right" align="end" sideOffset={8}
                aria-label="确认删除画布" className="canvas-delete-confirmation">
                <p className="canvas-delete-title">删除这张画布？</p>
                <p>画布和其中的内容将一起删除。</p>
                <div className="actions">
                  <PopoverClose asChild><Button size="1">取消</Button></PopoverClose>
                  <PopoverClose asChild><Button size="1" danger variant="solid" onClick={() => removeCanvas(id)}>删除画布</Button></PopoverClose>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        })}</div>
        </div>
        <div className="canvas-sidebar-footer">
          <IconButton showLabel={!canvasListCollapsed} className="primary project-manager-button" icon={LayersIcon}
            label="管理 PPT" disabled={busy || !projectsReady} onClick={openProjectManager}/>
          <IconButton className="sidebar-toggle" size="2"
            label={canvasListCollapsed ? '展开画布列表' : '收拢画布列表'}
            icon={canvasListCollapsed ? ChevronRightIcon : ChevronLeftIcon}
            aria-controls="canvas-list-body" aria-expanded={!canvasListCollapsed}
            onClick={() => setCanvasListCollapsed(!canvasListCollapsed)}/>
        </div>
      </nav>}
      {frontPage && <section className="layout-workspace">
        <FrontEditor key={frontPage.id} choosePdf={choosePdf} deviceSizes={project?.deviceSizes ?? {}}
          saveDeviceSize={(type: DeviceType, size: Partial<DeviceSize>) => setProject(previous => previous && {
            ...previous, deviceSizes: { ...previous.deviceSizes, [type]: { ...defaultDeviceSize, ...previous.deviceSizes?.[type], ...size } },
          })}
          gallery={project?.gallery ?? []} saveGalleryImage={saveGalleryImage} removeGalleryImage={removeGalleryImage} language={language} changeLanguage={changeLanguage}
          polygonBorderWidth={project?.polygonBorderWidth}
          rememberPolygonBorderWidth={polygonBorderWidth => setProject(previous => previous && { ...previous, polygonBorderWidth })}
          lastTextStyle={project?.lastTextStyle}
          rememberTextStyle={lastTextStyle => setProject(previous => previous && { ...previous, lastTextStyle })}
          lastMaterial={project?.lastMaterial}
          rememberMaterial={(lastMaterial: MaterialSelection) => setProject(previous => previous && { ...previous, lastMaterial })} busy={busy} openLexicon={() => setLexicon(true)}
          status={[status, saved].filter(Boolean).join(' · ')}
          rename={name => updateCanvas({ ...frontPage, name }, '重命名画布', 'canvas-name')}
          history={{ labels: canvasHistory?.steps.map(step => step.label) ?? ['打开画布'],
            cursor: canvasHistory?.cursor ?? 0, go: goToCanvasHistory }}
          endHistoryBatch={endCanvasHistoryBatch}
          terms={(project?.materials ?? []).map(term => ({ text: term.en, texts: termTexts(term), search: [...Object.values(termTexts(term)), term.aliases].join(' ') }))} canvas={frontPage} title={project?.name ?? ''}
          front={{ ...(project?.front ?? emptyFront), plan: layouts.find(item => item.legacy === 'plan')?.page ?? emptyPage }}
          update={(front, label, batch) => updateCanvas(frontPage, label, batch, front)}
          updatePage={(page, label, batch) => updateCanvas({ ...frontPage, page }, label, batch)}/>
      </section>}
      <div className={photo ? "annotation-workspace" : "annotation-workspace no-photo"} hidden={Boolean(frontPage)}>
      <section className="editor">
      <div className="toolbar"><div className="actions">
        <IconButton label="撤销" icon={CounterClockwiseClockIcon} disabled={!cursor} onClick={undo}/><IconButton label="重做" icon={ReloadIcon} disabled={cursor >= history.length - 1} onClick={redo}/>
        <IconButton label="材料词库" icon={ReaderIcon} disabled={busy} onClick={() => setLexicon(true)}/>
        <IconButton showLabel label="导入 PDF" icon={FileTextIcon} disabled={busy} onClick={choosePdf}/>
        <IconButton showLabel label="材料标注" icon={Pencil2Icon} aria-pressed={legacyMarkMode}
          onClick={() => { setLegacyMarkMode(!legacyMarkMode); setLocked(undefined); setPanning(false); setPicker(undefined) }}/>
        <IconButton label="平移" icon={HandIcon} aria-pressed={panning}
          onClick={() => { setPanning(!panning); setLegacyMarkMode(false); setLocked(undefined); setPicker(undefined) }}/>
      </div><div className="actions">
        <IconButton label="缩小" icon={ZoomOutIcon} onClick={() => setZoom(Math.max(.25, zoom / 1.25))}/>
        <span>{Math.round(zoom * 100)}%</span>
        <IconButton label="放大" icon={ZoomInIcon} onClick={() => setZoom(Math.min(8, zoom * 1.25))}/>
        <IconButton label="适应窗口" icon={EnterFullScreenIcon} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}/>
      </div></div>
      <div className={'canvas' + (panning ? ' panning' : '')} ref={canvas}>
        {!photo && <div className="canvas-empty">
          {projectsReady ? <IconButton showLabel className="primary" label="新建 PPT" icon={PlusIcon}
            onClick={openProjectManager}/> : <p>正在读取本地项目…</p>}
        </div>}
        {activePicture && <Stage width={size.width} height={size.height}>
          <Layer>
            <Group x={origin.x} y={origin.y} scaleX={scale} scaleY={scale} draggable={panning}
              onDragEnd={event => { if (event.target === event.currentTarget) setPan({ x: pan.x + event.target.x() - origin.x, y: pan.y + event.target.y() - origin.y }) }}>
              <Picture image={activePicture} onClick={event => {
                if (!legacyMarkMode || panning) return
                const tip = event.target.getRelativePointerPosition()
                if (!tip) return
                if (locked) add(tip, locked.text, locked.texts)
                else {
                  const reuse = project?.lastMaterial ?? marks.at(-1)
                  setSelected('')
                  setQuery(reuse?.texts?.[language] || reuse?.text || '')
                  setPicker({ tip, reuse })
                }
              }}/>
              {marks.map(rawMark => {
                const mark = localize(rawMark, language)
                const preview = drag?.id === mark.id ? { ...mark, ...drag } : mark
                const end = labelEdge(preview, font)
                const w = labelWidth(mark.text, font)
                return <Group key={mark.id} listening={!panning}>
                  <Arrow points={[preview.tip.x, preview.tip.y, end.x, end.y]} stroke="#cf292f" fill="#cf292f" strokeWidth={font * .09} pointerLength={font * .55} pointerWidth={font * .55} listening={false}/>
                  <Group x={mark.label.x} y={mark.label.y} draggable
                    dragBoundFunc={absolute => {
                      const point = clamp({ x: (absolute.x - origin.x) / scale, y: (absolute.y - origin.y) / scale }, w, font * 1.8)
                      return { x: origin.x + point.x * scale, y: origin.y + point.y * scale }
                    }}
                    onClick={() => setSelected(mark.id)}
                    onDragStart={() => { setSelected(mark.id); setPicker(undefined) }}
                    onDragMove={event => setDrag({ id: mark.id, label: event.target.position() })}
                    onDragEnd={event => { setDrag(undefined); update(mark.id, { label: event.target.position() }) }}>
                    <Rect width={w} height={font * 1.8} fill="white" stroke="#cf292f" strokeWidth={font * .09}/>
                    <Text width={w} height={font * 1.8} text={mark.text} fontFamily="Arial" fontSize={font} fill="#202124" align="center" verticalAlign="middle" wrap="none"/>
                  </Group>
                  {mark.id === selected && <Circle x={mark.tip.x} y={mark.tip.y} radius={Math.max(font * .3, 5 / scale)} fill="#fff" stroke="#cf292f" strokeWidth={font * .12} draggable
                    onDragMove={event => setDrag({ id: mark.id, tip: clamp(event.target.position()) })}
                    onDragEnd={event => {
                      setDrag(undefined)
                      const tip = clamp(event.target.position())
                      event.target.position(tip)
                      update(mark.id, { tip })
                    }}/>}
                </Group>
              })}
            </Group>
          </Layer>
        </Stage>}
        {picker && <form className="picker" style={{
          left: Math.max(8, Math.min(size.width - 294, origin.x + picker.tip.x * scale + 10)),
          top: Math.max(8, Math.min(size.height - 240, origin.y + picker.tip.y * scale + 10)),
        }} onSubmit={event => { event.preventDefault(); if (picker.reuse) choose(picker.reuse.text, picker.reuse.texts); else if (!picker.id && results[0]) choose(results[0].en, termTexts(results[0])); else choose(query) }}>
          <input autoFocus aria-label={picker.id ? '标签文字' : '搜索材料'} placeholder="中文、英文或别名" value={query} maxLength={100} onFocus={event => { if (picker.reuse) event.currentTarget.select() }}
            onChange={event => { setPicker({ ...picker, reuse: undefined }); setQuery(event.target.value) }}/>
          {!picker.id && <div className="results">{results.map(term => {
            const display = termTexts(term)[language] || term.en
            const alternate = display === term.en ? term.zh || term.zhHant : term.en
            return <Button key={term.en} type="button" onClick={() => choose(term.en, termTexts(term))}>
              {display}{alternate && alternate !== display && <small>{alternate}</small>}
            </Button>
          })}</div>}
          <div className="actions">
            <Button type="button" onClick={() => setPicker(undefined)}>取消</Button>
            {!picker.id && query.trim() && !results.some(item => item.en.toLowerCase() === query.trim().toLowerCase()) &&
              <Button type="button" onClick={() => { useTerm({ zh: '', en: query.trim(), aliases: '' }); choose(query) }}>存入词库</Button>}
            <Button type="button" disabled={!query.trim()} onClick={() => choose(query)}>{picker.id ? '保存文字' : '使用输入文字'}</Button>
          </div>
        </form>}
      </div>
      <footer><span>{locked ? '连续标注 · ' + lockedText + ' · Esc 退出' : panning ? '拖动画布平移' : legacyMarkMode ? '点击部件选材 · 拖动标签和箭头' : '选择「材料标注」后点击图片'}</span><span role="status" title={status}>{status || (activePicture ? width + ' × ' + height + ' px' : '')}</span><span className={saved.includes('失败') ? 'save-error' : ''}>{saved}</span></footer>
    </section>
    <aside><h2>标注 <Badge variant="secondary">{marks.length}</Badge></h2>
      {photo && <LabelLanguageSelect value={language} onChange={changeLanguage}/>}
      {marks.length === 0 && <p className="empty">选择「材料标注」后，点击效果图上的部件。</p>}
      {marks.map((mark, index) => <Button key={mark.id} className="entry" aria-pressed={selected === mark.id} onClick={() => {
        setSelected(mark.id)
        setPicker(undefined)
        setPan({ x: (width / 2 - mark.tip.x) * scale, y: (height / 2 - mark.tip.y) * scale })
      }}><span>{index + 1}</span>{localize(mark, language).text}</Button>)}
      {chosen && <div className="selection">
        <IconButton label="编辑文字" icon={Pencil2Icon} onClick={() => edit(chosen)}/>
        <Button aria-pressed={locked?.text === chosen.text} onClick={() => { setLocked(locked?.text === chosen.text ? undefined : chosen); setLegacyMarkMode(true); setPicker(undefined); setPanning(false) }}>连续标注</Button>
        <IconButton danger label="删除" icon={TrashIcon} onClick={remove}/>
      </div>}
    </aside></div></main>
    {pdfFile && <Modal title="导入 PDF" close={() => { if (!importingPdf) setPdfFile(undefined) }}>
      <Suspense fallback={<p role="status">正在加载 PDF 导入工具…</p>}>
        <PdfImport file={pdfFile} setImporting={setImportingPdf} onImport={items => {
          addCanvases(items)
          setPdfFile(undefined)
          setStatus('已导入 PDF 的 ' + items.length + ' 页')
        }}/>
      </Suspense>
    </Modal>}
    {projectManager && <Modal title="PPT 项目" side="right" close={() => { if (!busy) setProjectManager(false) }}>
      <div className="project-manager" ref={setManagerContent}>
        {projectToExport ? <form className="export-form" onSubmit={event => {
          event.preventDefault()
          if (!busy && exportName.trim()) void exportPpt(projectToExport, exportName)
        }}>
          <label>文件名<Input value={exportName} maxLength={120} autoFocus
            onFocus={event => event.currentTarget.select()} onChange={event => setExportName(event.target.value)}/></label>
          <div className="actions">
            <Button disabled={busy} onClick={() => setProjectToExport(undefined)}>返回项目列表</Button>
            <Button type="submit" className="primary" disabled={busy || !exportName.trim()}>确认导出</Button>
          </div>
        </form> : <>
          <form className="project-create" onSubmit={event => { event.preventDefault(); createProject() }}>
            <label>项目名称<Input value={projectName} placeholder="未命名项目" maxLength={100} autoFocus
              onChange={event => setProjectName(event.target.value)}/></label>
            <Button type="submit" className="primary" disabled={busy || !projectsReady}>新建 PPT</Button>
          </form>
          <div className="managed-project-scroll">
            <table className="managed-projects" aria-label="PPT 项目">
              <thead><tr>
                <th scope="col">项目名称</th><th scope="col">页数</th><th scope="col">操作</th>
              </tr></thead>
              <tbody>
                {projects.slice(firstProjectIndex, firstProjectIndex + projectsPerPage).map(item => <tr key={item.id}>
                  <th scope="row" className="managed-project-name">
                    <strong>{item.name}</strong>{project?.id === item.id && <Badge variant="secondary">当前项目</Badge>}
                  </th>
                  <td>{item.pages}</td>
                  <td><div className="actions">
                    <Button size="1" disabled={busy} onClick={() => openProject(item.id)}>使用</Button>
                    <Button size="1" disabled={busy || !item.pages} onClick={() => {
                      setProjectToExport(item.id)
                      setExportName(pptBaseName(item.name))
                    }}>导出 PPT</Button>
                    <Popover>
                      <PopoverTrigger asChild><IconButton size="1" danger label={'删除项目 ' + item.name} icon={TrashIcon} disabled={busy}/></PopoverTrigger>
                      <PopoverContent container={managerContent ?? undefined}
                        aria-label="确认删除项目" className="canvas-delete-confirmation" side="left">
                        <p className="canvas-delete-title">删除「{item.name}」？</p>
                        <p>该项目及其中的画布将被删除。</p>
                        <div className="actions">
                          <PopoverClose asChild><Button size="1">取消</Button></PopoverClose>
                          <PopoverClose asChild><Button size="1" danger variant="solid" onClick={() => removeProject(item.id)}>删除项目</Button></PopoverClose>
                        </div>
                      </PopoverContent>
                    </Popover>
                  </div></td>
                </tr>)}
                {!projects.length && <tr><td colSpan={3}>还没有项目。新建项目会打开一张空白画布。</td></tr>}
              </tbody>
            </table>
          </div>
          {projects.length > 0 && <nav className="project-pagination" aria-label="项目分页">
            <span aria-live="polite">共 {projects.length} 个项目 · 第 {currentProjectPage} / {projectPageCount} 页</span>
            <div className="actions">
              <Button size="1" disabled={busy || currentProjectPage === 1}
                onClick={() => setProjectPage(currentProjectPage - 1)}>上一页</Button>
              <Button size="1" disabled={busy || currentProjectPage === projectPageCount}
                onClick={() => setProjectPage(currentProjectPage + 1)}>下一页</Button>
            </div>
          </nav>}
        </>}
        {status && <p role="status" className={status.startsWith('操作失败') ? 'save-error' : undefined}>{status}</p>}
      </div>
    </Modal>}
    {lexicon && project && <Modal title="材料词库" close={() => setLexicon(false)}>
      <Lexicon entries={project.materials} save={useTerm} remove={index => setProject(previous => previous && {
        ...previous, materials: previous.materials.filter((_, at) => at !== index),
      })}/>
    </Modal>}
  </>
}

function Thumbnail({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url ? <img src={url} alt="" loading="lazy"/> : null
}

function Modal({ title, close, children, side }: { title: string; close: () => void; children: ReactNode; side?: 'right' }) {
  return <Dialog open onOpenChange={open => { if (!open) close() }}>
    <DialogContent className={side === 'right' ? 'app-dialog project-sheet' : 'app-dialog'} aria-describedby={undefined}
      showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
      <div className="modal-heading">
        <DialogTitle>{title}</DialogTitle>
        <IconButton label="关闭" icon={Cross2Icon} onClick={close}/>
      </div>
      {children}
    </DialogContent>
  </Dialog>
}

function Lexicon({ entries, save, remove }: { entries: Material[]; save: (term: Material, index?: number) => void; remove: (index: number) => void }) {
  const empty = { zh: '', zhHant: '', en: '', aliases: '' }
  const [editing, setEditing] = useState<number>()
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Material>(empty)
  return <>
    <form className="term-form" onSubmit={event => {
      event.preventDefault()
      const en = draft.en.trim()
      if (!en) return
      if (entries.some((item, index) => index !== editing && item.en.toLowerCase() === en.toLowerCase())) {
        setError('词库中已有同名英文标签')
        return
      }
      save({ zh: draft.zh.trim(), zhHant: draft.zhHant?.trim(), en, aliases: draft.aliases.trim() }, editing)
      setDraft(empty); setEditing(undefined); setError('')
    }}>
      {([['zh', '简体中文'], ['zhHant', '繁體中文'], ['en', '英文标签'], ['aliases', '搜索别名']] as const).map(([key, label]) =>
        <label key={key}>{label}<Input value={draft[key] ?? ''} required={key === 'en'} maxLength={100}
          onChange={event => { setDraft({ ...draft, [key]: event.target.value }); setError('') }}/></label>)}
      <Button type="submit" className="primary">{editing === undefined ? '添加词条' : '保存修改'}</Button>
      {editing !== undefined && <Button type="button" onClick={() => { setEditing(undefined); setDraft(empty); setError('') }}>取消编辑</Button>}
    </form>
    {error && <p role="alert" className="save-error">{error}</p>}
    <div className="term-list">{entries.map((item, index) => <div className="term-row" key={index}>
      <div><strong>{item.en}</strong><small>{[item.zh, item.zhHant, item.aliases].filter(Boolean).join(' · ')}</small></div>
      <IconButton label="编辑" icon={Pencil2Icon} onClick={() => { setEditing(index); setDraft(item); setError('') }}/>
      <IconButton danger label="删除" icon={TrashIcon} onClick={() => { remove(index); setEditing(undefined); setDraft(empty); setError('') }}/>
    </div>)}</div>
  </>
}

createRoot(document.getElementById('root')!).render(
  <div className="app-theme">
    <App/>
  </div>
)
