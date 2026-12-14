import JSZip from 'jszip'

export type Point = { x: number; y: number }
export type LabelLanguage = 'zh' | 'zhHant' | 'en'
export type LabelTexts = Partial<Record<LabelLanguage, string>>
export type Mark = { id: string; tip: Point; label: Point; text: string; texts?: LabelTexts }
export const photoFont = (width: number) => Math.max(14, width * .013)

let measurements: CanvasRenderingContext2D | null = null
export const labelWidth = (text: string, font: number) => {
  const context = measurements ??= document.createElement('canvas').getContext('2d')
  if (!context) return Math.ceil(font * (text.length + 2))
  context.font = font + 'px Arial'
  return Math.ceil(context.measureText(text).width + font * 1.7)
}
export const labelEdge = (mark: Mark, font: number): Point => ({
  x: Math.max(mark.label.x, Math.min(mark.tip.x, mark.label.x + labelWidth(mark.text, font))),
  y: Math.max(mark.label.y, Math.min(mark.tip.y, mark.label.y + font * 1.8)),
})

const p = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const a = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rel = 'http://schemas.openxmlformats.org/package/2006/relationships'
const ct = 'http://schemas.openxmlformats.org/package/2006/content-types'
const escapeXml = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const red = '<a:solidFill><a:srgbClr val="CF292F"/></a:solidFill>'

type Slide = { image: Blob; width: number; height: number; marks: Mark[]; font: number }

