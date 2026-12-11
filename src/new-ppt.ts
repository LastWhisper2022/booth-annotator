import type { LabelLanguage } from './ppt'
import PptxGenJS from 'pptxgenjs'
import { bulbCenterY, bulbRadius, deviceSymbols, symbolRadius } from './device-symbols'
import { canvasLabelBox, canvasText, configuration, defaultDeviceSize, gridLines, resolveAnchor, slideHeight, slideWidth, type Device, type Front, type LayoutCanvas } from './deck'

export async function createFront(title: string, front: Front, layouts: LayoutCanvas[], language: LabelLanguage) {
  const ppt = new PptxGenJS()
  ppt.defineLayout({ name: 'Booth', width: slideWidth, height: slideHeight })
  ppt.layout = 'Booth'
  ppt.title = title
  ppt.theme = { headFontFace: 'Arial', bodyFontFace: 'Arial' }
  const addDevice = (slide: ReturnType<typeof ppt.addSlide>, point: Pick<Device, 'type' | 'w' | 'h'>, x: number, y: number) => {
    const symbol = deviceSymbols[point.type]
    const scaleX = (point.w ?? defaultDeviceSize.w) / defaultDeviceSize.w
    const scaleY = (point.h ?? defaultDeviceSize.h) / defaultDeviceSize.h
    const line = { color: symbol.color, width: .95 * Math.min(scaleX, scaleY) }
    slide.addShape(symbol.outline, {
      x: x - symbolRadius * scaleX, y: y - symbolRadius * scaleY, w: 2 * symbolRadius * scaleX, h: 2 * symbolRadius * scaleY,
      fill: { color: 'FFFFFF' }, line,
    })
    if (symbol.bulb) slide.addShape(ppt.ShapeType.ellipse, {
      x: x - bulbRadius * scaleX, y: y + (bulbCenterY - bulbRadius) * scaleY, w: 2 * bulbRadius * scaleX, h: 2 * bulbRadius * scaleY,
      line,
    })
    for (const [x1, y1, x2, y2] of symbol.lines) slide.addShape(ppt.ShapeType.line, {
      x: x + Math.min(x1, x2) * scaleX, y: y + Math.min(y1, y2) * scaleY, w: Math.abs(x2 - x1) * scaleX, h: Math.abs(y2 - y1) * scaleY,
      flipH: x1 > x2, flipV: y1 > y2, line,
    })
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
          slide.addShape(ppt.ShapeType.line, { x: at, y, w: 0, h, line: { color: '2B6CAA', width: .7 } })
          slide.addText(value.toFixed(2).replace(/\.?0+$/, '') + ' m', { x: at - .25, y: y - .22, w: .5, h: .2, margin: 0, align: 'center', fontSize: 8 })
        }
        for (const value of gridLines(grid.depth, grid.step)) {
          const at = y + h * value / grid.depth
          slide.addShape(ppt.ShapeType.line, { x, y: at, w, h: 0, line: { color: '2B6CAA', width: .7 } })
          slide.addText(value.toFixed(2).replace(/\.?0+$/, '') + ' m', { x: x - .52, y: at - .1, w: .49, h: .2, margin: 0, align: 'right', fontSize: 8 })
        }
      }
      for (const point of image.devices) addDevice(slide, point, x + w * point.x, y + h * point.y)
    }
    for (const item of page.items ?? []) {
      if ('text' in item) {
        const text = canvasText(item, language)
        const box = canvasLabelBox(text, item.font)
        if (item.anchor) {
          const anchor = resolveAnchor(item.anchor, page.images)
          const x = Math.max(item.x, Math.min(item.x + box.w, anchor.x))
          const y = Math.max(item.y, Math.min(item.y + box.h, anchor.y))
          slide.addShape(ppt.ShapeType.line, {
            x: Math.min(anchor.x, x), y: Math.min(anchor.y, y),
            w: Math.abs(x - anchor.x), h: Math.abs(y - anchor.y),
            flipH: anchor.x > x, flipV: anchor.y > y,
            line: { color: 'CF292F', width: 1.3, endArrowType: 'triangle' },
          })
        }
        slide.addText(text, { x: item.x, y: item.y,
          w: item.anchor ? box.w : Math.max(.2, slideWidth - item.x - .1),
          h: item.anchor ? box.h : Math.max(.2, slideHeight - item.y),
          valign: item.anchor ? 'middle' : 'top', margin: item.anchor ? [0, 6, 0, 6] : 0,
          fontSize: item.font, fontFace: item.fontFamily, bold: item.bold, color: item.color.slice(1),
          ...(item.anchor ? { fill: { color: 'FFFFFF' }, line: { color: 'CF292F' }, wrap: false } : {}),
        })
      }
      else if ('material' in item) {
        const { data, w, h } = item.material
        slide.addImage({ data, x: item.x, y: item.y, w, h })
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
