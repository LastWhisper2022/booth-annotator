/// <reference types="vite/client" />

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Stage, Layer, Image as Picture, Arrow, Rect, Text, Circle, Group } from 'react-konva'
import { appendSlides, photoFont, labelWidth, labelEdge, type LabelLanguage, type LabelTexts, type Mark, type Point } from './ppt'
import { decodePhoto, hasPreviousDraft, loadProject, saveProject, switchDraft, type Material, type MaterialSelection, type Photo, type Project } from './project'
import { emptyFront, emptyPage, type LayoutCanvas, type Front, type GalleryImage, type DeviceType, type DeviceSize } from './deck'
import { canvasOrder, layoutCanvases } from './canvases'
import { FrontEditor } from './front-editor'
import { Badge } from '@radix-ui/themes/components/badge'
import { Theme } from '@radix-ui/themes/components/theme'
import '@radix-ui/themes/styles.css'
import { Button, IconButton, LabelLanguageSelect } from './ui'
import { ArrowDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, CounterClockwiseClockIcon,
  Cross2Icon, DownloadIcon, FileTextIcon, EnterFullScreenIcon, HandIcon, Pencil2Icon, PlusIcon, ReaderIcon,
  ReloadIcon, TrashIcon, ZoomInIcon, ZoomOutIcon } from '@radix-ui/react-icons'
