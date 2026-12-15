import { templateBulletX, templateLightIconX, templateLayout, templateLightGraphic } from './booth-template'
import { galleryWithBuiltIns } from './gallery-materials'
import { rotateOffset } from './graphic-rotation'
import { annotationLeader, areaBorderWidth, areaGlowStrength, areaIsFilled, areaTransparency, defaultAnnotationLine, roundedAreaRadius } from './annotation-geometry'
import { pptTextFace, textBoxLines, textFontFamily, textParagraphs, textWeight } from './text-layout'
import type { LabelLanguage } from './ppt'
import PptxGenJS from 'pptxgenjs'
import { bulbCenterY, bulbRadius, deviceSymbols, symbolRadius } from './device-symbols'
import { areaBounds, canvasLabelBox, canvasText, configuration, defaultDeviceSize, defaultGridColor, defaultTextLineHeight, gridLines, resolveAnchor, slideHeight, slideWidth, type Device, type Front, type LayoutCanvas } from './deck'

export async function createFront(title: string, front: Front, layouts: LayoutCanvas[], language: LabelLanguage) {
  const ppt = new PptxGenJS()
  ppt.defineLayout({ name: 'Booth', width: slideWidth, height: slideHeight })
  ppt.layout = 'Booth'
  ppt.title = title
  ppt.theme = { headFontFace: 'Arial', bodyFontFace: 'Arial' }
  const addDevice = (slide: ReturnType<typeof ppt.addSlide>, point: Pick<Device, 'type' | 'w' | 'h' | 'rotation'>, x: number, y: number) => {
    const symbol = deviceSymbols[point.type]
    const scaleX = (point.w ?? defaultDeviceSize.w) / defaultDeviceSize.w
    const scaleY = (point.h ?? defaultDeviceSize.h) / defaultDeviceSize.h
    const line = { color: symbol.color, width: .95 * Math.min(scaleX, scaleY) }
    const rotate = point.rotation ?? 0
    slide.addShape(symbol.outline, {
      x: x - symbolRadius * scaleX, y: y - symbolRadius * scaleY, w: 2 * symbolRadius * scaleX, h: 2 * symbolRadius * scaleY,
      fill: { color: 'FFFFFF' }, line, rotate,
    })
    if (symbol.bulb) {
      const center = rotateOffset(0, bulbCenterY * scaleY, rotate)
      slide.addShape(ppt.ShapeType.ellipse, {
        x: x + center.x - bulbRadius * scaleX, y: y + center.y - bulbRadius * scaleY,
        w: 2 * bulbRadius * scaleX, h: 2 * bulbRadius * scaleY, line, rotate,
      })
    }
    for (const [x1, y1, x2, y2] of symbol.lines) {
      const start = rotateOffset(x1 * scaleX, y1 * scaleY, rotate)
      const end = rotateOffset(x2 * scaleX, y2 * scaleY, rotate)
      slide.addShape(ppt.ShapeType.line, {
        x: x + Math.min(start.x, end.x), y: y + Math.min(start.y, end.y),
        w: Math.abs(end.x - start.x), h: Math.abs(end.y - start.y),
        flipH: start.x > end.x, flipV: start.y > end.y, line,
      })
    }
  }

  for (const { page, legacy: key, name } of layouts) {
    const slide = ppt.addSlide()
    if (page.background) slide.background = { color: page.background.slice(1) }
    if (key) {
      slide.addText(name, { x: .45, y: .22, w: 12.4, h: .54, fontSize: 25, bold: true, color: '202731', margin: 0 })
      slide.addText([title, ...(key === 'overview' ? [front.event, front.booth, front.size] : [])].filter(Boolean).join('  ·  '),
        { x: .45, y: .83, w: 12.4, h: .35, fontSize: 13, color: '596675', margin: 0 })
    }
    for (const image of page.images) {
      const { data, x, y, w, h, grid } = image
      slide.addImage({ data, x, y, w, h })
      if (grid) {
        for (const value of gridLines(grid.width, grid.step)) {
          const at = x + w * value / grid.width
          slide.addShape(ppt.ShapeType.line, { x: at, y, w: 0, h, line: { color: (grid.color ?? defaultGridColor).slice(1).toUpperCase(), width: .7 } })
          slide.addText(value.toFixed(2).replace(/\.?0+$/, '') + ' m', { x: at - .25, y: y - .22, w: .5, h: .2, margin: 0, align: 'center', fontSize: 8 })
        }
        for (const value of gridLines(grid.depth, grid.step)) {
          const at = y + h * value / grid.depth
          slide.addShape(ppt.ShapeType.line, { x, y: at, w, h: 0, line: { color: (grid.color ?? defaultGridColor).slice(1).toUpperCase(), width: .7 } })
          slide.addText(value.toFixed(2).replace(/\.?0+$/, '') + ' m', { x: x - .52, y: at - .1, w: .49, h: .2, margin: 0, align: 'right', fontSize: 8 })
        }
      }
      for (const point of image.devices) addDevice(slide, point, x + w * point.x, y + h * point.y)
    }
    if (page.template) {
      const gallery = galleryWithBuiltIns([])
      slide.addShape(ppt.ShapeType.rect, { x: 0, y: 0, w: 5.65, h: slideHeight,
        fill: { color: 'FFFFFF' }, line: { transparency: 100 } })
      for (const row of templateLayout(page)) {
        if (row.light) slide.addImage({ data: templateLightGraphic(row.light, gallery).data,
          x: templateLightIconX, y: row.y, w: .22, h: row.h * .88 })
        if (row.text) slide.addText(row.text, { x: row.bullet ? templateBulletX : row.x, y: row.y,
          w: row.w + (row.bullet ? row.x - templateBulletX : 0), h: row.h,
          ...(row.bullet ? { bullet: { characterCode: '2022', indent: (row.x - templateBulletX) * 72 } } : {}),
          margin: 0, fontSize: row.font, color: row.color, valign: 'middle', wrap: false })
      }
    }
    for (const item of page.items ?? []) {
      if (!('text' in item) || !item.area) continue
      const { kind, color } = item.area
      const glow = item.area.glow ? areaGlowStrength(item.area) / 60 : 0
      const points = item.area.points.map(point => resolveAnchor(point, page.images))
      const bounds = areaBounds(points)
      const hex = color.slice(1).toUpperCase()
      const options: PptxGenJS.ShapeProps = {
        ...bounds,
        line: { color: hex, width: areaBorderWidth(item.area), dashType: item.dashed ? 'dash' : 'solid' },
        ...(glow > 0 ? { shadow: { type: 'outer', color: hex, blur: 9 * glow, offset: .01, opacity: Math.min(.95, .8 * glow) } } : {}),
        ...(areaIsFilled(item.area) ? { fill: { color: hex, transparency: areaTransparency(item.area) } } : {}),
      }
      if (kind === 'polygon') {
        // PptxGenJS supports custom geometry at runtime but omits it from its shape types.
        slide.addShape('custGeom' as PptxGenJS.SHAPE_NAME, {
          ...options,
          points: [...points.map(point => ({ x: point.x - bounds.x, y: point.y - bounds.y })), { close: true }],
        })
      } else {
        slide.addShape(kind === 'rounded' ? ppt.ShapeType.roundRect : ppt.ShapeType.rect, {
          ...options, ...(kind === 'rounded' ? { rectRadius: roundedAreaRadius(bounds.w, bounds.h) } : {}),
        })
      }
    }
    for (const item of page.items ?? []) {
      if ('text' in item) {
        const text = canvasText(item, language)
        if (item.fontFamily === 'Noto Sans SC') {
          await document.fonts.load(`${textWeight(item)} ${item.font}px ${textFontFamily(item)}`, text)
        }
        const box = canvasLabelBox(text, item.font)
        if (item.anchor) {
          const { start: anchor, end: { x, y } } = annotationLeader(resolveAnchor(item.anchor, page.images),
            { ...box, x: item.x, y: item.y }, item.area, page.images)
          slide.addShape(ppt.ShapeType.line, {
            x: Math.min(anchor.x, x), y: Math.min(anchor.y, y),
            w: Math.abs(x - anchor.x), h: Math.abs(y - anchor.y),
            flipH: anchor.x > x, flipV: anchor.y > y,
            line: { color: (item.lineColor ?? defaultAnnotationLine).slice(1).toUpperCase(),
              width: 1.3, endArrowType: 'triangle', dashType: item.dashed ? 'dash' : 'solid' },
          })
        }
        const paragraphs = item.list ? textParagraphs(text, item) : undefined
        const content: string | PptxGenJS.TextProps[] = paragraphs
          ? paragraphs.flatMap(({ list, indent, lines }, index) => lines.map((line, lineIndex) => ({
              text: line || ' ',
              options: {
                softBreakBefore: lineIndex > 0,
                breakLine: lineIndex === lines.length - 1 && index < paragraphs.length - 1,
                bullet: lineIndex > 0 || !list ? false : list === 'ordered'
                  ? { type: 'number', indent: indent * 72 }
                  : { characterCode: '2022', indent: indent * 72 },
              },
            })))
          : item.textWidth === undefined ? text : textBoxLines(text, item, item.textWidth).join('\n')
        slide.addText(content, { x: item.x, y: item.y,
          w: item.anchor ? box.w : item.textWidth ?? Math.max(.2, slideWidth - item.x - .1),
          h: item.anchor ? box.h : Math.max(.2, slideHeight - item.y),
          valign: item.anchor ? 'middle' : 'top', margin: item.anchor ? [0, 6, 0, 6] : 0,
          fontSize: item.font, ...pptTextFace(item), color: item.color.slice(1),
          charSpacing: item.letterSpacing,
          ...(item.textWidth !== undefined ? { wrap: false } : {}),
          ...(item.lineHeight !== undefined ? { lineSpacing: item.font * item.lineHeight }
            : item.textWidth !== undefined ? { lineSpacingMultiple: defaultTextLineHeight } : {}),
          ...(item.anchor ? { fill: { color: 'FFFFFF' }, line: { color: 'CF292F' }, wrap: false } : {}),
        })
      }
      else if ('material' in item) {
        const { data, w, h } = item.material
        slide.addImage({ data, x: item.x, y: item.y, w, h, rotate: item.material.rotation })
      } else addDevice(slide, item, item.x, item.y)
    }
    const rows = key === 'overview' ? configuration(front) : []
    if (rows.length) slide.addTable([['配置', '数量'], ...rows.map(row => [row.name, row.quantity])].map(row => row.map(text => ({ text }))), {
      x: .45, y: 1.35, w: 5.4, colW: [3.9, 1.5], fontSize: 13, border: { color: 'CDD4DD', pt: .6 },
      autoPage: false,
    })
  }
  return await ppt.write({ outputType: 'blob' }) as Blob
}
