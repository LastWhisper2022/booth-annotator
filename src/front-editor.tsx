import { HistoryControls, type HistoryState } from './history-controls'
import { Button, IconButton, LabelLanguageSelect } from './ui'
import { Component1Icon, Cross2Icon, EnterFullScreenIcon, FileTextIcon, GridIcon,
  ImageIcon, LockClosedIcon, LockOpen1Icon, Pencil2Icon, ReaderIcon, TextIcon, TrashIcon } from '@radix-ui/react-icons'
import { Textarea } from './components/ui/textarea'
import { Input } from './components/ui/input'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { canvasFonts, canvasLabelBox, canvasText, configuration, defaultDeviceSize, deviceTypes, gridLines, resolveAnchor, slideHeight, slideWidth, type CanvasAnchor, type CanvasItem, type Device, type DeviceSize, type DeviceType, type Front, type FrontPage, type GalleryImage, type LayoutCanvas, type SlideImage } from './deck'
import type { LabelLanguage, LabelTexts } from './ppt'
import { DimensionField } from './dimension-field'
import { DeviceSymbol } from './device-symbols'
import { loadImage, type MaterialSelection } from './project'

type Term = { text: string; texts: LabelTexts; search: string }
type Props = { choosePdf: () => void; deviceSizes: Partial<Record<DeviceType, DeviceSize>>; saveDeviceSize: (type: DeviceType, size: DeviceSize) => void; gallery: GalleryImage[]; removeGalleryImage: (id: string) => void; saveGalleryImage: (image: GalleryImage) => void; lastMaterial?: MaterialSelection; rememberMaterial: (material: MaterialSelection) => void; history: HistoryState; endHistoryBatch: () => void; openLexicon: () => void; busy: boolean; status: string; rename: (name: string) => void; language: LabelLanguage; changeLanguage: (language: LabelLanguage) => void; terms: Term[]; canvas: LayoutCanvas; front: Front; update: (next: Front, label: string, batch?: string) => void; updatePage: (next: FrontPage, label: string, batch?: string) => void; title: string }
function SymbolDimensions({ label, point, update }: {
  label: string; point: { w?: number; h?: number }; update: (size: DeviceSize) => void
}) {
  const w = point.w ?? defaultDeviceSize.w
  const h = point.h ?? defaultDeviceSize.h
  return <div className="front-fields material-dimensions" role="group" aria-label={label}>
    <DimensionField label="点位宽" value={w} min={.01} max={slideWidth} onCommit={w => update({ w, h })}/>
    <DimensionField label="点位高" value={h} min={.01} max={slideHeight} onCommit={h => update({ w, h })}/>
  </div>
}