import './style.css'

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
const base = import.meta.env.BASE_URL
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
  const [saveResult, setSaveResult] = useState<{ snapshot: Project; message: string }>()
  const saved = !project ? '' : saveResult?.snapshot === project ? saveResult.message : '保存中…'
  const layouts = project ? layoutCanvases(project) : []
  const order = project ? canvasOrder(project) : []
  const currentCanvas = project?.canvas && order.includes(project.canvas) ? project.canvas :
    project?.active || order[0]
  const frontPage = layouts.find(item => item.id === currentCanvas)
  const canvasHistory = frontPage && canvasHistories.current.get(frontPage.id)
  const [pdfFile, setPdfFile] = useState<File>()
  const [importingPdf, setImportingPdf] = useState(false)
  const pdfInput = useRef<HTMLInputElement>(null)
  const [previousDraft, setPreviousDraft] = useState(false)
  const [exported, setExported] = useState<string>()
  const [exportName, setExportName] = useState<string>()
  const [lexicon, setLexicon] = useState(false)
  const [canvasListCollapsed, setCanvasListCollapsed] = useState(false)
  const [draggedPhoto, setDraggedPhoto] = useState('')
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
    async function initialize() {
      try {
        const current = await loadProject()
        if (current) { setProject(current); return }
      } catch { setStatus('无法读取本地草稿') }
      const hosted = import.meta.env.MODE === 'hosted'
      const initial = newProject(hosted ? '展位标注' : 'InnAIO 展位')
      if (!hosted) {
        try {
          const response = await fetch(base + 'innaio.jpeg')
          if (!response.ok) throw new Error('示例不可用')
          const id = crypto.randomUUID()
          initial.photos = [{ id, name: 'InnAIO 效果图.jpeg', blob: await response.blob(), marks: [] }]
          initial.active = id
        } catch { setStatus('示例图加载失败，可以导入自己的效果图') }
      }
      setProject(initial)
    }
    void initialize()
    void hasPreviousDraft().then(setPreviousDraft, () => {})
  }, [])
  useEffect(() => {
    if (!project) return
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
      if (target.closest?.('dialog')) return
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
  function removeCanvas() {
    if (!currentCanvas || !project || !window.confirm('移除此画布和其中的内容？')) return
    const index = order.indexOf(currentCanvas)
    const next = order.filter(id => id !== currentCanvas)
    const canvas = next[Math.min(index, next.length - 1)]
    const photos = project.photos.filter(item => item.id !== currentCanvas)
    canvasHistories.current.delete(currentCanvas)
    setProject({ ...project, layouts: layouts.filter(item => item.id !== currentCanvas),
      photos, order: next, canvas, active: photos.find(item => item.id === canvas)?.id ?? photos[0]?.id ?? '' })
  }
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
  function requestExport() {
    if (project && order.length && !busy) setExportName(pptBaseName(project.name))
  }
  async function exportPpt(name: string) {
    if (!project || !order.length) return
    await run('正在生成可编辑 PPT…', async () => {
      const placeholder: LayoutCanvas = { id: '', name: '', page: emptyPage }
      const basePages = layouts.length ? layouts : [placeholder]
      const front = { ...(project.front ?? emptyFront), plan: layouts.find(item => item.legacy === 'plan')?.page ?? emptyPage }
      const template = await (await import('./new-ppt')).createFront(project.name, front, basePages, language)
      const pages = []
      for (const item of project.photos) {
        const photo = await decodePhoto(item.blob)
        pages.push({ image: item.blob, width: photo.naturalWidth, height: photo.naturalHeight,
          marks: item.marks.map(mark => localize(mark, language)), font: photoFont(photo.naturalWidth) })
      }
      const pageIds = [...basePages.map(item => item.id), ...project.photos.map(item => item.id)]
      const content = await appendSlides(template, pages, order.map(id => pageIds.indexOf(id)))
      const filename = pptBaseName(name) + '.pptx'
      download(content, filename)
      setExported(filename)
      return '已导出 ' + order.length + ' 页 PPT'
    })
  }
  function changeDraft(create: boolean) {
    if (!project || busy) return
    void run(create ? '正在新建空白 PPT…' : '正在恢复上一份…', async () => {
      let next: Project | undefined
      if (create) {
        const canvas: LayoutCanvas = { id: crypto.randomUUID(), name: '画布 1', page: emptyPage }
        next = { ...newProject('展位标注'), language: project.language, layouts: [canvas], order: [canvas.id], canvas: canvas.id }
      }
      const active = await switchDraft(project, next)
      setPreviousDraft(Boolean(active))
      if (!active) return '没有可恢复的上一份草稿'
      canvasHistories.current.clear()
      setHistories({})
      setLocked(undefined)
      setPicker(undefined)
      setSelected('')
      setProject(active)
      setExported(undefined)
      return create ? '已新建空白 PPT' : '已恢复上一份草稿'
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
    <main className={canvasListCollapsed ? 'canvas-list-collapsed' : undefined}>
      <nav className="photos" aria-label="画布列表">
        <div className="sidebar-heading">
          {!canvasListCollapsed && <h2>画布 <Badge color="gray" variant="soft">{order.length}</Badge></h2>}
          <div className="sidebar-actions">
            {!canvasListCollapsed && <IconButton className="primary add-canvas-button" size="1"
              label="新增画布" icon={PlusIcon} disabled={!project || busy} onClick={addCanvas}/>}
          </div>
        </div>
        <Button className="sidebar-toggle" size="1"
          aria-label={canvasListCollapsed ? '展开画布列表' : '收拢画布列表'}
          title={canvasListCollapsed ? '展开画布列表' : '收拢画布列表'}
          aria-controls="canvas-list-body" aria-expanded={!canvasListCollapsed}
          onClick={() => setCanvasListCollapsed(!canvasListCollapsed)}>
          {canvasListCollapsed ? <ChevronRightIcon aria-hidden="true"/> : <ChevronLeftIcon aria-hidden="true"/>}
        </Button>
        <div id="canvas-list-body" className="canvas-list-body" hidden={canvasListCollapsed}>
        <div className="photo-list">{order.map((id, index) => {
          const item = project?.photos.find(photo => photo.id === id)
          const layout = layouts.find(canvas => canvas.id === id)
          return <div key={id} className="photo-row" draggable={!busy}
            onDragStart={event => { event.dataTransfer.setData('text/plain', id); setDraggedPhoto(id) }}
            onDragEnd={() => setDraggedPhoto('')}
            onDragOver={event => { if (draggedPhoto) event.preventDefault() }}
            onDrop={event => { if (draggedPhoto) { event.preventDefault(); moveCanvas(draggedPhoto, index); setDraggedPhoto('') } }}>
            <Button className="photo-button" disabled={busy} aria-pressed={id === currentCanvas} onClick={() => selectCanvas(id)}>
              <span className="canvas-thumbnail" aria-hidden="true"
                style={{ backgroundColor: layout?.page.background }}>
                {item ? <Thumbnail blob={item.blob}/> : layout?.page.images[0] ?
                  <img src={layout.page.images[0].data} alt="" loading="lazy"/> : <span className="blank-thumbnail"/>}
              </span>
              <span className="canvas-list-label"><strong>{index + 1}. {item?.name ?? layout?.name}</strong>
                {item && <small>{item.marks.length} 条标注</small>}</span>
            </Button>
          </div>
        })}</div>
        {currentCanvas && <div className="photo-tools">
          <IconButton label="上移" icon={ArrowUpIcon} disabled={busy || order[0] === currentCanvas} onClick={() => moveCanvas(currentCanvas, order.indexOf(currentCanvas) - 1)}/>
          <IconButton label="下移" icon={ArrowDownIcon} disabled={busy || order.at(-1) === currentCanvas} onClick={() => moveCanvas(currentCanvas, order.indexOf(currentCanvas) + 1)}/>
          <IconButton label="移除" title="移除画布" icon={TrashIcon} disabled={busy} onClick={removeCanvas}/>
        </div>}
        {previousDraft && <Button className="restore-draft" disabled={busy} onClick={() => changeDraft(false)}>恢复上一份</Button>}
        </div>
      </nav>
      {frontPage && <section className="layout-workspace">
        <FrontEditor key={frontPage.id} choosePdf={choosePdf} deviceSizes={project?.deviceSizes ?? {}}
          saveDeviceSize={(type: DeviceType, size: DeviceSize) => setProject(previous => previous && {
            ...previous, deviceSizes: { ...previous.deviceSizes, [type]: size },
          })}
          gallery={project?.gallery ?? []} saveGalleryImage={saveGalleryImage} removeGalleryImage={removeGalleryImage} language={language} changeLanguage={changeLanguage}
          lastMaterial={project?.lastMaterial}
          rememberMaterial={(lastMaterial: MaterialSelection) => setProject(previous => previous && { ...previous, lastMaterial })} busy={busy} openLexicon={() => setLexicon(true)} exportPpt={requestExport}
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
        <IconButton showLabel className="primary" label="导出 PPT" icon={DownloadIcon} disabled={busy || !order.length} onClick={requestExport}/>
      </div></div>
      <div className={'canvas' + (panning ? ' panning' : '')} ref={canvas}>
        {!photo && <div className="canvas-empty">
          <p>{project ? (canvasListCollapsed ? '展开左侧列表后新建画布' : '点击左侧的 ＋ 新建画布') : '正在打开画布…'}</p>
          {project && <IconButton showLabel label="导入 PDF" icon={FileTextIcon} onClick={choosePdf}/>}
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
    <aside><h2>标注 <Badge color="gray" variant="soft">{marks.length}</Badge></h2>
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
        <IconButton label="删除" icon={TrashIcon} onClick={remove}/>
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
    {exportName !== undefined && <Modal title="导出 PPT" close={() => setExportName(undefined)}>
      <form className="export-form" onSubmit={event => {
        event.preventDefault()
        if (!exportName.trim()) return
        setExportName(undefined)
        void exportPpt(exportName)
      }}>
        <label>文件名<input value={exportName} maxLength={120} autoFocus
          onFocus={event => event.currentTarget.select()} onChange={event => setExportName(event.target.value)}/></label>
        <div className="actions">
          <Button onClick={() => setExportName(undefined)}>取消</Button>
          <Button type="submit" className="primary" disabled={!exportName.trim()}>确认导出</Button>
        </div>
      </form>
    </Modal>}
    {exported && <Modal title="PPT 已生成" close={() => { if (!busy) setExported(undefined) }}>
      <div className="export-result">
        <p className="exported-filename">{exported}</p>
        <p>新建时会把当前画布存为上一份草稿，并保留词库和图库。</p>
        {status.startsWith('操作失败') && <p role="alert" className="save-error">{status}</p>}
        <div className="actions">
          <Button disabled={busy} onClick={() => setExported(undefined)}>继续编辑</Button>
          <Button className="primary" disabled={busy} onClick={() => changeDraft(true)}>新建空白 PPT</Button>
        </div>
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

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); close() }}>
    <div className="modal-heading"><h2>{title}</h2><IconButton label="关闭" icon={Cross2Icon} onClick={close}/></div>{children}
  </dialog>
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
        <label key={key}>{label}<input value={draft[key] ?? ''} required={key === 'en'} maxLength={100}
          onChange={event => { setDraft({ ...draft, [key]: event.target.value }); setError('') }}/></label>)}
      <Button type="submit" className="primary">{editing === undefined ? '添加词条' : '保存修改'}</Button>
      {editing !== undefined && <Button type="button" onClick={() => { setEditing(undefined); setDraft(empty); setError('') }}>取消编辑</Button>}
    </form>
    {error && <p role="alert" className="save-error">{error}</p>}
    <div className="term-list">{entries.map((item, index) => <div className="term-row" key={index}>
      <div><strong>{item.en}</strong><small>{[item.zh, item.zhHant, item.aliases].filter(Boolean).join(' · ')}</small></div>
      <IconButton label="编辑" icon={Pencil2Icon} onClick={() => { setEditing(index); setDraft(item); setError('') }}/>
      <IconButton label="删除" icon={TrashIcon} onClick={() => { remove(index); setEditing(undefined); setDraft(empty); setError('') }}/>
    </div>)}</div>
  </>
}

createRoot(document.getElementById('root')!).render(
  <Theme className="app-theme" appearance="light" accentColor="red" grayColor="slate" radius="medium" scaling="100%">
    <App/>
  </Theme>
)