export async function appendSlides(template: Blob, slides: Slide[], order?: number[]) {
  const zip = await JSZip.loadAsync(await template.arrayBuffer())
  const read = async (name: string) => {
    const entry = zip.file(name)
    if (!entry) throw new Error('原稿缺少 PPT 结构文件')
    const doc = new DOMParser().parseFromString(await entry.async('string'), 'application/xml')
    if (doc.querySelector('parsererror')) throw new Error('原稿包含无法解析的 PPT 结构')
    return doc
  }
  const save = (name: string, doc: XMLDocument) => zip.file(name, new XMLSerializer().serializeToString(doc))
  const presentation = await read('ppt/presentation.xml')
  const relationships = await read('ppt/_rels/presentation.xml.rels')
  const contentTypes = await read('[Content_Types].xml')
  const size = presentation.getElementsByTagNameNS(p, 'sldSz')[0]
  const cx = Number(size?.getAttribute('cx'))
  const cy = Number(size?.getAttribute('cy'))
  const layout = Object.keys(zip.files).find(name => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(name))
  if (!layout || !cx || !cy) throw new Error('无法读取 PPT 页面尺寸或版式')
  let list = presentation.getElementsByTagNameNS(p, 'sldIdLst')[0]
  if (!list) {
    list = presentation.createElementNS(p, 'p:sldIdLst')
    presentation.documentElement.insertBefore(list, size)
  }
  const lastSlideNumber = Math.max(0, ...Object.keys(zip.files).map(name => Number(/^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1] ?? 0)))
  // Omit PptxGenJS's explicit restart on every paragraph so PowerPoint continues numbering.
  for (let index = 1; index <= lastSlideNumber; index++) {
    const name = `ppt/slides/slide${index}.xml`
    const entry = zip.file(name)
    if (!entry) continue
    const xml = await entry.async('string')
    const numbered = xml.replaceAll('<a:buAutoNum type="arabicPeriod" startAt="1"/>', '<a:buAutoNum type="arabicPeriod"/>')
    if (numbered !== xml) zip.file(name, numbered)
  }
  const lastSlideId = Math.max(255, ...Array.from(list.children, node => Number(node.getAttribute('id'))))
  const lastRelationshipId = Math.max(0, ...Array.from(relationships.documentElement.children,
    node => Number((node.getAttribute('Id') ?? '').replace(/^rId/, '')) || 0))
  for (const [index, { image, width, height, marks, font }] of slides.entries()) {
    const number = index + 1
    const scale = Math.min(cx / width, cy / height)
    const offsetX = (cx - width * scale) / 2
    const offsetY = (cy - height * scale) / 2
    const n = Math.round
    const position = (x: number, y: number, w: number, h: number, flags = '') =>
      `<a:xfrm ${flags}><a:off x="${n(offsetX + x * scale)}" y="${n(offsetY + y * scale)}"/><a:ext cx="${n(w * scale)}" cy="${n(h * scale)}"/></a:xfrm>`
    const slideName = `slide${lastSlideNumber + number}.xml`
    const ext = image.type === 'image/png' ? 'png' : 'jpeg'
    const mediaName = `annotation-${crypto.randomUUID()}.${ext}`
    const shapes = marks.map((mark, index) => {
      const start = labelEdge(mark, font)
      const { tip, label } = mark
      const id = index * 2 + 3
      const weight = n(font * scale * .09)
      return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="引线 ${index + 1}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${position(Math.min(start.x, tip.x), Math.min(start.y, tip.y), Math.abs(start.x-tip.x), Math.abs(start.y-tip.y), `flipH="${Number(start.x > tip.x)}" flipV="${Number(start.y > tip.y)}"`)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${weight}">${red}<a:headEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>
      <p:sp><p:nvSpPr><p:cNvPr id="${id + 1}" name="材料 ${index + 1}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${position(label.x, label.y, labelWidth(mark.text, font), font * 1.8)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="${weight}">${red}</a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" rIns="0" tIns="0" bIns="0" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="${Math.max(100,n(font * scale / 127))}"><a:solidFill><a:srgbClr val="202124"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>${escapeXml(mark.text)}</a:t></a:r></a:p></p:txBody></p:sp>`
    })
    zip.file(`ppt/slides/${slideName}`, `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:p="${p}" xmlns:a="${a}" xmlns:r="${r}" showMasterSp="0"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:pic><p:nvPicPr><p:cNvPr id="2" name="效果图"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${position(0,0,width,height)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`)
    zip.file(`ppt/slides/_rels/${slideName}.rels`, `<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${r}/slideLayout" Target="../slideLayouts/${layout.split('/').pop()}"/><Relationship Id="rId2" Type="${r}/image" Target="../media/${mediaName}"/></Relationships>`)
    zip.file(`ppt/media/${mediaName}`, await image.arrayBuffer())
    const relationshipId = 'rId' + (lastRelationshipId + number)
    const relationship = relationships.createElementNS(rel, 'Relationship')
    relationship.setAttribute('Id', relationshipId)
    relationship.setAttribute('Type', r + '/slide')
    relationship.setAttribute('Target', 'slides/' + slideName)
    relationships.documentElement.append(relationship)
    const slide = presentation.createElementNS(p, 'p:sldId')
    slide.setAttribute('id', String(lastSlideId + number))
    slide.setAttributeNS(r, 'r:id', relationshipId)
    list.append(slide)
    const override = contentTypes.createElementNS(ct, 'Override')
    override.setAttribute('PartName', '/ppt/slides/' + slideName)
    override.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml')
    contentTypes.documentElement.append(override)
    if (!Array.from(contentTypes.documentElement.children).some(node => node.getAttribute('Extension') === ext)) {
      const entry = contentTypes.createElementNS(ct, 'Default')
      entry.setAttribute('Extension', ext)
      entry.setAttribute('ContentType', image.type)
      contentTypes.documentElement.insertBefore(entry, contentTypes.documentElement.firstChild)
    }
  }
  if (order) {
    const entries = Array.from(list.children)
    list.replaceChildren(...order.map(index => entries[index]))
  }
  if (zip.file('docProps/app.xml')) {
    const properties = await read('docProps/app.xml')
    const count = properties.getElementsByTagNameNS('http://schemas.openxmlformats.org/officeDocument/2006/extended-properties', 'Slides')[0]
    if (count) {
      count.textContent = String(list.children.length)
      save('docProps/app.xml', properties)
    }
  }
  save('ppt/presentation.xml', presentation)
  save('ppt/_rels/presentation.xml.rels', relationships)
  save('[Content_Types].xml', contentTypes)
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })
}
