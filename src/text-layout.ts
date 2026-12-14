import { canvasFonts, type TextStyle, type TextList } from './deck'

let measureContext: CanvasRenderingContext2D | null | undefined

export function textFontFamily(style: TextStyle) {
  if (style.fontFamily === 'Noto Sans SC') return '"Noto Sans SC Variable", sans-serif'
  const font = canvasFonts.find(option => option.name === style.fontFamily)
  return font ? `${font.name}, ${font.fallback}` : undefined
}

export function textBoxLines(text: string, style: TextStyle, width?: number) {
  const paragraphs = text.split(/[\n\u2028]/)
  if (width === undefined) return paragraphs
  measureContext ??= document.createElement('canvas').getContext('2d')
  const context = measureContext
  if (!context) return paragraphs
  context.font = `${textWeight(style)} ${style.font * 96 / 72}px ${textFontFamily(style) ?? '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'}`
  const spacing = (style.letterSpacing ?? 0) * 96 / 72
  const fits = (line: string) => context.measureText(line).width + Math.max(0, [...line].length - 1) * spacing <= width * 96
  return paragraphs.flatMap(paragraph => {
    const lines: string[] = []
    let line = ''
    for (const token of paragraph.match(/[\p{Script=Latin}\p{Number}]+|[^\S\n]+|./gu) ?? []) {
      if (fits(line + token)) {
        line += token
        continue
      }
      if (line.trim()) lines.push(line.trimEnd())
      line = ''
      if (!token.trim()) continue
      for (const character of token) {
        if (line && !fits(line + character)) {
          lines.push(line)
          line = ''
        }
        line += character
      }
    }
    if (line || !lines.length) lines.push(line)
    return lines
  })
}

export const textWeights = [
  { value: 300, label: '细体', suffix: ' Light' },
  { value: 400, label: '常规', suffix: '' },
  { value: 500, label: '中等', suffix: ' Medium' },
  { value: 600, label: '半粗', suffix: ' SemiBold' },
  { value: 700, label: '粗体', suffix: '' },
  { value: 900, label: '特粗', suffix: ' Black' },
] as const

export function fontWeights(family?: TextStyle['fontFamily']) {
  if (family === 'Noto Sans SC') return textWeights
  if (family === 'Microsoft YaHei') return textWeights.filter(({ value }) => value === 300 || value === 400 || value === 700)
  if (family === 'SimSun' || family === 'KaiTi') return textWeights.filter(({ value }) => value === 400)
  return textWeights.filter(({ value }) => value === 400 || value === 700)
}

export function textWeight(style: TextStyle) {
  return style.weight ?? (style.bold ? 700 : 400)
}

export function pptTextFace(style: TextStyle) {
  const weight = textWeight(style)
  if (style.fontFamily === 'Noto Sans SC') {
    const suffix = textWeights.find(option => option.value === weight)?.suffix ?? ''
    return { fontFace: style.fontFamily + suffix, bold: weight === 700 }
  }
  if (style.fontFamily === 'Microsoft YaHei' && weight === 300) return { fontFace: 'Microsoft YaHei Light', bold: false }
  return { fontFace: style.fontFamily, bold: weight === 700 }
}

export const softTextBreak = '\u2028'
type ListText = TextStyle & { list?: TextList; listEnd?: number; textWidth?: number }

export function textParagraphs(text: string, item: ListText) {
  let offset = 0
  return text.split('\n').map((part, index, all) => {
    const list = offset < (item.listEnd ?? Infinity) ? item.list : undefined
    const marker = !list ? '' : list === 'ordered' ? `${index + 1}.` : '•'
    const indent = !list ? 0 : item.font / 72 * (list === 'ordered' ? Math.max(1.25, String(all.length).length * .65 + .65) : .95)
    const lines = textBoxLines(part, item, item.textWidth === undefined ? undefined : Math.max(.08, item.textWidth - indent))
    offset += part.length + 1
    return { list, marker, indent, lines }
  })
}

// Map textarea newlines back to existing soft breaks outside the edited range.
export function editListText(previous: string, value: string, listEnd?: number) {
  const visible = previous.replaceAll(softTextBreak, '\n')
  let start = 0
  while (start < visible.length && start < value.length && visible[start] === value[start]) start++
  let oldEnd = visible.length
  let newEnd = value.length
  while (oldEnd > start && newEnd > start && visible[oldEnd - 1] === value[newEnd - 1]) { oldEnd--; newEnd-- }
  return {
    text: previous.slice(0, start) + value.slice(start, newEnd) + previous.slice(oldEnd),
    listEnd: listEnd === undefined || start >= listEnd ? listEnd : Math.max(start, listEnd + newEnd - oldEnd),
  }
}
