import { lightKinds, readTemplateDefaults, rememberTemplate, templateImageFrame, templateBulletX, templateLightIconX, templateLayout, templateLightCounts, templateLightGraphic, type BoothTemplate, type LightKind } from './booth-template'
import { TemplatePanel } from './template-panel'
import { normalizeAngle, rotateOffset, rotatedSize } from './graphic-rotation'
import { galleryWithBuiltIns, isBuiltInMaterial } from './gallery-materials'
import { annotationLeader, areaGlowStrength, areaIsFilled, areaTransparency, defaultAnnotationLine, defaultPolygonBorderWidth } from './annotation-geometry'
import { editListText, fontWeights, softTextBreak, textFontFamily, textParagraphs, textWeight } from './text-layout'
import { AnnotationAreaShape, AnnotationArrow } from './annotation-area'
import { HistoryControls, type HistoryState } from './history-controls'
import { Button, IconButton, LabelLanguageSelect } from './ui'
import { Component1Icon, Cross2Icon, EnterFullScreenIcon, FileTextIcon, GridIcon,
  ImageIcon, LockClosedIcon, LockOpen1Icon, Pencil2Icon, ReaderIcon, ReloadIcon, TextIcon, TrashIcon } from '@radix-ui/react-icons'
import { Textarea } from './components/ui/textarea'
import { Input } from './components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { areaBounds, canvasFonts, canvasLabelBox, canvasText, configuration, defaultDeviceSize, defaultGridColor, defaultTextLineHeight, defaultTextStyle, deviceTypes, gridLines, resolveAnchor, slideHeight, slideWidth, type AnnotationArea, type AnnotationAreaKind, type CanvasAnchor, type CanvasItem, type Device, type DeviceSize, type DeviceType, type Front, type FrontPage, type GalleryImage, type LayoutCanvas, type SlideImage, type TextStyle } from './deck'
import type { LabelLanguage, LabelTexts } from './ppt'
import { DimensionField } from './dimension-field'
import { DeviceSymbol } from './device-symbols'
import { loadImage, type MaterialSelection } from './project'

type Term = { text: string; texts: LabelTexts; search: string }
type Props = { polygonBorderWidth?: number; rememberPolygonBorderWidth: (value: number) => void; lastTextStyle?: TextStyle; rememberTextStyle: (style: TextStyle) => void; choosePdf: () => void; deviceSizes: Partial<Record<DeviceType, DeviceSize>>; saveDeviceSize: (type: DeviceType, size: Partial<DeviceSize>) => void; gallery: GalleryImage[]; removeGalleryImage: (id: string) => void; saveGalleryImage: (image: GalleryImage) => void; lastMaterial?: MaterialSelection; rememberMaterial: (material: MaterialSelection) => void; history: HistoryState; endHistoryBatch: () => void; openLexicon: () => void; busy: boolean; status: string; rename: (name: string) => void; language: LabelLanguage; changeLanguage: (language: LabelLanguage) => void; terms: Term[]; canvas: LayoutCanvas; front: Front; update: (next: Front, label: string, batch?: string) => void; updatePage: (next: FrontPage, label: string, batch?: string) => void; title: string }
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

const annotationShapes = [['point', '点'], ['rectangle', '矩形'], ['rounded', '圆角矩形'], ['polygon', '多边形']] as const
const defaultAreaStyle: Pick<AnnotationArea, 'color' | 'glow' | 'glowStrength' | 'filled' | 'transparency'> = { color: '#20c9ff', glow: false }
type RegionDraft = { points: CanvasAnchor[]; image?: SlideImage }

type LabelRect = { x: number; y: number; w: number; h: number }

function resizeGraphic(size: DeviceSize, delta: CanvasAnchor, position: CanvasAnchor, bounds: LabelRect, centered: boolean) {
  const { w, h } = rotatedSize(size.w, size.h, size.rotation ?? 0)
  const factor = centered ? 2 : 1
  const edgeX = bounds.x + bounds.w - position.x
  const edgeY = bounds.y + bounds.h - position.y
  const maxWidth = centered ? 2 * Math.min(edgeX, position.x - bounds.x) : edgeX
  const maxHeight = centered ? 2 * Math.min(edgeY, position.y - bounds.y) : edgeY
  const minScale = Math.min(1, Math.max(.06 / w, .06 / h))
  const maxScale = Math.max(1, Math.min(maxWidth / w, maxHeight / h))
  const scale = Math.max(minScale, Math.min(maxScale, 1 + factor * (delta.x * w + delta.y * h) / (w * w + h * h)))
  return { w: size.w * scale, h: size.h * scale }
}

function GraphicResizeHandle({ x, y, label, onPointerDown }: {
  x: number; y: number; label: string; onPointerDown: (event: PointerEvent<SVGRectElement>) => void
}) {
  return <rect className="graphic-resize-handle" aria-label={label}
    x={x - .12} y={y - .12} width=".17" height=".17" rx=".025" onPointerDown={onPointerDown}>
    <title>{label}</title>
  </rect>
}

function GraphicRotateHandle({ x, y, onPointerDown }: {
  x: number; y: number; onPointerDown: (event: PointerEvent<SVGCircleElement>) => void
}) {
  return <g>
    <title>拖动旋转</title>
    <circle className="graphic-rotate-handle" aria-label="拖动旋转" cx={x} cy={y} r=".12" onPointerDown={onPointerDown}/>
    <path d="M-.052 0a.052 .052 0 1 1 .033 .048M-.052 0l-.025 -.028M-.052 0l.025 -.028"
      transform={`translate(${x} ${y})`} fill="none" stroke="var(--brand-red)" strokeWidth=".012" pointerEvents="none"/>
  </g>
}

function nextRotation(center: CanvasAnchor, previous: CanvasAnchor, current: CanvasAnchor, rotation = 0) {
  const angle = (point: CanvasAnchor) => Math.atan2(point.y - center.y, point.x - center.x)
  return normalizeAngle(rotation + (angle(current) - angle(previous)) * 180 / Math.PI)
}

function CanvasDeleteButton({ x, y, label, onActivate }: {
  x: number; y: number; label: string; onActivate: (keyboard: boolean) => void
}) {
  return <g className="canvas-delete-button" role="button" tabIndex={0} aria-label={label}
    pointerEvents="all" transform={`translate(${x} ${y})`}
    onPointerDown={event => {
      event.stopPropagation()
      if (event.button === 0) event.preventDefault()
    }}
    onClick={() => onActivate(false)}
    onKeyDown={event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      onActivate(true)
    }}>
    <title>{label}</title>
    <rect width=".34" height=".34" rx=".055"/>
    <svg x=".065" y=".065" width=".21" height=".21" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </g>
}

function labelPosition(point: { x: number; y: number }, name: string, occupied: LabelRect[], bounds: LabelRect, region?: LabelRect) {
  const box = canvasLabelBox(name, 16)
  const gap = .3
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
  let best = { ...box, x: bounds.x, y: bounds.y }
  let bestScore = Infinity
  for (let ring = 0; ring < 4; ring++) {
    const offset = gap + ring * .45
    for (const [dx, dy] of [
      [offset, -box.h / 2], [-box.w - offset, -box.h / 2],
      [-box.w / 2, -box.h - offset], [-box.w / 2, offset],
      [offset, -box.h - offset], [-box.w - offset, -box.h - offset],
      [offset, offset], [-box.w - offset, offset],
      ...(region ? [
        [region.x + region.w - point.x + offset, -box.h / 2],
        [region.x - point.x - box.w - offset, -box.h / 2],
        [-box.w / 2, region.y - point.y - box.h - offset],
        [-box.w / 2, region.y + region.h - point.y + offset],
      ] : []),
    ]) {
      const x = clamp(point.x + dx, bounds.x, bounds.x + bounds.w - box.w)
      const y = clamp(point.y + dy, bounds.y, bounds.y + bounds.h - box.h)
      const overlap = occupied.reduce((sum, other) => {
        const w = Math.max(0, Math.min(x + box.w + .06, other.x + other.w) - Math.max(x - .06, other.x))
        const h = Math.max(0, Math.min(y + box.h + .06, other.y + other.h) - Math.max(y - .06, other.y))
        return sum + w * h
      }, 0)
      const coversPoint = point.x >= x && point.x <= x + box.w && point.y >= y && point.y <= y + box.h
      const distance = Math.hypot(point.x - clamp(point.x, x, x + box.w), point.y - clamp(point.y, y, y + box.h))
      const score = overlap * 1000 + (coversPoint ? 500 : 0) + distance + ring * .02
      if (score < bestScore) {
        best = { ...box, x, y }
        bestScore = score
      }
    }
  }
  return best
}

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function fillsCanvas(image: SlideImage) {
  const tolerance = 1e-6
  return image.w > 0 && image.h > 0 &&
    Math.abs(2 * image.x + image.w - slideWidth) < tolerance &&
    Math.abs(2 * image.y + image.h - slideHeight) < tolerance &&
    image.w <= slideWidth + tolerance && image.h <= slideHeight + tolerance &&
    (Math.abs(image.w - slideWidth) < tolerance || Math.abs(image.h - slideHeight) < tolerance)
}