function labelPosition(point: { x: number; y: number }, name: string) {
  const box = canvasLabelBox(name, 16)
  const preferredX = point.x + box.w + .4 > slideWidth ? point.x - box.w - .4 : point.x + .4
  return { ...box, x: Math.max(0, Math.min(slideWidth - box.w, preferredX)), y: Math.max(0, point.y - .5) }
}

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export function FrontEditor({ canvas, front, update, updatePage, title, terms, language, changeLanguage, busy, status, rename, openLexicon, history, endHistoryBatch, lastMaterial, rememberMaterial, gallery, saveGalleryImage, removeGalleryImage, deviceSizes, saveDeviceSize, choosePdf }: Props) {
  const { page, legacy: kind } = canvas
  const [creationMode, setCreationMode] = useState<'text' | 'annotation'>()
  const markMode = creationMode === 'annotation'
  const textMode = creationMode === 'text'
  const [inspector, setInspector] = useState<'image' | 'text' | 'annotation' | 'gallery' | 'project'>()
  const galleryOpen = inspector === 'gallery'
  const [anchor, setAnchor] = useState<CanvasAnchor>()
  const materialInput = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (!anchor) return
    materialInput.current?.focus()
    materialInput.current?.select()
  }, [anchor])
  const [input, setInput] = useState('')
  const [reuse, setReuse] = useState<MaterialSelection>()
  const [selected, setSelected] = useState('')
  const [boundSelection, setBoundSelection] = useState<{ imageId: string; index: number }>()
  function select(id: string) { setSelected(id); setBoundSelection(undefined) }
  const boundImage = boundSelection && page.images.find(item => item.id === boundSelection.imageId)
  const boundPoint = boundSelection && boundImage?.devices[boundSelection.index]
  const boundDrag = useRef<{ image: SlideImage; index: number; x: number; y: number }>(null)
  const selectedItem = page.items?.find(item => item.id === selected)
  const selectedGraphic = selectedItem && ('type' in selectedItem || 'material' in selectedItem) ? selectedItem : undefined
  const annotations = (page.items ?? []).filter((item): item is Extract<CanvasItem, { text: string }> => 'text' in item && Boolean(item.anchor))
  const query = reuse ? reuse.texts?.[language] || reuse.text : input
  const matching = terms.filter(term => term.search.toLowerCase().includes(query.trim().toLowerCase()))
  const draftPoint = anchor && resolveAnchor(anchor, page.images)
  const draftName = reuse ? query : query.trim() ? matching[0]?.texts[language] || matching[0]?.text || query.trim() : '选择或输入材料'
  const draftBox = draftPoint && labelPosition(draftPoint, draftName)
  const [objectPreview, setObjectPreview] = useState<CanvasItem>()
  const objectDrag = useRef<{ item: CanvasItem; x: number; y: number; moveAnchor?: boolean; fontHandle?: { w: number; h: number } }>(null)
  const addObject = (x: number, y: number, content: Omit<Extract<CanvasItem, { text: string }>, 'id' | 'x' | 'y'> | Omit<Device, 'x' | 'y'> | { material: GalleryImage }) => {
    const item = { id: crypto.randomUUID(), x, y, ...content }
    updatePage({ ...page, items: [...(page.items ?? []), item] }, 'type' in item ? '放置' + item.type : 'material' in item ? '放置材料图' : item.anchor ? '添加材料标注' : '插入文字')
    select(item.id)
  }
  function insertTextAt(point: { x: number; y: number }) {
    setInspector('text')
    addObject(Math.min(slideWidth - .15, point.x), Math.min(slideHeight - .15, point.y),
      { text: '新文字', font: 24, color: '#202731' })
  }
  function toggleCreation(mode: 'text' | 'annotation') {
    const next = creationMode === mode ? undefined : mode
    setCreationMode(next)
    setInspector(next)
    setTool(undefined); setMaterialId(''); setAnchor(undefined); select('')
  }
  function startLabel(point: CanvasAnchor) {
    setInspector('annotation')
    setAnchor(point)
    setInput('')
    setReuse(lastMaterial ?? annotations.at(-1))
  }
  function placeLabel(term?: MaterialSelection) {
    const text = term?.text ?? query.trim()
    if (!anchor || !text) return
    const { x, y } = labelPosition(resolveAnchor(anchor, page.images), term?.texts?.[language] || text)
    rememberMaterial({ text, texts: term?.texts })
    addObject(x, y, { text, font: 16, color: '#202731', anchor, texts: term?.texts })
    setAnchor(undefined)
  }
  const putObject = (next: CanvasItem, label: string, batch?: string) =>
    updatePage({ ...page, items: page.items?.map(item => item.id === next.id ? next : item) }, label, batch && next.id + '-' + batch)
  const image = page.images.find(image => image.id === selected)
  const [tool, setTool] = useState<DeviceType>()
  const toolSize = tool ? deviceSizes[tool] ?? defaultDeviceSize : undefined
  const [materialId, setMaterialId] = useState('')
  const activeMaterial = gallery.find(item => item.id === materialId)
  const galleryInput = useRef<HTMLInputElement>(null)
  const [uploadingMaterial, setUploadingMaterial] = useState(false)
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const [fileOverCanvas, setFileOverCanvas] = useState(false)
  const [lockFeedback, setLockFeedback] = useState(0)
  useEffect(() => {
    if (!lockFeedback) return
    const timeout = window.setTimeout(() => setLockFeedback(0), 1900)
    return () => window.clearTimeout(timeout)
  }, [lockFeedback])
  const [preview, setPreview] = useState<SlideImage>()
  const drag = useRef<{ image: SlideImage; x: number; y: number; resize?: boolean; click?: { x: number; y: number } }>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!creationMode) return
    function cancelCreationOutside(event: globalThis.PointerEvent) {
      const target = event.target
      if (event.button !== 0 || !(target instanceof Element) || svg.current?.contains(target)) return
      if (target.closest('button, input, textarea, select, label, a[href], [contenteditable], [role="dialog"], [role="menu"]')) return
      setCreationMode(undefined)
      setInspector(undefined)
      setAnchor(undefined)
      setSelected('')
    }
    document.addEventListener('pointerdown', cancelCreationOutside, true)
    return () => document.removeEventListener('pointerdown', cancelCreationOutside, true)
  }, [creationMode])
  const latest = useRef(page)
  latest.current = page
  const put = (next: SlideImage, label: string, batch?: string) =>
    updatePage({ ...page, images: page.images.map(item => item.id === next.id ? next : item) }, label, batch && next.id + '-' + batch)
  function fitImageToCanvas(image: SlideImage) {
    const ratio = image.w / image.h
    const w = Math.min(slideWidth, slideHeight * ratio)
    const h = Math.min(slideHeight, slideWidth / ratio)
    const x = (slideWidth - w) / 2
    const y = (slideHeight - h) / 2
    if ([x - image.x, y - image.y, w - image.w, h - image.h].every(delta => Math.abs(delta) < 1e-8)) return
    put({ ...image, x, y, w, h }, '铺满画布')
  }
  const coordinate = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  function dragEndpoint(event: PointerEvent<SVGCircleElement>, item: CanvasItem, moveAnchor: boolean) {
    if (event.button !== 0) return
    event.stopPropagation()
    setAnchor(undefined)
    svg.current?.focus()
    const point = coordinate(event.clientX, event.clientY)
    svg.current!.setPointerCapture(event.pointerId)
    objectDrag.current = { item, x: point.x, y: point.y, moveAnchor }
  }
  async function addImages(files: File[]) {
    setImporting(true)
    setError('')
    const loaded: SlideImage[] = []
    const failed: string[] = []
    for (const file of files) {
      try {
        if (!['image/jpeg', 'image/png'].includes(file.type)) throw new Error('格式不支持')
        const data = await readImage(file)
        const bitmap = await loadImage(data)
        const width = Math.min(5.5, bitmap.naturalWidth / bitmap.naturalHeight * 4.15)
        const index = latest.current.images.length + loaded.length
        loaded.push({ id: crypto.randomUUID(), name: file.name, data, x: kind === 'overview' ? 6.65 : .65 + index % 2 * 6.15,
          y: 1.65 + index % 3 * .15, w: width, h: width * bitmap.naturalHeight / bitmap.naturalWidth, counted: index === 0, devices: [] })
      } catch { failed.push(file.name) }
    }
    const current = latest.current
    if (loaded.length) updatePage({ ...current, images: [...current.images, ...loaded] }, '插入图片（' + loaded.length + ' 张）')
    if (loaded.length) {
      select(loaded.at(-1)!.id)
      setTool(undefined); setMaterialId(''); setCreationMode(undefined); setAnchor(undefined)
      setInspector('image')
    }
    if (failed.length) setError('图片导入失败：' + failed.join('、'))
    setImporting(false)
  }

  async function uploadMaterial(file: File) {
    setUploadingMaterial(true)
    setError('')
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('格式不支持')
      let data = await readImage(file)
      const bitmap = await loadImage(data)
      if (file.type === 'image/webp') {
        const output = document.createElement('canvas')
        output.width = bitmap.naturalWidth
        output.height = bitmap.naturalHeight
        const context = output.getContext('2d')
        if (!context) throw new Error('无法转换图片')
        context.drawImage(bitmap, 0, 0)
        data = output.toDataURL('image/png')
      }
      const scale = .9 / Math.max(bitmap.naturalWidth, bitmap.naturalHeight)
      const material = {
        id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ''), data,
        w: Math.max(.001, Math.round(bitmap.naturalWidth * scale * 1000) / 1000),
        h: Math.max(.001, Math.round(bitmap.naturalHeight * scale * 1000) / 1000),
      }
      saveGalleryImage(material)
      setTool(undefined)
      setMaterialId(material.id)
    } catch {
      setError('材料图导入失败，请选择 PNG、JPG 或 WebP 图片。')
    } finally {
      setUploadingMaterial(false)
    }
  }
  function placeMaterial(point: { x: number; y: number }, material: GalleryImage) {
    const x = Math.max(0, Math.min(slideWidth - material.w, point.x - material.w / 2))
    const y = Math.max(0, Math.min(slideHeight - material.h, point.y - material.h / 2))
    addObject(x, y, { material })
  }

  function updateBoundPoint(point: Device | undefined, label: string) {
    if (!boundSelection || !boundPoint || !boundImage) return
    const index = boundSelection.index
    const devices = point ? boundImage.devices.map((item, position) => position === index ? point : item) :
      boundImage.devices.filter((_, position) => position !== index)
    put({ ...boundImage, devices }, label)
    if (!point) setBoundSelection(undefined)
  }

  function removeSelectedGraphic() {
    if (boundPoint) {
      updateBoundPoint(undefined, '删除图形')
    } else if (selectedGraphic) {
      updatePage({ ...page, items: page.items?.filter(item => item.id !== selectedGraphic.id) }, '删除图形')
      select('')
    }
  }

  function removeText(id: string) {
    updatePage({ ...page, items: page.items?.filter(item => item.id !== id) }, '删除文字')
    select('')
    svg.current?.focus()
  }
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { setTool(undefined); setMaterialId(''); setCreationMode(undefined); setInspector(undefined); setAnchor(undefined); select('') }
    if (event.key !== 'Delete' || (event.target as HTMLElement).closest('input,textarea')) return
    if (boundPoint || selectedGraphic) removeSelectedGraphic()
    else if (selectedItem) updatePage({ ...page, items: page.items?.filter(item => item.id !== selectedItem.id) }, '删除对象')
  }
  const textProperties = selectedItem && 'text' in selectedItem && <>
    <Textarea aria-label="编辑画布文字" value={canvasText(selectedItem, language)}
      onChange={event => putObject({ ...selectedItem, text: event.target.value, texts: undefined }, '编辑文字', 'text')}/>
    <label>字号 <input aria-label="字号" type="number" min="8" max="96" value={objectPreview?.id === selectedItem.id && 'text' in objectPreview ? objectPreview.font : selectedItem.font}
      onChange={event => { const font = event.target.valueAsNumber; if (font >= 8 && font <= 96) putObject({ ...selectedItem, font }, '调整字号', 'font') }}/></label>
    <input aria-label="文字颜色" type="color" value={selectedItem.color}
      onChange={event => putObject({ ...selectedItem, color: event.target.value }, '调整文字颜色', 'color')}/>
    {selectedItem.anchor ? <IconButton danger label="删除选中对象" icon={TrashIcon}
      onClick={() => removeText(selectedItem.id)}/> : <>
      <label>字体类型
        <select value={selectedItem.fontFamily ?? ''} onChange={event => {
          const fontFamily = canvasFonts.find(font => font.name === event.currentTarget.value)?.name
          putObject({ ...selectedItem, fontFamily }, '调整字体类型')
        }}>
          <option value="">默认字体</option>
          {canvasFonts.map(font => <option key={font.name} value={font.name}>{font.label}</option>)}
        </select>
      </label>
      <label>字体粗细
        <select value={selectedItem.bold ? 'bold' : 'normal'}
          onChange={event => putObject({ ...selectedItem, bold: event.currentTarget.value === 'bold' }, '调整字体粗细')}>
          <option value="normal">常规</option><option value="bold">粗体</option>
        </select>
      </label>
    </>}
  </>
  return <div className="front-editor" onBlurCapture={endHistoryBatch} onKeyDown={keyboard} onDragOver={event => {
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault(); event.stopPropagation()
      event.dataTransfer.dropEffect = 'copy'
      setFileOverCanvas(true)
    }
  }} onDragLeave={event => {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFileOverCanvas(false)
  }} onDrop={event => {
    if (!event.dataTransfer.files.length) return
    event.preventDefault(); event.stopPropagation()
    setFileOverCanvas(false)
    if (!importing) void addImages(Array.from(event.dataTransfer.files))
  }}>
    <div className="toolbar canvas-toolbar">
      <Input aria-label="画布名称" disabled={busy} value={canvas.name}
        onChange={event => rename(event.target.value)}/>
      <div className="front-tools">
        <IconButton showLabel label="插入图片" icon={ImageIcon} disabled={importing} onClick={() => fileInput.current?.click()}/>
        <IconButton showLabel label="导入 PDF" icon={FileTextIcon} disabled={busy || importing} onClick={choosePdf}/>
        <IconButton showLabel label="插入文字" icon={TextIcon} aria-pressed={textMode}
          onClick={() => toggleCreation('text')}/>
        <span className="tool-divider" aria-hidden="true"/>
        <IconButton showLabel label="材料标注" icon={Pencil2Icon} aria-pressed={markMode}
          onClick={() => toggleCreation('annotation')}/>
        <input ref={fileInput} hidden multiple type="file" accept="image/png,image/jpeg" onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          void addImages(files)
        }}/>
        <IconButton showLabel label="材料图库" icon={Component1Icon} aria-pressed={galleryOpen} onClick={() => {
          setInspector(galleryOpen ? undefined : 'gallery'); setTool(undefined); setMaterialId(''); setCreationMode(undefined); setAnchor(undefined); select('')
        }}/>
        <IconButton showLabel label="材料词库" icon={ReaderIcon} disabled={busy} onClick={openLexicon}/>
        <span className="tool-divider" aria-hidden="true"/>
        <label className="toolbar-setting color-control" title="背景色"><span>背景色</span><input aria-label="背景色" type="color" value={page.background ?? '#ffffff'}
          onChange={event => updatePage({ ...page, background: event.target.value }, '调整背景色', 'background')}/></label>
        {image && <Button aria-pressed={inspector === 'image'} onClick={() => {
          setInspector('image'); setCreationMode(undefined); setAnchor(undefined); setTool(undefined); setMaterialId('')
        }}>图片属性</Button>}
        {kind === 'overview' && <Button aria-pressed={inspector === 'project'} onClick={() => {
          setInspector('project'); setCreationMode(undefined); setAnchor(undefined); setTool(undefined); setMaterialId('')
        }}>项目配置</Button>}
        <HistoryControls {...history} disabled={busy || importing}/>
      </div>
    </div>
    {error && <span className="editor-error" role="alert">{error}</span>}
    <aside className="canvas-inspector" aria-label="画布属性面板">
      <div className="inspector-heading"><span>属性与工具</span>
        {inspector === 'image' && image && <IconButton size="1" danger label="移除选中图片" icon={TrashIcon} onClick={() => {
            if (anchor?.imageId === image.id) setAnchor(undefined)
            updatePage({ ...page, images: page.images.filter(item => item.id !== image.id),
              items: page.items?.map(item => 'text' in item && item.anchor?.imageId === image.id ?
                { ...item, anchor: resolveAnchor(item.anchor, page.images) } : item) }, '移除图片')
          }}/>}
      </div>
      {galleryOpen && <section className="panel-section">
        <div className="gallery-heading">
          <h2>材料图库</h2>
          <IconButton danger showLabel label="删除图形" icon={TrashIcon} disabled={!selectedGraphic && !boundPoint}
            onClick={removeSelectedGraphic}/>
        </div>
        <Button disabled={uploadingMaterial} onClick={() => galleryInput.current?.click()}>上传材料图</Button>
        <input ref={galleryInput} hidden type="file" aria-label="选择材料图" accept="image/png,image/jpeg,image/webp"
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void uploadMaterial(file)
          }}/>
        <div className="gallery-options">
          {deviceTypes.map(type => <Button key={type} aria-pressed={tool === type}
            onClick={() => { select(''); setMaterialId(''); setTool(tool === type ? undefined : type) }}>
            <svg aria-hidden="true" className="gallery-symbol" viewBox="-.15 -.15 .3 .3"><DeviceSymbol type={type}/></svg>{type}
          </Button>)}
          {gallery.map(material => <div className="gallery-tile" key={material.id}>
            <Button aria-pressed={material.id === materialId}
              onClick={() => { select(''); setTool(undefined); setMaterialId(material.id === materialId ? '' : material.id) }}>
              <img className="gallery-image" src={material.data} alt=""/><span>{material.name}</span>
            </Button>
            <IconButton danger className="remove-gallery-image" size="1" icon={Cross2Icon}
              label={'从图库删除 ' + material.name} onClick={() => {
                if (materialId === material.id) setMaterialId('')
                removeGalleryImage(material.id)
              }}/>
          </div>)}
        </div>
        {!selectedGraphic && !boundPoint && tool && toolSize && <SymbolDimensions key={tool} label="图库点位尺寸" point={toolSize}
          update={size => saveDeviceSize(tool, size)}/>}
        {!selectedGraphic && !boundPoint && activeMaterial && <div className="front-fields material-dimensions" role="group" aria-label="图库材料尺寸" key={activeMaterial.id}>
          <DimensionField label="材料图宽" value={activeMaterial.w} min={.001} max={slideWidth}
            onCommit={w => saveGalleryImage({ ...activeMaterial, w })}/>
          <DimensionField label="材料图高" value={activeMaterial.h} min={.001} max={slideHeight}
            onCommit={h => saveGalleryImage({ ...activeMaterial, h })}/>
        </div>}
        {boundPoint && (
        <SymbolDimensions label="选中点位尺寸" key={boundSelection?.imageId + ':' + boundSelection?.index} point={boundPoint}
          update={size => updateBoundPoint({ ...boundPoint, ...size }, '调整点位尺寸')}/>
        )}
        {selectedGraphic && <>
        {'material' in selectedGraphic && <div className="front-fields material-dimensions" role="group" aria-label="选中材料尺寸" key={selectedGraphic.id}>
          <DimensionField label="材料图宽" value={selectedGraphic.material.w} min={.001} max={slideWidth}
            onCommit={w => putObject({ ...selectedGraphic, x: Math.min(selectedGraphic.x, slideWidth - w),
              material: { ...selectedGraphic.material, w } }, '调整材料图宽', 'material-width')}/>
          <DimensionField label="材料图高" value={selectedGraphic.material.h} min={.001} max={slideHeight}
            onCommit={h => putObject({ ...selectedGraphic, y: Math.min(selectedGraphic.y, slideHeight - h),
              material: { ...selectedGraphic.material, h } }, '调整材料图高', 'material-height')}/>
        </div>}
        {'type' in selectedGraphic && <SymbolDimensions label="选中点位尺寸" key={selectedGraphic.id} point={selectedGraphic}
          update={size => putObject({ ...selectedGraphic, ...size }, '调整点位尺寸')}/>}
        </>}
        <p>{tool || activeMaterial ? '点击画布放置，按 Esc 结束。' : '选择图形或材料图，再点击画布放置。'}</p>
      </section>}
      {inspector === 'annotation' && <section className="panel-section annotation-panel">
        <h2>材料标注 <span className="annotation-count">{annotations.length}</span></h2>
        <LabelLanguageSelect value={language} onChange={changeLanguage}/>
        {anchor ? <form className="material-picker" onSubmit={event => { event.preventDefault(); placeLabel(reuse ?? matching[0]) }}>
          <Input ref={materialInput} aria-label="搜索画布材料" value={query} placeholder="搜索或输入材料名称"
            onChange={event => { setReuse(undefined); setInput(event.target.value) }}/>
          {matching.slice(0, 4).map(term => <Button type="button" key={term.text}
            onClick={() => placeLabel(term)}>{term.texts[language] || term.text}</Button>)}
          <div className="front-tools">
            {!reuse && query.trim() && <Button type="button" onClick={() => placeLabel()}>使用输入文字</Button>}
            <IconButton label="取消" icon={Cross2Icon} onClick={() => setAnchor(undefined)}/>
          </div>
        </form> : !annotations.length && <p>单击图片上的部件，选择或输入材料。</p>}
        {annotations.length > 0 && <ul className="annotation-list" aria-label="当前画布标注">
          {annotations.map((item, index) => <li key={item.id}><Button variant="ghost" aria-pressed={item.id === selected}
            onClick={() => { select(item.id); setAnchor(undefined) }}>
            <span className="annotation-index" aria-hidden="true">{index + 1}</span>{canvasText(item, language)}
          </Button></li>)}
        </ul>}
        {selectedItem && 'text' in selectedItem && selectedItem.anchor && !anchor && textProperties}
      </section>}
      {inspector === 'image' && image && <div className="image-properties panel-section" role="group" aria-label="选中图片属性">
        <h2>图片属性</h2>
        <div className="front-fields">
          {([['x', '横坐标'], ['y', '纵坐标'], ['w', '图片宽'], ['h', '图片高']] as const).map(([field, label]) =>
            <DimensionField key={image.id + field} label={label} min={field === 'w' || field === 'h' ? .001 : 0}
              max={field === 'x' || field === 'w' ? slideWidth : slideHeight} value={image[field]} disabled={image.locked}
              onCommit={value => put({ ...image, [field]: value }, '调整' + label, field)}/>)}
        </div>
        <div className="front-tools">
          <IconButton showLabel label="铺满画布" icon={EnterFullScreenIcon} disabled={image.locked} onClick={() => fitImageToCanvas(image)}/>
          <IconButton showLabel label={image.locked ? '解锁图片' : '固定图片'}
            icon={image.locked ? LockOpen1Icon : LockClosedIcon} aria-pressed={Boolean(image.locked)}
            onClick={() => {
              setLockFeedback(0)
              put({ ...image, locked: !image.locked }, image.locked ? '解锁图片' : '固定图片')
            }}/>
          <IconButton danger={Boolean(image.grid)} showLabel label={image.grid ? '移除网格' : '添加网格'} icon={GridIcon} aria-pressed={Boolean(image.grid)}
            onClick={() => put({ ...image, grid: image.grid ? undefined : { width: 6, depth: 3, step: 1 } }, image.grid ? '移除网格' : '添加网格')}/>
          {kind === 'plan' && <label><input type="checkbox" checked={image.counted !== false}
            onChange={event => put({ ...image, counted: event.target.checked }, '调整点位计入清单')}/> 点位计入配置清单</label>}
        </div>
        {image.grid && <div className="front-fields">
          {([['width', '展位宽度（米）'], ['depth', '展位进深（米）'], ['step', '格距（米）']] as const).map(([field, label]) =>
            <label key={field}>{label}<input type="number" min=".1" step=".1" value={image.grid![field]} onChange={event => {
              const value = event.target.valueAsNumber
              if (Number.isFinite(value) && value >= .1) put({ ...image, grid: { ...image.grid!, [field]: value } }, '调整' + label, 'grid-' + field)
            }}/></label>)}
        </div>}
      </div>}
      {inspector === 'text' && <section className="panel-section">
        {textProperties || <p>点击画布上的位置插入文字。</p>}
      </section>}
      {inspector === 'project' && kind === 'overview' && <section className="panel-section"><h2>项目配置</h2>
        <div className="front-fields">{([['event', '展会名称'], ['booth', '展位号'], ['size', '面积']] as const).map(([key, label]) =>
          <label key={key}>{label}<input value={front[key]} onChange={event => update({ ...front, [key]: event.target.value }, '编辑' + label, key)}/></label>)}</div>
        <div className="front-tools"><Button onClick={() => update({ ...front, rows: [...front.rows, { name: '', quantity: '' }] }, '添加配置行')}>添加配置行</Button></div>
        {front.rows.map((row, index) => <div className="front-tools" key={index}>
          {(['name', 'quantity'] as const).map(field => <input key={field} aria-label={field === 'name' ? '配置名称' : '数量'}
            value={row[field]} onChange={event => update({ ...front, rows: front.rows.map((item, at) => at === index ? { ...item, [field]: event.target.value } : item) }, '编辑配置行', index + '-' + field)}/>)}
          <Button danger onClick={() => update({ ...front, rows: front.rows.filter((_, at) => at !== index) }, '移除配置行')}>移除配置</Button>
        </div>)}
      </section>}
      {(!inspector || (inspector === 'image' && !image)) &&
        <p className="inspector-empty">选择工具或画布对象查看属性。</p>}
    </aside>
    <div className="slide-stage">
      <div className="stage-bed" data-mode={markMode || anchor ? 'mark' : textMode ? 'text' : tool || activeMaterial ? 'place' : undefined} data-file-hover={fileOverCanvas || undefined} data-lock-feedback={Boolean(lockFeedback) || undefined}>
        <div role="status" className="canvas-lock-status">
          {lockFeedback > 0 && <div className="canvas-lock-feedback">
            <LockClosedIcon aria-hidden="true"/> 图片已固定，解锁后可拖动
          </div>}
        </div>
        {fileOverCanvas && <div className="drop-feedback">松开以插入图片</div>}
      <svg ref={svg} tabIndex={0} viewBox={`0 0 ${slideWidth} ${slideHeight}`} className="front-slide"
        data-image-dragging={Boolean(preview && drag.current && !drag.current.resize) || undefined}
        aria-label="PPT 页面画布"
        onPointerDown={event => {
          if (event.button !== 0) return
          svg.current?.focus()
          const point = coordinate(event.clientX, event.clientY)
          if (point.x < 0 || point.x > slideWidth || point.y < 0 || point.y > slideHeight) return
          if (textMode) { insertTextAt(point); return }
          if (markMode) { startLabel({ x: point.x, y: point.y }); return }
          if (activeMaterial) placeMaterial(point, activeMaterial)
          else if (tool) addObject(point.x, point.y, { type: tool, ...toolSize })
          else { select(''); setAnchor(undefined); if (inspector !== 'gallery') setInspector(undefined) }
        }}
        onPointerMove={event => {
          if (boundDrag.current) {
            const { image, index, x, y } = boundDrag.current
            const position = coordinate(event.clientX, event.clientY)
            const point = image.devices[index]
            const clamp = (value: number) => Math.min(1, Math.max(0, value))
            const devices = image.devices.map((item, at) => at === index ? { ...point,
              x: clamp(point.x + (position.x - x) / image.w),
              y: clamp(point.y + (position.y - y) / image.h),
            } : item)
            setPreview({ ...image, devices })
            return
          }
          if (objectDrag.current) {
            const { item, x, y, moveAnchor, fontHandle } = objectDrag.current
            const point = coordinate(event.clientX, event.clientY)
            if (fontHandle && 'text' in item) {
              const { w, h } = fontHandle
              const delta = ((point.x - x) * w + (point.y - y) * h) / (w * w + h * h)
              const font = Math.max(8, Math.min(96, Math.round(item.font * (1 + delta))))
              setObjectPreview(font === item.font ? undefined : { ...item, font })
              return
            }
            if (moveAnchor && 'text' in item && item.anchor) {
              const initial = resolveAnchor(item.anchor, page.images)
              const next = { x: Math.max(0, Math.min(slideWidth, initial.x + point.x - x)),
                y: Math.max(0, Math.min(slideHeight, initial.y + point.y - y)) }
              const target = [...page.images].reverse().find(image => next.x >= image.x && next.x <= image.x + image.w &&
                next.y >= image.y && next.y <= image.y + image.h)
              setObjectPreview({ ...item, anchor: target ? {
                imageId: target.id, x: (next.x - target.x) / target.w, y: (next.y - target.y) / target.h,
              } : next })
              return
            }
            const { w, h } = 'material' in item ? item.material : { w: .15, h: .15 }
            setObjectPreview({ ...item, x: Math.max(0, Math.min(slideWidth - w, item.x + point.x - x)),
              y: Math.max(0, Math.min(slideHeight - h, item.y + point.y - y)) })
            return
          }
          if (!drag.current) return
          const { image, x, y, resize, click } = drag.current
          if (click) {
            if (Math.hypot(event.clientX - click.x, event.clientY - click.y) < 4) return
            drag.current.click = undefined
            if (image.locked) {
              setLockFeedback(previous => previous + 1)
              return
            }
            setInspector('image')
            setCreationMode(undefined)
            setAnchor(undefined)
          }
          if (image.locked) return
          const point = coordinate(event.clientX, event.clientY)
          if (resize) {
            const ratio = image.h / image.w
            const w = Math.max(.2, Math.min(slideWidth - image.x, (slideHeight - image.y) / ratio, image.w + point.x - x))
            setPreview({ ...image, w, h: w * ratio })
            return
          }
          setPreview({ ...image, x: Math.max(0, Math.min(slideWidth - image.w, image.x + point.x - x)),
            y: Math.max(0, Math.min(slideHeight - image.h, image.y + point.y - y)) })
        }}
        onPointerUp={() => {
          if (preview) put(preview, boundDrag.current ? '移动点位' : drag.current?.resize ? '缩放图片' : '移动图片')
          else if (markMode && drag.current?.click) {
            const { image, x, y } = drag.current
            startLabel({ imageId: image.id, x: (x - image.x) / image.w, y: (y - image.y) / image.h })
          }
          if (objectPreview) putObject(objectPreview, objectDrag.current?.fontHandle ? '调整字号' : objectDrag.current?.moveAnchor ? '移动标注起点' : '移动对象')
          drag.current = null; objectDrag.current = null; boundDrag.current = null
          setPreview(undefined); setObjectPreview(undefined)
        }}
        onPointerCancel={() => { drag.current = null; objectDrag.current = null; boundDrag.current = null; setPreview(undefined); setObjectPreview(undefined) }}>
        <rect width={slideWidth} height={slideHeight} fill={page.background ?? '#fff'}/>
        {kind && <>
          <text x=".45" y=".66" fontSize=".34" fontWeight="bold">{canvas.name}</text>
          <text x=".45" y="1.07" fontSize=".18">{[title, ...(kind === 'overview' ? [front.event, front.booth, front.size] : [])].filter(Boolean).join('  ·  ')}</text>
        </>}
        {page.images.map(original => {
          const item = preview?.id === original.id ? preview : original
          return <g key={item.id} transform={`translate(${item.x} ${item.y})`} onPointerDown={event => {
            if (event.button !== 0) return
            event.stopPropagation()
            const point = coordinate(event.clientX, event.clientY)
            if (textMode) { insertTextAt(point); return }
            select(item.id)
            if (!markMode && !tool && !activeMaterial) { setInspector('image'); setAnchor(undefined) }
            if (activeMaterial) { placeMaterial(point, activeMaterial); return }
            if (tool && !item.grid && !kind) { addObject(point.x, point.y, { type: tool, ...toolSize }); return }
            if (tool) {
              const axis = (value: number, length: number) => Math.min(1, Math.max(0, value / length))
              put({ ...item, devices: [...item.devices, { type: tool, ...toolSize,
                x: axis(point.x - item.x, item.w), y: axis(point.y - item.y, item.h) }] }, '放置' + tool)
              select('')
              setBoundSelection({ imageId: item.id, index: item.devices.length })
              return
            }
            svg.current!.setPointerCapture(event.pointerId)
            drag.current = { image: item, x: point.x, y: point.y, click: { x: event.clientX, y: event.clientY } }
          }}>
            <image href={item.data} className={item.locked ? 'locked-canvas-image' : 'movable-canvas-image'} width={item.w} height={item.h} preserveAspectRatio="none"/>
            {item.grid && (() => {
              const { width, depth, step } = item.grid
              return <>
                {gridLines(width, step).map(value => <g key={value} transform={`translate(${value / width * item.w} 0)`}>
                  <line y2={item.h} stroke="#2b6caa" strokeWidth=".015"/>
                  <text y="-.07" textAnchor="middle" fontSize=".12">{Number(value.toFixed(2))} m</text>
                </g>)}
                {gridLines(depth, step).map(value => <g key={value} transform={`translate(0 ${value / depth * item.h})`}>
                  <line x2={item.w} stroke="#2b6caa" strokeWidth=".015"/>
                  <text x="-.05" textAnchor="end" fontSize=".12">{Number(value.toFixed(2))} m</text>
                </g>)}
              </>
            })()}
            {item.devices.map((point, index) => <g key={index} aria-label={point.type} className="placed-device"
              transform={`translate(${point.x * item.w} ${point.y * item.h})`}
              onPointerDown={event => {
                if (event.button !== 0) return
                event.stopPropagation()
                select('')
                setBoundSelection({ imageId: item.id, index })
                setInspector('gallery')
                setCreationMode(undefined)
                setTool(undefined)
                setMaterialId('')
                setAnchor(undefined)
                svg.current?.focus()
                const position = coordinate(event.clientX, event.clientY)
                svg.current!.setPointerCapture(event.pointerId)
                boundDrag.current = { image: item, index, x: position.x, y: position.y }
              }}>
              <DeviceSymbol type={point.type} w={point.w} h={point.h}
                selected={boundSelection?.imageId === item.id && boundSelection.index === index}/>
            </g>)}
            {item.id === selected && <rect width={item.w} height={item.h} fill="none" stroke="#bf1c13" strokeWidth=".024" pointerEvents="none"/>}
            {item.id === selected && !item.locked && !tool && !activeMaterial && <rect aria-label="缩放图片" x={item.w - .09} y={item.h - .09} width=".18" height=".18"
              fill="#fff" stroke="#bf1c13" strokeWidth=".024" style={{ cursor: 'nwse-resize' }}
              onPointerDown={event => {
                event.stopPropagation()
                setInspector('image')
                setCreationMode(undefined)
                setAnchor(undefined)
                const point = coordinate(event.clientX, event.clientY)
                svg.current!.setPointerCapture(event.pointerId)
                drag.current = { image: item, x: point.x, y: point.y, resize: true }
              }}/>}
          </g>
        })}
        <defs><marker id="canvas-arrow" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
          <path d="M0 0L6 3L0 6Z" fill="#cf292f"/>
        </marker></defs>
        {page.items?.map(original => {
          const item = objectPreview?.id === original.id ? objectPreview : original
          const text = 'text' in item ? canvasText(item, language) : ''
          const materialAnchor = 'text' in item && item.anchor && resolveAnchor(item.anchor,
            page.images.map(image => image.id === preview?.id ? preview : image))
          const box = 'text' in item ? canvasLabelBox(text, item.font) : undefined
          const textLines = text.split('\n')
          const fontFace = 'text' in item && canvasFonts.find(font => font.name === item.fontFamily)
          const textHandle = selected === item.id && 'text' in item && !item.anchor ? {
            w: Math.max(...textLines.map(line => canvasLabelBox(line, item.font).w)),
            h: item.font / 72 * (1.2 * textLines.length + .12),
          } : undefined
          const labelEnd = materialAnchor && box && {
            x: Math.max(0, Math.min(box.w, materialAnchor.x - item.x)),
            y: Math.max(0, Math.min(box.h, materialAnchor.y - item.y)),
          }
          return <g key={item.id} transform={`translate(${item.x} ${item.y})`} style={{ cursor: 'move' }}
            aria-label={'text' in item ? item.text : 'material' in item ? item.material.name : item.type}
            onPointerDown={event => {
              if (event.button !== 0) return
              event.stopPropagation()
              select(item.id)
              if ('type' in item || 'material' in item) {
                setInspector('gallery')
                setCreationMode(undefined)
                setTool(undefined)
                setMaterialId('')
              } else if ('text' in item) {
                setInspector(item.anchor ? 'annotation' : 'text')
                setCreationMode(undefined)
                setTool(undefined)
                setMaterialId('')
              }
              setAnchor(undefined)
              svg.current?.focus()
              const point = coordinate(event.clientX, event.clientY)
              svg.current!.setPointerCapture(event.pointerId)
              objectDrag.current = { item, x: point.x, y: point.y }
            }}>
            {materialAnchor && box && labelEnd && <>
              <line x1={materialAnchor.x - item.x} y1={materialAnchor.y - item.y}
                x2={labelEnd.x} y2={labelEnd.y}
                stroke="#cf292f" strokeWidth=".018" markerEnd="url(#canvas-arrow)" pointerEvents="none"/>
              <rect width={box.w} height={box.h} fill="white" stroke="#cf292f" strokeWidth=".018"/>
            </>}
            {'text' in item ? <text fontSize={item.font / 72} fill={item.color} fontWeight={item.bold ? 'bold' : undefined}
              fontFamily={fontFace ? `${fontFace.name}, ${fontFace.fallback}` : undefined}
              stroke={item.anchor && selected === item.id ? '#bf1c13' : undefined} strokeWidth=".008">
              {textLines.map((line, index) => <tspan key={index} x={item.anchor ? .12 : 0} y={(item.anchor ? .09 : 0) + item.font / 72 * (.85 + index * 1.2)}>{line || ' '}</tspan>)}
            </text> : 'material' in item ? <>
              <image href={item.material.data} width={item.material.w} height={item.material.h} preserveAspectRatio="none"/>
              {selected === item.id && <rect width={item.material.w} height={item.material.h} fill="none"
                stroke="#bf1c13" strokeWidth=".024" pointerEvents="none"/>}
            </> : <DeviceSymbol type={item.type} w={item.w} h={item.h} selected={selected === item.id}/>}
            {textHandle && <>
              <rect className="text-selection-outline" x="-.04" y="-.04" width={textHandle.w + .04} height={textHandle.h + .04}/>
              <g className="canvas-text-delete" role="button" tabIndex={0} aria-label="删除文字"
                transform={`translate(${Math.max(-item.x, Math.min(textHandle.w - .12, slideWidth - item.x - .34))} ${Math.max(-item.y, -.29)})`}
                onPointerDown={event => event.stopPropagation()}
                onClick={() => removeText(item.id)}
                onKeyDown={event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  removeText(item.id)
                }}>
                <title>删除文字</title>
                <rect width=".34" height=".34" rx=".055"/>
                <svg x=".065" y=".065" width=".21" height=".21" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"
                    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </g>
              <rect className="font-resize-handle" aria-label="拖动调整字号"
                x={textHandle.w - .09} y={textHandle.h - .09} width=".18" height=".18"
                onPointerDown={event => {
                  if (event.button !== 0) return
                  event.stopPropagation()
                  svg.current?.focus()
                  const point = coordinate(event.clientX, event.clientY)
                  svg.current!.setPointerCapture(event.pointerId)
                  objectDrag.current = { item, x: point.x, y: point.y, fontHandle: textHandle }
                }}>
                <title>拖动调整字号</title>
              </rect>
            </>}
            {selected === item.id && materialAnchor && labelEnd && <>
              <circle className="annotation-handle" aria-label="拖动标注起点" cx={materialAnchor.x - item.x}
                cy={materialAnchor.y - item.y} r=".085" onPointerDown={event => dragEndpoint(event, item, true)}>
                <title>拖动标注起点</title>
              </circle>
              <circle className="annotation-handle" aria-label="拖动标注终点" cx={labelEnd.x}
                cy={labelEnd.y} r=".085" onPointerDown={event => dragEndpoint(event, item, false)}>
                <title>拖动标注终点与文字框</title>
              </circle>
            </>}
          </g>
        })}
        {draftPoint && draftBox && <g className="draft-annotation" aria-label="标注预览" pointerEvents="none">
          <line x1={draftPoint.x} y1={draftPoint.y}
            x2={Math.max(draftBox.x, Math.min(draftBox.x + draftBox.w, draftPoint.x))}
            y2={Math.max(draftBox.y, Math.min(draftBox.y + draftBox.h, draftPoint.y))}
            stroke="#cf292f" strokeWidth=".018" markerEnd="url(#canvas-arrow)"/>
          <rect x={draftBox.x} y={draftBox.y} width={draftBox.w} height={draftBox.h}
            fill="#fff" stroke="#cf292f" strokeWidth=".018" strokeDasharray=".05 .03"/>
          <text x={draftBox.x + .12} y={draftBox.y + .28} fontSize={16 / 72} fill="#202731">{draftName}</text>
        </g>}
        {kind === 'overview' && configuration(front).map((row, index) => <text key={index} x=".45" y={1.8 + index * .32} fontSize=".18">{row.name}　{row.quantity}</text>)}
      </svg>
      </div>
      <div className="stage-status">
        <span>{anchor ? '请选择或输入材料' : markMode ? '材料标注模式' : textMode ? '插入文字模式' : tool ? tool + '放置模式' : activeMaterial ? '材料图放置模式' : '16:9 宽屏画布'}</span>
        <span className="canvas-status" role="status" title={status} data-saved={status.includes('已保存到此浏览器') || undefined}>{status}</span>
      </div>
    </div>
  </div>
}