export function FrontEditor({ canvas, front, update, updatePage, title, terms, language, changeLanguage, busy, status, rename, openLexicon, history, endHistoryBatch, lastMaterial, rememberMaterial, polygonBorderWidth = defaultPolygonBorderWidth, rememberPolygonBorderWidth, lastTextStyle, rememberTextStyle, gallery: savedGallery, saveGalleryImage, removeGalleryImage, deviceSizes, saveDeviceSize, choosePdf }: Props) {
  const { page, legacy: kind } = canvas
  const gallery = galleryWithBuiltIns(savedGallery)
  const [, refreshFontLayout] = useState(0)
  useEffect(() => {
    const refresh = () => refreshFontLayout(value => value + 1)
    document.fonts.addEventListener('loadingdone', refresh)
    return () => document.fonts.removeEventListener('loadingdone', refresh)
  }, [])
  const [creationMode, setCreationMode] = useState<'text' | 'annotation'>()
  const markMode = creationMode === 'annotation'
  const textMode = creationMode === 'text'
  const [inspector, setInspector] = useState<'image' | 'text' | 'annotation' | 'gallery' | 'project' | 'template'>()
  const [templatePlacement, setTemplatePlacement] = useState<string>()
  const activeTemplateLight = inspector === 'template' && page.template?.lights.find(light => light.id === templatePlacement)
  const galleryOpen = inspector === 'gallery'
  const [anchor, setAnchor] = useState<CanvasAnchor>()
  const [annotationShape, setAnnotationShape] = useState<AnnotationAreaKind | 'point'>('point')
  const [areaStyle, setAreaStyle] = useState(defaultAreaStyle)
  const [annotationLineColor, setAnnotationLineColor] = useState(defaultAnnotationLine)
  const [annotationDashed, setAnnotationDashed] = useState(false)
  const [pendingArea, setPendingArea] = useState<AnnotationArea>()
  const [regionDraft, setRegionDraft] = useState<RegionDraft>()
  const [regionCursor, setRegionCursor] = useState<CanvasAnchor>()
  const rectanglePointer = useRef<number | null>(null)
  function clearRegion() {
    rectanglePointer.current = null
    setRegionDraft(undefined)
    setRegionCursor(undefined)
  }
  useEffect(() => {
    if (!markMode) clearRegion()
  }, [markMode])
  const materialInput = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (!anchor) return
    materialInput.current?.focus({ preventScroll: true })
    materialInput.current?.select()
  }, [anchor])
  const [input, setInput] = useState('')
  const [reuse, setReuse] = useState<MaterialSelection>()
  const [selected, setSelected] = useState('')
  const [boundSelection, setBoundSelection] = useState<{ imageId: string; index: number }>()
  function select(id: string) { setSelected(id); setBoundSelection(undefined) }
  const boundImage = boundSelection && page.images.find(item => item.id === boundSelection.imageId)
  const boundPoint = boundSelection && boundImage?.devices[boundSelection.index]
  const boundDrag = useRef<{ image: SlideImage; index: number; x: number; y: number; resize?: boolean; rotate?: boolean }>(null)
  const selectedItem = page.items?.find(item => item.id === selected)
  const pendingTextCaret = useRef<{ field: HTMLTextAreaElement; position: number }>(null)
  useLayoutEffect(() => {
    const caret = pendingTextCaret.current
    if (!caret) return
    pendingTextCaret.current = null
    caret.field.setSelectionRange(caret.position, caret.position)
  }, [selectedItem])
  const selectedGraphic = selectedItem && ('type' in selectedItem || 'material' in selectedItem) ? selectedItem : undefined
  const annotations = (page.items ?? []).filter((item): item is Extract<CanvasItem, { text: string }> => 'text' in item && Boolean(item.anchor))
  const query = reuse ? reuse.texts?.[language] || reuse.text : input
  const matching = terms.filter(term => term.search.toLowerCase().includes(query.trim().toLowerCase()))
  const confirmation = reuse ?? matching[0]
  const draftPoint = anchor && resolveAnchor(anchor, page.images)
  const draftName = confirmation ? confirmation.texts?.[language] || confirmation.text : query.trim() || '选择或输入材料'
  const trimImage = page.images.find(item => item.id === page.trimToImageId && fillsCanvas(item))
  const annotationBounds = trimImage ?? { x: 0, y: 0, w: slideWidth, h: slideHeight }
  const occupiedLabels = annotations.map(item => ({ x: item.x, y: item.y, ...canvasLabelBox(canvasText(item, language), item.font) }))
  function draftLabelPosition(point: CanvasAnchor, name: string) {
    const bounds = pendingArea && areaBounds(pendingArea.points.map(vertex => resolveAnchor(vertex, page.images)))
    return labelPosition(point, name, bounds ? [...occupiedLabels, bounds] : occupiedLabels, annotationBounds, bounds)
  }
  const draftBox = draftPoint && draftLabelPosition(draftPoint, draftName)
  const draftLeader = draftPoint && draftBox && annotationLeader(draftPoint, draftBox, pendingArea, page.images)
  const annotationList = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const list = annotationList.current
    const row = list?.querySelector('[aria-pressed="true"]')
    if (!list || !row) return
    const viewport = list.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (item.bottom > viewport.bottom) list.scrollTop += item.bottom - viewport.bottom
    else if (item.top < viewport.top) list.scrollTop += item.top - viewport.top
  }, [selected, inspector])
  const [objectPreview, setObjectPreview] = useState<CanvasItem>()
  const objectDrag = useRef<{ item: CanvasItem; x: number; y: number; moveAnchor?: boolean; moveArea?: boolean; polygonEdit?: number | 'rotate'; resizeGraphic?: boolean; rotateGraphic?: boolean; widthHandle?: { side: 'left' | 'right'; width: number }; fontHandle?: { w: number; h: number } }>(null)
  const addObject = (x: number, y: number, content: Omit<Extract<CanvasItem, { text: string }>, 'id' | 'x' | 'y'> | Omit<Device, 'x' | 'y'> | { material: GalleryImage }) => {
    const item = { id: crypto.randomUUID(), x, y, ...content }
    updatePage({ ...page, items: [...(page.items ?? []), item] }, 'type' in item ? '放置' + item.type : 'material' in item ? '放置材料图' : item.anchor ? '添加材料标注' : '插入文字')
    select(item.id)
  }
  function insertTextAt(point: { x: number; y: number }) {
    setInspector('text')
    addObject(Math.min(slideWidth - .15, point.x), Math.min(slideHeight - .15, point.y),
      { text: '新文字', ...(lastTextStyle ?? defaultTextStyle) })
  }
  function toggleCreation(mode: 'text' | 'annotation') {
    const next = creationMode === mode ? undefined : mode
    setCreationMode(next)
    setInspector(next)
    setTool(undefined); setMaterialId(''); setAnchor(undefined); select('')
  }
  function startLabel(point: CanvasAnchor, area?: AnnotationArea) {
    setPendingArea(area)
    setInspector('annotation')
    select('')
    setAnchor(point)
    setInput('')
    setReuse(lastMaterial ?? annotations.at(-1))
  }
  function placeLabel(term?: MaterialSelection) {
    const text = term?.text ?? query.trim()
    if (!anchor || !text) return
    const { x, y } = draftLabelPosition(resolveAnchor(anchor, page.images), term?.texts?.[language] || text)
    rememberMaterial({ text, texts: term?.texts })
    addObject(x, y, { text, font: 16, color: '#202731', anchor, area: pendingArea, dashed: annotationDashed, lineColor: annotationLineColor, texts: term?.texts })
    setAnchor(undefined)
    setCreationMode(undefined)
    svg.current?.focus({ preventScroll: true })
  }
  const putObject = (next: CanvasItem, label: string, batch?: string) =>
    updatePage({ ...page, items: page.items?.map(item => item.id === next.id ? next : item) }, label, batch && next.id + '-' + batch)
  function changeTextStyle(item: Extract<CanvasItem, { text: string }>, patch: Partial<TextStyle>, label: string, batch?: string) {
    const next = { ...item, ...patch }
    putObject(next, label, batch)
    if (!item.anchor) {
      const { font, fontFamily, bold, color, weight, lineHeight, letterSpacing } = next
      rememberTextStyle({ font, fontFamily, bold, color, weight, lineHeight, letterSpacing })
    }
  }
  const image = page.images.find(image => image.id === selected)
  const canvasClip = trimImage && `inset(${trimImage.y / slideHeight * 100}% ${trimImage.x / slideWidth * 100}% ${trimImage.y / slideHeight * 100}% ${trimImage.x / slideWidth * 100}%)`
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
      if (target.closest('button, input, textarea, select, label, a[href], [contenteditable], [role="dialog"], [role="menu"], [role="listbox"]')) return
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
    updatePage({ ...page, images: page.images.map(item => item.id === next.id ? next : item),
      trimToImageId: (next.cover && !page.images.find(item => item.id === next.id)?.cover) || (page.trimToImageId === next.id && !fillsCanvas(next)) ? undefined : page.trimToImageId,
    }, label, batch && next.id + '-' + batch)
  function fitImageToCanvas(image: SlideImage, cover = false) {
    const ratio = image.w / image.h
    const w = cover ? Math.max(slideWidth, slideHeight * ratio) : Math.min(slideWidth, slideHeight * ratio)
    const h = cover ? Math.max(slideHeight, slideWidth / ratio) : Math.min(slideHeight, slideWidth / ratio)
    const x = (slideWidth - w) / 2
    const y = (slideHeight - h) / 2
    if (Boolean(image.cover) === cover &&
      [x - image.x, y - image.y, w - image.w, h - image.h].every(delta => Math.abs(delta) < 1e-8)) return
    put({ ...image, x, y, w, h, cover: cover || undefined }, cover ? '完全填充画布' : '铺满画布')
  }
  const coordinate = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  function constrainRegionPoint(point: CanvasAnchor, image?: SlideImage) {
    const { x, y, w, h } = annotationBounds
    return {
      x: Math.max(x, image?.x ?? x, Math.min(x + w, image ? image.x + image.w : x + w, point.x)),
      y: Math.max(y, image?.y ?? y, Math.min(y + h, image ? image.y + image.h : y + h, point.y)),
    }
  }
  function acceptRegion(kind: AnnotationAreaKind, points: CanvasAnchor[], image?: SlideImage) {
    const bounds = areaBounds(points)
    if (bounds.w < .035 || bounds.h < .035) return
    const normalize = (point: CanvasAnchor) => image
      ? { imageId: image.id, x: (point.x - image.x) / image.w, y: (point.y - image.y) / image.h }
      : point
    clearRegion()
    startLabel(normalize({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }),
      { kind, points: points.map(normalize), ...areaStyle, borderWidth: kind === 'polygon' ? polygonBorderWidth : undefined })
  }
  function closePolygon() {
    if (regionDraft && regionDraft.points.length >= 3) acceptRegion('polygon', regionDraft.points, regionDraft.image)
  }
  function beginRegion(event: PointerEvent<SVGElement>, point: CanvasAnchor, image?: SlideImage) {
    const source = regionDraft ? regionDraft.image : image
    const next = constrainRegionPoint(point, source)
    svg.current?.focus({ preventScroll: true })
    if (anchor) setAnchor(undefined)
    if (!regionDraft) select('')
    if (annotationShape === 'polygon') {
      const points = regionDraft?.points ?? []
      if (points.length) {
        const first = points[0]
        const closeRadius = 10 / (svg.current?.getScreenCTM()?.a || 1)
        if (points.length >= 3 && Math.hypot(next.x - first.x, next.y - first.y) <= closeRadius) {
          event.preventDefault()
          closePolygon()
          return
        }
        const previous = points[points.length - 1]
        if (Math.hypot(next.x - previous.x, next.y - previous.y) < .02) return
      }
      setRegionDraft({ points: [...points, next], image: source })
      setRegionCursor(next)
      return
    }
    rectanglePointer.current = event.pointerId
    svg.current?.setPointerCapture(event.pointerId)
    setRegionDraft({ points: [next], image })
    setRegionCursor(next)
  }
  function startGraphicGesture(event: PointerEvent<SVGElement>) {
    if (event.button !== 0) return
    event.stopPropagation()
    svg.current?.focus({ preventScroll: true })
    svg.current?.setPointerCapture(event.pointerId)
    return coordinate(event.clientX, event.clientY)
  }
  function dragEndpoint(event: PointerEvent<SVGCircleElement>, item: CanvasItem, moveAnchor: boolean) {
    if (event.button !== 0) return
    event.stopPropagation()
    setAnchor(undefined)
    svg.current?.focus()
    const point = coordinate(event.clientX, event.clientY)
    svg.current!.setPointerCapture(event.pointerId)
    objectDrag.current = { item, x: point.x, y: point.y, moveAnchor }
  }
  function openTemplate() {
    setCreationMode(undefined); setAnchor(undefined); setTool(undefined); setMaterialId(''); select('')
    setTemplatePlacement(undefined)
    setInspector('template')
    if (!page.template) updatePage({ ...page, template: readTemplateDefaults() }, '插入模板')
  }

  function changeTemplate(template: BoothTemplate, batch?: string) {
    updatePage({ ...page, template }, '编辑模板', batch && 'template-' + batch)
    rememberTemplate(template)
  }

  function changeTemplateLightKind(id: string, kind: LightKind) {
    const template = page.template
    if (!template) return
    const lights = template.lights.map(light => light.id === id
      ? { ...light, kind, name: light.name === lightKinds[light.kind] ? lightKinds[kind] : light.name } : light)
    const next = { ...template, lights }
    const material = templateLightGraphic(kind, gallery)
    updatePage({ ...page, template: next, items: page.items?.map(item => item.templateLightId === id && 'material' in item
      ? { ...item, material } : item) }, '修改模板灯具类型')
    rememberTemplate(next)
  }

  function placeTemplateLight(point: CanvasAnchor) {
    if (!activeTemplateLight || point.x < templateImageFrame.x) return
    const material = templateLightGraphic(activeTemplateLight.kind, gallery)
    const x = Math.max(templateImageFrame.x, Math.min(slideWidth - material.w, point.x - material.w / 2))
    const y = Math.max(0, Math.min(slideHeight - material.h, point.y - material.h / 2))
    updatePage({ ...page, items: [...(page.items ?? []), {
      id: crypto.randomUUID(), templateLightId: activeTemplateLight.id, material, x, y,
    }] }, '放置模板灯具')
    select('')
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
        const ratio = bitmap.naturalWidth / bitmap.naturalHeight
        const frame = latest.current.template ? templateImageFrame : undefined
        const width = Math.min(frame?.w ?? 5.5, ratio * (frame?.h ?? 4.15))
        const height = width / ratio
        const index = latest.current.images.length + loaded.length
        loaded.push({ id: crypto.randomUUID(), name: file.name, data,
          x: frame ? frame.x + (frame.w - width) / 2 : kind === 'overview' ? 6.65 : .65 + index % 2 * 6.15,
          y: frame ? frame.y + (frame.h - height) / 2 : 1.65 + index % 3 * .15,
          w: width, h: height, counted: index === 0, devices: [] })
      } catch { failed.push(file.name) }
    }
    const current = latest.current
    if (loaded.length) updatePage({ ...current, images: [...current.images, ...loaded] }, '插入图片（' + loaded.length + ' 张）')
    if (loaded.length) {
      select(loaded.at(-1)!.id)
      setTool(undefined); setMaterialId(''); setCreationMode(undefined); setAnchor(undefined)
      setInspector(current.template && inspector === 'template' ? 'template' : 'image')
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

  function rememberPointSize(point: Device) {
    saveDeviceSize(point.type, { w: point.w ?? defaultDeviceSize.w, h: point.h ?? defaultDeviceSize.h })
  }

  function commitGraphicSize(item: CanvasItem, label: string, batch?: string) {
    putObject(item, label, batch)
    if ('type' in item) rememberPointSize(item)
    if ('material' in item) {
      const source = gallery.find(entry => entry.id === item.material.id)
      if (source) saveGalleryImage({ ...source, w: item.material.w, h: item.material.h })
    }
  }

  function commitGraphicRotation(item: CanvasItem) {
    putObject(item, '旋转材料图形')
    if ('type' in item) saveDeviceSize(item.type, { rotation: item.rotation })
    if ('material' in item) {
      const source = gallery.find(entry => entry.id === item.material.id)
      if (source) saveGalleryImage({ ...source, rotation: item.material.rotation })
    }
  }

  function updateBoundPoint(point: Device | undefined, label: string, rotate = false) {
    if (!boundSelection || !boundPoint || !boundImage) return
    const index = boundSelection.index
    const devices = point ? boundImage.devices.map((item, position) => position === index ? point : item) :
      boundImage.devices.filter((_, position) => position !== index)
    put({ ...boundImage, devices }, label)
    if (!point) setBoundSelection(undefined)
    else if (rotate) saveDeviceSize(point.type, { rotation: point.rotation })
    else rememberPointSize(point)
  }

  function deleteControl(origin: CanvasAnchor, x: number, y: number, label: string, onActivate: (keyboard: boolean) => void) {
    const bounds = annotationBounds
    return <CanvasDeleteButton
      x={Math.max(bounds.x - origin.x, Math.min(x, bounds.x + bounds.w - origin.x - .34))}
      y={Math.max(bounds.y - origin.y, Math.min(y, bounds.y + bounds.h - origin.y - .34))}
      label={label} onActivate={onActivate}/>
  }

  function activateGraphicDeletion(keyboard: boolean) {
    removeSelectedGraphic()
    if (keyboard) svg.current?.focus({ preventScroll: true })
  }

  function removeSelectedGraphic() {
    if (boundPoint) {
      updateBoundPoint(undefined, '删除图形')
    } else if (selectedGraphic) {
      updatePage({ ...page, items: page.items?.filter(item => item.id !== selectedGraphic.id) }, '删除图形')
      select('')
    }
  }

  function removeText(id: string, focusCanvas = false) {
    updatePage({ ...page, items: page.items?.filter(item => item.id !== id) }, selectedItem && 'text' in selectedItem && selectedItem.anchor ? '删除标注' : '删除文字')
    select('')
    if (focusCanvas) svg.current?.focus({ preventScroll: true })
  }
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || (event.target as Element).closest('[role=combobox], [role=listbox]')) return
    if (event.key === 'Enter' && event.target === svg.current && markMode && regionDraft && annotationShape === 'polygon') {
      event.preventDefault()
      closePolygon()
      return
    }
    if (event.key === 'Escape') { setTemplatePlacement(undefined); setTool(undefined); setMaterialId(''); setCreationMode(undefined); setInspector(undefined); setAnchor(undefined); select('') }
    if (event.key !== 'Delete' || (event.target as HTMLElement).closest('input,textarea')) return
    if (boundPoint || selectedGraphic) removeSelectedGraphic()
    else if (selectedItem) updatePage({ ...page, items: page.items?.filter(item => item.id !== selectedItem.id) }, '删除对象')
  }
  const textSizeAndColor = selectedItem && 'text' in selectedItem && <>
    <label className="text-style-field"><span>字号</span><Input className="text-size-input" aria-label="字号" type="number" min="8" max="96" value={objectPreview?.id === selectedItem.id && 'text' in objectPreview ? objectPreview.font : selectedItem.font}
      onChange={event => { const font = event.target.valueAsNumber; if (font >= 8 && font <= 96) changeTextStyle(selectedItem, { font }, '调整字号', 'font') }}/></label>
    <label className="text-style-field"><span>颜色</span><input className="text-color-input" aria-label="文字颜色" type="color" value={selectedItem.color}
      onChange={event => changeTextStyle(selectedItem, { color: event.target.value }, '调整文字颜色', 'color')}/></label>
  </>
  const textProperties = selectedItem && 'text' in selectedItem && <div className={selectedItem.anchor ? 'annotation-text-properties' : 'text-properties'}>
    <label className="text-style-field" htmlFor="canvas-text-content">
      <span>文字内容</span>
      <Textarea id="canvas-text-content" aria-label="编辑画布文字" value={canvasText(selectedItem, language).replaceAll(softTextBreak, '\n')}
      onChange={event => {
        const edit = selectedItem.list ? editListText(selectedItem.text, event.currentTarget.value, selectedItem.listEnd)
          : { text: event.currentTarget.value }
        putObject({ ...selectedItem, ...edit, texts: undefined }, '编辑文字', 'text')
      }}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing || !selectedItem.list) return
        const field = event.currentTarget
        const { selectionStart: start, selectionEnd: end } = field
        if (start >= (selectedItem.listEnd ?? Infinity)) return
        const text = selectedItem.text
        const lineStart = text.slice(0, start).lastIndexOf('\n') + 1
        const nextBreak = text.indexOf('\n', start)
        const lineEnd = nextBreak < 0 ? text.length : nextBreak
        if (event.shiftKey) {
          event.preventDefault()
          const listEnd = selectedItem.listEnd === undefined ? undefined : Math.max(start + 1, selectedItem.listEnd + 1 + start - end)
          pendingTextCaret.current = { field, position: start + 1 }
          putObject({ ...selectedItem, text: text.slice(0, start) + softTextBreak + text.slice(end), listEnd }, '列表项内换行')
        } else if (start === end && !text.slice(lineStart, lineEnd).trim()) {
          event.preventDefault()
          putObject({ ...selectedItem, listEnd: lineStart }, '结束列表')
        }
      }}/>
    </label>
    {selectedItem.anchor ? <>
      <div className="text-format-row annotation-format-row">
        {textSizeAndColor}
      </div>
    </> : <>
      <div className="text-typography" role="group" aria-label="字体与颜色">
        <div className="text-style-field">
          <label htmlFor="canvas-font-family">字体类型</label>
          <Select value={selectedItem.fontFamily ?? 'default'} onValueChange={value => {
            const fontFamily = canvasFonts.find(font => font.name === value)?.name
            const current = textWeight(selectedItem)
            const weight = fontWeights(fontFamily).some(option => option.value === current) ? current : 400
            changeTextStyle(selectedItem, { fontFamily, weight, bold: undefined }, '调整字体类型')
          }}>
            <SelectTrigger id="canvas-font-family" className="w-full"><SelectValue/></SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="default">默认字体</SelectItem>
              {canvasFonts.map(font => <SelectItem key={font.name} value={font.name}>{font.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="text-style-field">
          <label htmlFor="canvas-font-weight">字体粗细</label>
          <Select value={String(textWeight(selectedItem))}
            onValueChange={value => {
              const weight = fontWeights(selectedItem.fontFamily).find(option => String(option.value) === value)?.value
              if (weight !== undefined) changeTextStyle(selectedItem, { weight, bold: undefined }, '调整字体粗细')
            }}>
            <SelectTrigger id="canvas-font-weight" className="w-full"><SelectValue/></SelectTrigger>
            <SelectContent position="popper">
              {fontWeights(selectedItem.fontFamily).map(({ value, label }) =>
                <SelectItem key={value} value={String(value)}>
                  <span style={{ fontFamily: textFontFamily(selectedItem), fontWeight: value }}>{label}</span>
                </SelectItem>)}
              {!fontWeights(selectedItem.fontFamily).some(option => option.value === textWeight(selectedItem)) &&
                <SelectItem value={String(textWeight(selectedItem))}>粗体（旧项目）</SelectItem>}
            </SelectContent>
          </Select>
        </div>
        <div className="text-format-row">
          {textSizeAndColor}
        </div>
        <div className="text-format-row text-spacing-row">
          <DimensionField label="行高（倍）" min={.8} max={3} precision={1} value={selectedItem.lineHeight ?? defaultTextLineHeight}
            onCommit={lineHeight => changeTextStyle(selectedItem, { lineHeight }, '调整行高', 'line-height')}/>
          <DimensionField label="字间距（pt）" min={-2} max={20} precision={1} value={selectedItem.letterSpacing ?? 0}
            onCommit={letterSpacing => changeTextStyle(selectedItem, { letterSpacing }, '调整字间距', 'letter-spacing')}/>
        </div>
      </div>
      <div className="text-style-field text-list-section">
        <span id="canvas-list-style">列表</span>
        <div className="text-list-controls" role="group" aria-labelledby="canvas-list-style">
          {([[undefined, '普通'], ['unordered', '无序'], ['ordered', '有序']] as const).map(([list, label]) =>
            <Button key={label} size="1" aria-label={list ? label + '列表' : '普通文字'}
              aria-pressed={selectedItem.list === list}
              onClick={() => putObject({ ...selectedItem, list, listEnd: list ? selectedItem.listEnd : undefined,
                text: list ? selectedItem.text : selectedItem.text.replaceAll(softTextBreak, '\n') }, '调整列表样式')}>
              {label}
            </Button>)}
        </div>
        {selectedItem.list && <p className="text-list-hint"><kbd>Enter</kbd> 新增一项，空白项时结束<br/>
          <kbd>Shift + Enter</kbd> 项内换行</p>}
      </div>
    </>}
  </div>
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
        <IconButton showLabel label="插入模板" icon={ReaderIcon} aria-pressed={inspector === 'template'} onClick={openTemplate}/>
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
        {inspector === 'template' && page.template && <Button size="1" danger onClick={() => {
          updatePage({ ...page, template: undefined, items: page.items?.filter(item => !item.templateLightId) }, '取消插入模板')
          setTemplatePlacement(undefined)
          select('')
          setInspector(undefined)
        }}>取消插入</Button>}
        {inspector === 'image' && image && <IconButton size="1" danger label="移除选中图片" icon={TrashIcon} onClick={() => {
            if (anchor?.imageId === image.id) setAnchor(undefined)
            updatePage({ ...page, images: page.images.filter(item => item.id !== image.id),
              trimToImageId: page.trimToImageId === image.id ? undefined : page.trimToImageId,
              items: page.items?.map(item => 'text' in item && item.anchor ?
                { ...item, anchor: item.anchor.imageId === image.id ? resolveAnchor(item.anchor, page.images) : item.anchor,
                  area: item.area && { ...item.area, points: item.area.points.map(point =>
                    point.imageId === image.id ? resolveAnchor(point, page.images) : point) } } : item) }, '移除图片')
          }}/>}
      </div>
      {inspector === 'template' && page.template && <TemplatePanel template={page.template}
        change={changeTemplate} counts={templateLightCounts(page)} gallery={gallery} placing={templatePlacement}
        insertPicture={() => fileInput.current?.click()}
        exitEditing={() => { setTemplatePlacement(undefined); select(''); setInspector(undefined) }}
        changeLightKind={changeTemplateLightKind}
        place={id => setTemplatePlacement(previous => previous === id ? undefined : id)}
        removeLight={id => {
          const template = { ...page.template!, lights: page.template!.lights.filter(light => light.id !== id) }
          updatePage({ ...page, template, items: page.items?.filter(item => item.templateLightId !== id) }, '删除模板灯具及点位')
          rememberTemplate(template)
          if (templatePlacement === id) setTemplatePlacement(undefined)
        }}/>}
      {galleryOpen && <section className="panel-section">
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
            {!isBuiltInMaterial(material.id) && <IconButton danger className="remove-gallery-image" size="1" icon={Cross2Icon}
              label={'从图库删除 ' + material.name} onClick={() => {
                if (materialId === material.id) setMaterialId('')
                removeGalleryImage(material.id)
              }}/>}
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
            onCommit={w => commitGraphicSize({ ...selectedGraphic, x: Math.min(selectedGraphic.x, slideWidth - w),
              material: { ...selectedGraphic.material, w } }, '调整材料图宽', 'material-width')}/>
          <DimensionField label="材料图高" value={selectedGraphic.material.h} min={.001} max={slideHeight}
            onCommit={h => commitGraphicSize({ ...selectedGraphic, y: Math.min(selectedGraphic.y, slideHeight - h),
              material: { ...selectedGraphic.material, h } }, '调整材料图高', 'material-height')}/>
        </div>}
        {'type' in selectedGraphic && <SymbolDimensions label="选中点位尺寸" key={selectedGraphic.id} point={selectedGraphic}
          update={size => commitGraphicSize({ ...selectedGraphic, ...size }, '调整点位尺寸')}/>}
        </>}
        {(boundPoint || selectedGraphic) && <div className="graphic-rotation-controls">
          <span>{(boundPoint?.rotation ?? (selectedGraphic && ('material' in selectedGraphic
            ? selectedGraphic.material.rotation : selectedGraphic.rotation)) ?? 0)}°</span>
          <IconButton size="1" showLabel label="顺时针 90°" icon={ReloadIcon} onClick={() => {
            if (boundPoint) updateBoundPoint({ ...boundPoint, rotation: normalizeAngle((boundPoint.rotation ?? 0) + 90) }, '旋转点位', true)
            else if (selectedGraphic) commitGraphicRotation('material' in selectedGraphic
              ? { ...selectedGraphic, material: { ...selectedGraphic.material, rotation: normalizeAngle((selectedGraphic.material.rotation ?? 0) + 90) } }
              : { ...selectedGraphic, rotation: normalizeAngle((selectedGraphic.rotation ?? 0) + 90) })
          }}/>
        </div>}
        <p>{tool || activeMaterial ? '点击画布放置，按 Esc 结束。' : '选择图形或材料图，再点击画布放置。'}</p>
      </section>}
      {inspector === 'annotation' && <section className="panel-section annotation-panel">
        <h2>材料标注</h2>
        <div className="annotation-shape-options" role="group" aria-label="标注形状">
          {annotationShapes.map(([kind, label]) => <Button size="1" key={kind}
            aria-pressed={markMode && annotationShape === kind}
            onClick={() => {
              clearRegion()
              setAnnotationShape(kind)
              setCreationMode('annotation')
              setAnchor(undefined)
              select('')
            }}>{label}</Button>)}
        </div>
        <LabelLanguageSelect value={language} onChange={changeLanguage}/>
        {markMode && annotationShape === 'polygon' && regionDraft && <Button size="1"
          disabled={regionDraft.points.length < 3} onClick={closePolygon}>闭合区域</Button>}
        {anchor ? <form className="material-picker" onSubmit={event => { event.preventDefault(); placeLabel(confirmation) }}>
          <Input ref={materialInput} aria-label="搜索画布材料" value={query} placeholder="搜索或输入材料名称"
            onChange={event => { setReuse(undefined); setInput(event.target.value) }}
            onKeyDown={event => { if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault() }}/>
          {!reuse && matching.slice(0, 4).map(term => <Button type="button" key={term.text}
            onClick={() => placeLabel(term)}>{term.texts[language] || term.text}</Button>)}
          <div className="front-tools">
            <Button type="submit" className="primary" disabled={!query.trim()}>确认标注</Button>
            {!reuse && confirmation && query.trim() !== draftName && <Button type="button" onClick={() => placeLabel()}>使用输入文字</Button>}
            <IconButton label="取消本次标注" icon={Cross2Icon} onClick={() => { setAnchor(undefined); svg.current?.focus() }}/>
          </div>
          <p>按 Enter 确认，完成后可直接拖动标签。</p>
        </form> : markMode && <p>{annotationShape === 'point' ? '点击画布上的部件开始标注。'
          : annotationShape === 'polygon' ? '依次点击顶点。至少三点后，点击起点或按 Enter 闭合。' : '在画布上拖出要标注的区域。'}</p>}
        {selectedItem && 'text' in selectedItem && selectedItem.anchor && !anchor && textProperties}
        {(markMode || (selectedItem && 'text' in selectedItem && selectedItem.anchor)) && (() => {
          const existing = !anchor && selectedItem && 'text' in selectedItem && selectedItem.anchor ? selectedItem : undefined
          const region = anchor ? pendingArea : existing ? existing.area
            : annotationShape === 'point' ? undefined : { kind: annotationShape, points: [], ...areaStyle }
          const changeAreaStyle = (patch: Partial<typeof defaultAreaStyle>) => {
            setAreaStyle(previous => ({ ...previous, ...patch }))
            if (anchor && pendingArea) setPendingArea({ ...pendingArea, ...patch })
            else if (existing?.area) {
              const control = patch.transparency !== undefined ? '填充透明度' : patch.glowStrength !== undefined ? '发光程度' : undefined
              putObject({ ...existing, area: { ...existing.area, ...patch } },
                control ? '调整' + control : '调整区域样式', control)
            }
          }
          return <div className="annotation-area-options">
            <div className="annotation-line-row">
              <div className="annotation-line-style" role="group" aria-label="线型">
                {([false, true] as const).map(dashed => <Button key={String(dashed)} size="1"
                  aria-pressed={(existing ? Boolean(existing.dashed) : annotationDashed) === dashed}
                  onClick={() => {
                    setAnnotationDashed(dashed)
                    if (existing) putObject({ ...existing, dashed }, '调整标注线型')
                  }}>{dashed ? '虚线' : '实线'}</Button>)}
              </div>
              <label>线条颜色 <input type="color" value={existing ? existing.lineColor ?? defaultAnnotationLine : annotationLineColor}
              onChange={event => {
                const lineColor = event.currentTarget.value
                setAnnotationLineColor(lineColor)
                if (existing) putObject({ ...existing, lineColor }, '调整标注线色', 'annotation-color')
              }}/></label>
            </div>
            {region && <div className="annotation-region-style" role="group" aria-label="区域样式">
              {region.kind === 'polygon' && <DimensionField label="边框宽度（pt）" min={.5} max={12} precision={1}
                value={region.borderWidth ?? (existing ? defaultPolygonBorderWidth : polygonBorderWidth)}
                onCommit={borderWidth => {
                  rememberPolygonBorderWidth(borderWidth)
                  if (anchor && pendingArea) setPendingArea({ ...pendingArea, borderWidth })
                  else if (existing?.area) putObject({ ...existing, area: { ...existing.area, borderWidth } }, '调整多边形边框宽度', 'polygon-border')
                }}/>}
              <label>区域颜色 <input aria-label="填充颜色" type="color" value={region.color}
                onChange={event => changeAreaStyle({ color: event.currentTarget.value })}/></label>
              <label><input type="checkbox" checked={areaIsFilled(region)}
                onChange={event => changeAreaStyle({ filled: event.currentTarget.checked })}/> 填充闭合区域</label>
              {areaIsFilled(region) && <div className="annotation-transparency">
                <label htmlFor="annotation-transparency">填充透明度</label>
                <span aria-hidden="true">{areaTransparency(region)}%</span>
                <input id="annotation-transparency" type="range" min="0" max="100" step="1"
                  value={areaTransparency(region)} aria-valuetext={areaTransparency(region) + '%'}
                  onChange={event => changeAreaStyle({ transparency: event.currentTarget.valueAsNumber })}/>
              </div>}
              <label><input type="checkbox" checked={region.glow}
                onChange={event => changeAreaStyle({ glow: event.currentTarget.checked })}/> 阴影发散</label>
              {region.glow && <div className="annotation-transparency">
                <label htmlFor="annotation-glow-strength">发光程度</label>
                <span aria-hidden="true">{areaGlowStrength(region)}%</span>
                <input id="annotation-glow-strength" type="range" min="0" max="100" step="1"
                  value={areaGlowStrength(region)} aria-valuetext={areaGlowStrength(region) + '%'}
                  onChange={event => changeAreaStyle({ glowStrength: event.currentTarget.valueAsNumber })}/>
              </div>}
            </div>}
          </div>
        })()}
        {annotations.length > 0 && <div className="annotation-list-section">
          <h3>本页标注 <span className="annotation-count">{annotations.length}</span></h3>
          <ul ref={annotationList} className="annotation-list" aria-label="当前画布标注">
          {annotations.map((item, index) => <li key={item.id}><Button variant="ghost" aria-pressed={item.id === selected}
            onClick={() => { select(item.id); setAnchor(undefined); setCreationMode(undefined) }}>
            <span className="annotation-index" aria-hidden="true">{index + 1}</span>{canvasText(item, language)}
          </Button></li>)}
          </ul>
        </div>}
      </section>}
      {inspector === 'image' && image && <div className="image-properties panel-section" role="group" aria-label="选中图片属性">
        <div className="front-fields">
          {([['x', '横坐标'], ['y', '纵坐标'], ['w', '图片宽'], ['h', '图片高']] as const).map(([field, label]) =>
            <DimensionField key={image.id + field} label={label}
              min={field === 'w' || field === 'h' ? .001 : image.cover
                ? Math.min(0, field === 'x' ? slideWidth - image.w : slideHeight - image.h) : 0}
              max={image.cover && (field === 'x' || field === 'y') ? 0 : field === 'x' || field === 'w' ? slideWidth : slideHeight}
              value={image[field]} disabled={image.locked || (image.cover && (field === 'w' || field === 'h'))}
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
        <label className="image-trim-control" data-disabled={image.cover || !fillsCanvas(image) || undefined}>
          <input type="checkbox" checked={trimImage?.id === image.id} disabled={image.cover || !fillsCanvas(image)}
            onChange={event => updatePage({ ...page, trimToImageId: event.currentTarget.checked ? image.id : undefined },
              event.currentTarget.checked ? '消除空白画布' : '恢复空白画布')}/>
          <span>消除空白画布{!image.cover && !fillsCanvas(image) && <small>铺满画布后可用</small>}</span>
        </label>
        <label className="image-trim-control" data-disabled={image.locked || (!image.cover && !fillsCanvas(image)) || undefined}>
          <input type="checkbox" checked={Boolean(image.cover)} disabled={image.locked || (!image.cover && !fillsCanvas(image))}
            onChange={event => fitImageToCanvas(image, event.currentTarget.checked)}/>
          <span>完全填充画布{image.cover && !image.locked && <small>拖动图片调整显示范围</small>}</span>
        </label>
        {image.grid && <div className="front-fields">
          {([['width', '展位宽度（米）'], ['depth', '展位进深（米）'], ['step', '格距（米）']] as const).map(([field, label]) =>
            <label key={field}>{label}<input type="number" min=".1" step=".1" value={image.grid![field]} onChange={event => {
              const value = event.target.valueAsNumber
              if (Number.isFinite(value) && value >= .1) put({ ...image, grid: { ...image.grid!, [field]: value } }, '调整' + label, 'grid-' + field)
            }}/></label>)}
          <label className="grid-color-control">网格颜色
            <input type="color" value={image.grid.color ?? defaultGridColor}
              onChange={event => {
                if (image.grid) put({ ...image, grid: { ...image.grid, color: event.currentTarget.value } }, '调整网格颜色', 'grid-color')
              }}/>
          </label>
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
      <div className="stage-bed" data-mode={markMode || anchor ? 'mark' : textMode ? 'text' : tool || activeMaterial || activeTemplateLight ? 'place' : undefined} data-file-hover={fileOverCanvas || undefined} data-lock-feedback={Boolean(lockFeedback) || undefined}>
        <div role="status" className="canvas-lock-status">
          {lockFeedback > 0 && <div className="canvas-lock-feedback">
            <LockClosedIcon aria-hidden="true"/> 图片已固定，解锁后可拖动
          </div>}
        </div>
        {fileOverCanvas && <div className="drop-feedback">松开以插入图片</div>}
      <svg ref={svg} tabIndex={0} viewBox={`0 0 ${slideWidth} ${slideHeight}`} className="front-slide" style={canvasClip ? { clipPath: canvasClip } : undefined}
        data-image-dragging={Boolean(preview && drag.current && !drag.current.resize) || undefined}
        aria-label="PPT 页面画布"
        onPointerDown={event => {
          if (event.button !== 0) return
          svg.current?.focus()
          const point = coordinate(event.clientX, event.clientY)
          if (point.x < 0 || point.x > slideWidth || point.y < 0 || point.y > slideHeight) return
          if (inspector === 'template') { if (!activeTemplateLight) select(''); return }
          if (textMode) { insertTextAt(point); return }
          if (markMode) {
            if (annotationShape === 'point') startLabel(point)
            else beginRegion(event, point)
            return
          }
          if (activeMaterial) placeMaterial(point, activeMaterial)
          else if (tool) addObject(point.x, point.y, { type: tool, ...toolSize })
          else { select(''); setAnchor(undefined); if (inspector !== 'gallery') setInspector(undefined) }
        }}
        onPointerMove={event => {
          if (regionDraft) {
            setRegionCursor(constrainRegionPoint(coordinate(event.clientX, event.clientY), regionDraft.image))
            return
          }
          if (boundDrag.current) {
            const { image, index, x, y, resize, rotate } = boundDrag.current
            const position = coordinate(event.clientX, event.clientY)
            const point = image.devices[index]
            if (rotate) {
              const center = { x: image.x + point.x * image.w, y: image.y + point.y * image.h }
              const rotation = nextRotation(center, { x, y }, position, point.rotation)
              setPreview(rotation === (point.rotation ?? 0) ? undefined : { ...image,
                devices: image.devices.map((item, at) => at === index ? { ...point, rotation } : item),
              })
              return
            }
            if (resize) {
              const originalSize = { w: point.w ?? defaultDeviceSize.w, h: point.h ?? defaultDeviceSize.h, rotation: point.rotation }
              const size = resizeGraphic(originalSize, { x: position.x - x, y: position.y - y },
                { x: image.x + point.x * image.w, y: image.y + point.y * image.h }, annotationBounds, true)
              setPreview(size.w === originalSize.w ? undefined : { ...image,
                devices: image.devices.map((item, at) => at === index ? { ...point, ...size } : item),
              })
              return
            }
            const clamp = (value: number) => Math.min(1, Math.max(0, value))
            const devices = image.devices.map((item, at) => at === index ? { ...point,
              x: clamp(point.x + (position.x - x) / image.w),
              y: clamp(point.y + (position.y - y) / image.h),
            } : item)
            setPreview({ ...image, devices })
            return
          }
          if (objectDrag.current) {
            const { item, x, y, moveAnchor, moveArea, polygonEdit, resizeGraphic: resizingGraphic, rotateGraphic, fontHandle, widthHandle } = objectDrag.current
            const point = coordinate(event.clientX, event.clientY)
            if (rotateGraphic && !('text' in item)) {
              const material = 'material' in item ? item.material : undefined
              const center = material ? { x: item.x + material.w / 2, y: item.y + material.h / 2 } : item
              const initial = 'type' in item ? item.rotation : item.material.rotation
              const rotation = nextRotation(center, { x, y }, point, initial)
              setObjectPreview(rotation === (initial ?? 0) ? undefined : 'material' in item
                ? { ...item, material: { ...item.material, rotation } } : { ...item, rotation })
              return
            }
            if (resizingGraphic && !('text' in item)) {
              const material = 'material' in item ? item.material : undefined
              const originalSize = 'type' in item
                ? { w: item.w ?? defaultDeviceSize.w, h: item.h ?? defaultDeviceSize.h, rotation: item.rotation } : item.material
              const size = resizeGraphic(originalSize, { x: point.x - x, y: point.y - y }, item, annotationBounds, !material)
              setObjectPreview(size.w === originalSize.w ? undefined : 'material' in item
                ? { ...item, material: { ...item.material, ...size } } : { ...item, ...size })
              return
            }
            if (widthHandle && 'text' in item) {
              const delta = point.x - x
              if (Math.abs(delta) < .015) { setObjectPreview(undefined); return }
              const right = item.x + widthHandle.width
              const left = widthHandle.side === 'left' ? Math.max(0, Math.min(right - .15, item.x + delta)) : item.x
              const edge = widthHandle.side === 'right' ? Math.min(slideWidth, Math.max(left + .15, right + delta)) : right
              setObjectPreview({ ...item, x: left, textWidth: edge - left })
              return
            }
            if (fontHandle && 'text' in item) {
              const { w, h } = fontHandle
              const delta = ((point.x - x) * w + (point.y - y) * h) / (w * w + h * h)
              const font = Math.max(8, Math.min(96, Math.round(item.font * (1 + delta))))
              setObjectPreview(font === item.font ? undefined : { ...item, font })
              return
            }
            if (polygonEdit !== undefined && 'text' in item && item.area?.kind === 'polygon' && item.anchor) {
              const points = item.area.points.map(vertex => resolveAnchor(vertex, page.images))
              const bounds = areaBounds(points)
              const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }
              const rotation = polygonEdit === 'rotate' ? nextRotation(center, { x, y }, point) : 0
              const transform = (vertex: CanvasAnchor, position: CanvasAnchor) => {
                const source = page.images.find(image => image.id === vertex.imageId)
                return source ? { imageId: source.id, x: (position.x - source.x) / source.w, y: (position.y - source.y) / source.h }
                  : position
              }
              const rotated = (position: CanvasAnchor) => {
                const offset = rotateOffset(position.x - center.x, position.y - center.y, rotation)
                return { x: center.x + offset.x, y: center.y + offset.y }
              }
              const vertex = typeof polygonEdit === 'number' ? points[polygonEdit] : undefined
              const adjusted = vertex && constrainRegionPoint({ x: vertex.x + point.x - x, y: vertex.y + point.y - y })
              if (!rotation && (!vertex || !adjusted || Math.hypot(adjusted.x - vertex.x, adjusted.y - vertex.y) < .005)) {
                setObjectPreview(undefined)
                return
              }
              setObjectPreview({ ...item,
                anchor: rotation ? transform(item.anchor, rotated(resolveAnchor(item.anchor, page.images))) : item.anchor,
                area: { ...item.area, points: item.area.points.map((original, index) => rotation
                  ? transform(original, rotated(points[index]))
                  : index === polygonEdit && adjusted ? transform(original, adjusted) : original) },
              })
              return
            }
            if (moveArea && 'text' in item && item.area && item.anchor) {
              const bounds = areaBounds(item.area.points.map(vertex => resolveAnchor(vertex, page.images)))
              const limit = (delta: number, min: number, max: number) =>
                min <= max ? Math.max(min, Math.min(max, delta)) : 0
              const dx = limit(point.x - x, annotationBounds.x - bounds.x,
                annotationBounds.x + annotationBounds.w - bounds.x - bounds.w)
              const dy = limit(point.y - y, annotationBounds.y - bounds.y,
                annotationBounds.y + annotationBounds.h - bounds.y - bounds.h)
              if (Math.hypot(dx, dy) < .015) { setObjectPreview(undefined); return }
              const translate = (vertex: CanvasAnchor) => {
                const image = vertex.imageId && page.images.find(candidate => candidate.id === vertex.imageId)
                return image ? { ...vertex, x: vertex.x + dx / image.w, y: vertex.y + dy / image.h }
                  : { x: vertex.x + dx, y: vertex.y + dy }
              }
              setObjectPreview({ ...item, anchor: translate(item.anchor),
                area: { ...item.area, points: item.area.points.map(translate) } })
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
            const { w, h } = 'material' in item ? item.material : { w: 'text' in item ? item.textWidth ?? .15 : .15, h: .15 }
            setObjectPreview({ ...item, x: Math.max(item.templateLightId ? templateImageFrame.x : 0, Math.min(slideWidth - w, item.x + point.x - x)),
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
          const nextX = image.x + point.x - x
          const nextY = image.y + point.y - y
          const clamp = (value: number, spare: number) => image.cover
            ? Math.min(0, Math.max(Math.min(0, spare), value))
            : Math.max(0, Math.min(spare, value))
          setPreview({ ...image, x: clamp(nextX, slideWidth - image.w), y: clamp(nextY, slideHeight - image.h) })
        }}
        onPointerUp={event => {
          if (rectanglePointer.current === event.pointerId && regionDraft && (annotationShape === 'rectangle' || annotationShape === 'rounded')) {
            const end = constrainRegionPoint(coordinate(event.clientX, event.clientY), regionDraft.image)
            clearRegion()
            acceptRegion(annotationShape, [regionDraft.points[0], end], regionDraft.image)
            return
          }
          if (preview) {
            const gesture = boundDrag.current
            put(preview, gesture ? (gesture.rotate ? '旋转点位' : gesture.resize ? '缩放点位' : '移动点位') : drag.current?.resize ? '缩放图片' : '移动图片')
            if (gesture?.rotate) {
              const point = preview.devices[gesture.index]
              saveDeviceSize(point.type, { rotation: point.rotation })
            } else if (gesture?.resize) rememberPointSize(preview.devices[gesture.index])
          } else if (markMode && drag.current?.click) {
            const { image, x, y } = drag.current
            startLabel({ imageId: image.id, x: (x - image.x) / image.w, y: (y - image.y) / image.h })
          }
          if (objectPreview) {
            const gesture = objectDrag.current
            if (gesture?.fontHandle && 'text' in objectPreview) changeTextStyle(objectPreview, {}, '调整字号')
            else if (gesture?.rotateGraphic) commitGraphicRotation(objectPreview)
            else if (gesture?.resizeGraphic) commitGraphicSize(objectPreview, '缩放材料图形')
            else putObject(objectPreview, gesture?.widthHandle ? '调整文本框宽度' : gesture?.polygonEdit !== undefined ? (gesture.polygonEdit === 'rotate' ? '旋转多边形' : '调整多边形顶点') : gesture?.moveArea ? '移动标注区域' : gesture?.moveAnchor ? '移动标注起点' : '移动对象')
          }
          drag.current = null; objectDrag.current = null; boundDrag.current = null
          setPreview(undefined); setObjectPreview(undefined)
        }}
        onPointerCancel={() => { clearRegion(); drag.current = null; objectDrag.current = null; boundDrag.current = null; setPreview(undefined); setObjectPreview(undefined) }}>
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
            if (activeTemplateLight) { placeTemplateLight(point); return }
            if (inspector === 'template') { select(''); return }
            if (textMode) { insertTextAt(point); return }
            if (markMode && annotationShape !== 'point') { beginRegion(event, point, item); return }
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
                  <line y2={item.h} stroke={item.grid?.color ?? defaultGridColor} strokeWidth=".015"/>
                  <text y="-.07" textAnchor="middle" fontSize=".12">{Number(value.toFixed(2))} m</text>
                </g>)}
                {gridLines(depth, step).map(value => <g key={value} transform={`translate(0 ${value / depth * item.h})`}>
                  <line x2={item.w} stroke={item.grid?.color ?? defaultGridColor} strokeWidth=".015"/>
                  <text x="-.05" textAnchor="end" fontSize=".12">{Number(value.toFixed(2))} m</text>
                </g>)}
              </>
            })()}
            {item.devices.map((point, index) => {
              const visual = rotatedSize(point.w ?? defaultDeviceSize.w, point.h ?? defaultDeviceSize.h, point.rotation ?? 0)
              return <g key={index} aria-label={point.type} className="placed-device"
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
              <g className="graphic-rotation" transform={`rotate(${point.rotation ?? 0})`}>
                <DeviceSymbol type={point.type} w={point.w} h={point.h}
                  selected={boundSelection?.imageId === item.id && boundSelection.index === index}/>
              </g>
              {boundSelection?.imageId === item.id && boundSelection.index === index &&
                <GraphicRotateHandle x={-visual.w / 2} y={-visual.h / 2 - .19} onPointerDown={event => {
                  const start = startGraphicGesture(event)
                  if (start) boundDrag.current = { image: item, index, x: start.x, y: start.y, rotate: true }
                }}/>}
              {boundSelection?.imageId === item.id && boundSelection.index === index &&
                <GraphicResizeHandle x={visual.w / 2} y={visual.h / 2}
                  label="缩放点位" onPointerDown={event => {
                    const start = startGraphicGesture(event)
                    if (start) boundDrag.current = { image: item, index, x: start.x, y: start.y, resize: true }
                  }}/>}
              {boundSelection?.imageId === item.id && boundSelection.index === index &&
                deleteControl({ x: item.x + point.x * item.w, y: item.y + point.y * item.h },
                  visual.w / 2 - .06, -visual.h / 2 - .29,
                  '删除图形', activateGraphicDeletion)}
              </g>
            })}
            {item.id === selected && <rect width={item.w} height={item.h} fill="none" stroke="#bf1c13" strokeWidth=".024" pointerEvents="none"/>}
            {item.id === selected && !item.locked && !item.cover && !tool && !activeMaterial && <rect aria-label="缩放图片" x={item.w - .09} y={item.h - .09} width=".18" height=".18"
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
        {page.template && <g pointerEvents="none" aria-label="展位模板内容">
          <rect x="0" y="0" width="5.65" height={slideHeight} fill="#fff"/>
          {!page.images.length && <g>
            <rect {...{ x: templateImageFrame.x, y: templateImageFrame.y, width: templateImageFrame.w, height: templateImageFrame.h }}
              fill="none" stroke="#ddd6d1" strokeWidth=".018" strokeDasharray=".10 .07"/>
            <text x={templateImageFrame.x + templateImageFrame.w / 2} y="3.7" textAnchor="middle"
              fill="#6d6662" fontSize=".21">导入展位图片</text>
          </g>}
          {templateLayout(page).map((row, index) => <g key={index}>
            {row.light && <image href={templateLightGraphic(row.light, gallery).data}
              x={templateLightIconX} y={row.y} width=".22" height={row.h * .88} preserveAspectRatio="xMidYMid meet"/>}
            {row.bullet && <text className="template-list-bullet" aria-hidden="true" x={templateBulletX}
              y={row.y + row.font / 72} fontFamily="Arial, sans-serif" fontSize={row.font / 72} fill={'#' + row.color}>•</text>}
            <text x={row.x} y={row.y + row.font / 72} fontFamily="Arial, sans-serif" fontSize={row.font / 72} fill={'#' + row.color}>{row.text}</text>
          </g>)}
        </g>}
        {annotations.map(original => {
          const item = objectPreview?.id === original.id && 'text' in objectPreview ? objectPreview : original
          return item.area && <g key={item.id} aria-label="标注区域"
            data-selected-area={selected === item.id || undefined}
            data-dragging-area={objectDrag.current?.moveArea && objectPreview?.id === item.id || undefined}
            onPointerDown={event => {
              if (event.button !== 0) return
              event.stopPropagation()
              select(item.id)
              setInspector('annotation')
              setAnchor(undefined)
              svg.current?.focus({ preventScroll: true })
              const point = coordinate(event.clientX, event.clientY)
              svg.current?.setPointerCapture(event.pointerId)
              objectDrag.current = { item, x: point.x, y: point.y, moveArea: true }
            }}>
            <AnnotationAreaShape area={item.area} dashed={item.dashed}
              images={preview ? page.images.map(image => image.id === preview.id ? preview : image) : page.images}
              interactive={!markMode && !textMode && !tool && !activeMaterial}/>
          </g>
        })}
        {anchor && pendingArea && <AnnotationAreaShape area={pendingArea} dashed={annotationDashed} images={page.images}/>}
        {regionDraft && regionCursor && annotationShape !== 'point' && (annotationShape === 'polygon'
          ? <g className="annotation-region-preview" pointerEvents="none">
            <polyline points={[...regionDraft.points, regionCursor].map(point => `${point.x},${point.y}`).join(' ')}
              fill="none" stroke={areaStyle.color} strokeWidth={polygonBorderWidth / 72} strokeDasharray=".08 .04"/>
            {regionDraft.points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r={index ? .05 : .085}
              fill={index ? areaStyle.color : '#fff'} stroke={areaStyle.color} strokeWidth=".025"/>)}
          </g>
          : <AnnotationAreaShape area={{ kind: annotationShape, points: [regionDraft.points[0], regionCursor], ...areaStyle }} dashed={annotationDashed} images={[]}/>)}
        {page.items?.map(original => {
          const item = objectPreview?.id === original.id ? objectPreview : original
          const text = 'text' in item ? canvasText(item, language) : ''
          const currentImages = preview ? page.images.map(image => image.id === preview.id ? preview : image) : page.images
          const materialAnchor = 'text' in item && item.anchor && resolveAnchor(item.anchor, currentImages)
          const box = 'text' in item ? canvasLabelBox(text, item.font) : undefined
          const textLines = 'text' in item ? textParagraphs(text, item).flatMap(paragraph =>
            paragraph.lines.map((line, index) => ({ line, indent: paragraph.indent, marker: index ? '' : paragraph.marker }))) : []
          const fontFace = 'text' in item && textFontFamily(item)
          const lineHeight = 'text' in item ? item.lineHeight ?? defaultTextLineHeight : defaultTextLineHeight
          const textHandle = selected === item.id && 'text' in item && !item.anchor ? {
            w: item.textWidth ?? Math.min(slideWidth - item.x, Math.max(...textLines.map(({ line, indent }) => indent + canvasLabelBox(line, item.font).w + Math.max(0, [...line].length - 1) * (item.letterSpacing ?? 0) / 72))),
            h: item.font / 72 * (lineHeight * Math.max(0, textLines.length - 1) + defaultTextLineHeight + .12),
          } : undefined
          const graphic = 'text' in item ? undefined : 'material' in item ? item.material : {
            w: item.w ?? defaultDeviceSize.w, h: item.h ?? defaultDeviceSize.h, rotation: item.rotation,
          }
          const visualSize = graphic && rotatedSize(graphic.w, graphic.h, graphic.rotation ?? 0)
          const center = 'material' in item ? { x: item.material.w / 2, y: item.material.h / 2 } : { x: 0, y: 0 }
          const deleteWidth = textHandle?.w ?? (selected === item.id && materialAnchor && !anchor ? box?.w : undefined)
          const deleteLabel = materialAnchor ? '删除标注' : '删除文字'
          const leader = 'text' in item && materialAnchor && box &&
            annotationLeader(materialAnchor, { ...box, x: item.x, y: item.y }, item.area, currentImages)
          const labelEnd = leader && { x: leader.end.x - item.x, y: leader.end.y - item.y }
          return <g key={item.id} transform={`translate(${item.x} ${item.y})`} style={{ cursor: 'move' }}
            pointerEvents={markMode && annotationShape !== 'point' && materialAnchor ? 'none' : undefined}
            data-selected-annotation={Boolean(materialAnchor && selected === item.id) || undefined}
            aria-label={'text' in item ? text : 'material' in item ? item.material.name : item.type}
            onPointerDown={event => {
              if (event.button !== 0) return
              event.stopPropagation()
              select(item.id)
              if ('type' in item || 'material' in item) {
                setInspector(item.templateLightId && page.template ? 'template' : 'gallery')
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
            {'text' in item && leader && box && labelEnd && <>
              <AnnotationArrow start={{ x: leader.start.x - item.x, y: leader.start.y - item.y }} end={labelEnd}
                color={item.lineColor ?? defaultAnnotationLine} dashed={item.dashed}/>
              <rect width={box.w} height={box.h} className="annotation-label-box" fill="white" stroke="#cf292f" strokeWidth=".018"/>
            </>}
            {'text' in item ? <text fontSize={item.font / 72} fill={item.color} fontWeight={textWeight(item)}
              fontFamily={fontFace || undefined} letterSpacing={item.letterSpacing === undefined ? undefined : item.letterSpacing / 72}>
              {textLines.map(({ line, indent, marker }, index) => {
                const y = (item.anchor ? .09 : 0) + item.font / 72 * (.85 + index * lineHeight)
                return marker ? <tspan key={index}>
                  <tspan x={0} y={y}>{marker}</tspan><tspan x={indent} y={y}>{line || ' '}</tspan>
                </tspan> : <tspan key={index} x={item.anchor ? .12 : indent} y={y}>{line || ' '}</tspan>
              })}
            </text> : graphic && <g className="graphic-rotation"
              transform={`rotate(${graphic.rotation ?? 0} ${center.x} ${center.y})`}>
              {'material' in item ? <>
                <image href={item.material.data} width={item.material.w} height={item.material.h} preserveAspectRatio="none"/>
                {selected === item.id && <rect width={item.material.w} height={item.material.h}
                  fill="none" stroke="#bf1c13" strokeWidth=".024" pointerEvents="none"/>}
              </> : <DeviceSymbol type={item.type} w={item.w} h={item.h} selected={selected === item.id}/>}
            </g>}
            {selected === item.id && visualSize && <>
              <GraphicRotateHandle x={center.x - visualSize.w / 2} y={center.y - visualSize.h / 2 - .19}
                onPointerDown={event => {
                  const start = startGraphicGesture(event)
                  if (start) objectDrag.current = { item, x: start.x, y: start.y, rotateGraphic: true }
                }}/>
              <GraphicResizeHandle x={center.x + visualSize.w / 2} y={center.y + visualSize.h / 2}
                label={'material' in item ? '缩放材料图' : '缩放点位'} onPointerDown={event => {
                  const start = startGraphicGesture(event)
                  if (start) objectDrag.current = { item, x: start.x, y: start.y, resizeGraphic: true }
                }}/>
              {deleteControl(item, center.x + visualSize.w / 2 - .10,
                center.y - visualSize.h / 2 - .29, '删除图形', activateGraphicDeletion)}
            </>}
            {deleteWidth !== undefined && deleteControl(item, deleteWidth - .12, -.29, deleteLabel,
              keyboard => removeText(item.id, keyboard))}
            {textHandle && <>
              <rect className="text-selection-outline" x="-.04" y="-.04" width={textHandle.w + .04} height={textHandle.h + .04}/>
              {(['left', 'right'] as const).map(side => <rect key={side}
                className="text-width-handle" aria-label={side === 'left' ? '拖动左边调整宽度' : '拖动右边调整宽度'}
                x={(side === 'left' ? 0 : textHandle.w) - .055} y={Math.max(0, textHandle.h / 2 - .12)}
                width=".11" height=".24" rx=".025"
                onPointerDown={event => {
                  if (event.button !== 0) return
                  event.stopPropagation()
                  svg.current?.focus()
                  const point = coordinate(event.clientX, event.clientY)
                  svg.current!.setPointerCapture(event.pointerId)
                  objectDrag.current = { item, x: point.x, y: point.y, widthHandle: { side, width: textHandle.w } }
                }}>
                <title>拖动调整文本框宽度</title>
              </rect>)}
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
            {!markMode && selected === item.id && materialAnchor && labelEnd && <>
              {'text' in item && !item.area && <circle className="annotation-handle" aria-label="拖动标注起点" cx={materialAnchor.x - item.x}
                cy={materialAnchor.y - item.y} r=".085" onPointerDown={event => dragEndpoint(event, item, true)}>
                <title>拖动标注起点</title>
              </circle>}
              <circle className="annotation-handle" aria-label="拖动标注终点" cx={labelEnd.x}
                cy={labelEnd.y} r=".085" onPointerDown={event => dragEndpoint(event, item, false)}>
                <title>拖动标注终点与文字框</title>
              </circle>
            </>}
          </g>
        })}
        {!markMode && !textMode && !tool && !activeMaterial && (() => {
          const item = objectPreview?.id === selected ? objectPreview : selectedItem
          if (!item || !('text' in item) || item.area?.kind !== 'polygon') return
          const points = item.area.points.map(vertex => resolveAnchor(vertex, page.images))
          const bounds = areaBounds(points)
          const startEdit = (event: PointerEvent<SVGCircleElement>, polygonEdit: number | 'rotate') => {
            const start = startGraphicGesture(event)
            if (start) objectDrag.current = { item, x: start.x, y: start.y, polygonEdit }
          }
          const rotateX = bounds.x + bounds.w / 2
          const rotateY = bounds.y - .33 >= annotationBounds.y + .12
            ? bounds.y - .33 : Math.min(annotationBounds.y + annotationBounds.h - .13, bounds.y + bounds.h + .33)
          return <g aria-label="多边形编辑手柄">
            <GraphicRotateHandle x={Math.max(annotationBounds.x + .13, Math.min(annotationBounds.x + annotationBounds.w - .13, rotateX))}
              y={rotateY} onPointerDown={event => startEdit(event, 'rotate')}/>
            {points.map((vertex, index) => <circle key={index} cx={vertex.x} cy={vertex.y} r=".075"
              className="polygon-vertex-handle" aria-label={`拖动顶点 ${index + 1}`}
              onPointerDown={event => startEdit(event, index)}/>)}
          </g>
        })()}
        {draftLeader && draftBox && <g className="draft-annotation" aria-label="标注预览" pointerEvents="none">
          <AnnotationArrow {...draftLeader} color={annotationLineColor} dashed={annotationDashed}/>
          <rect x={draftBox.x} y={draftBox.y} width={draftBox.w} height={draftBox.h}
            fill="#fff" stroke="#cf292f" strokeWidth=".018" strokeDasharray=".05 .03"/>
          <text x={draftBox.x + .12} y={draftBox.y + .28} fontSize={16 / 72} fill="#202731">{draftName}</text>
        </g>}
        {kind === 'overview' && configuration(front).map((row, index) => <text key={index} x=".45" y={1.8 + index * .32} fontSize=".18">{row.name}　{row.quantity}</text>)}
      </svg>
      </div>
      <div className="stage-status">
        <span>{activeTemplateLight ? '点击右侧图片放置 ' + activeTemplateLight.name : anchor ? '请选择或输入材料' : markMode ? '材料标注模式' : textMode ? '插入文字模式' : tool ? tool + '放置模式' : activeMaterial ? '材料图放置模式' : '16:9 宽屏画布'}</span>
        <span className="canvas-status" role="status" title={status} data-saved={status.includes('已保存到此浏览器') || undefined}>{status}</span>
      </div>
    </div>
  </div>
}
