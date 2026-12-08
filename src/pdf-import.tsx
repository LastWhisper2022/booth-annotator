import { useEffect, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PDFDocumentLoadingTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { slideHeight, slideWidth, type LayoutCanvas } from './deck'
import { Button } from './ui'

GlobalWorkerOptions.workerSrc = workerUrl
const previewCount = 8

async function renderPage(doc: PDFDocumentProxy, index: number, maxPixels: number, thumbnail: boolean) {
  const page = await doc.getPage(index)
  const original = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: maxPixels / Math.max(original.width, original.height) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  try {
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    return { data: canvas.toDataURL('image/jpeg', thumbnail ? .78 : .94), ratio: original.width / original.height }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

export default function PdfImport({ file, onImport, setImporting }: {
  file: File; onImport: (canvases: LayoutCanvas[]) => void; setImporting: (value: boolean) => void
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [group, setGroup] = useState(0)
  const [selected, setSelected] = useState<number[]>([])
  const [previews, setPreviews] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<number>()
  const count = doc?.numPages ?? 0
  const start = group * previewCount + 1
  const last = Math.min(start + previewCount - 1, count)
  const visible = Array.from({ length: Math.max(0, last - start + 1) }, (_, offset) => start + offset)

  useEffect(() => {
    let current = true
    let task: PDFDocumentLoadingTask | undefined
    void (async () => {
      try {
        const data = await file.arrayBuffer()
        if (!current) return
        const assets = new URL(import.meta.env.BASE_URL + 'pdfjs/', window.location.href).href
        task = getDocument({
          data, enableXfa: false, useSystemFonts: true, cMapPacked: true,
          cMapUrl: assets + 'cmaps/', standardFontDataUrl: assets + 'standard_fonts/',
          wasmUrl: assets + 'wasm/', iccUrl: assets + 'iccs/',
        })
        const document = await task.promise
        if (current) setDoc(document)
      } catch (reason) {
        if (current) setError(reason instanceof Error && reason.name === 'PasswordException' ?
          '此 PDF 需要密码，请先解除密码保护再导入。' : '无法打开 PDF，请确认文件完整。')
      }
    })()
    return () => {
      current = false
      void task?.destroy().catch(() => {})
    }
  }, [file])

  useEffect(() => {
    if (!doc) return
    let current = true
    setPreviews({})
    void (async () => {
      for (let number = start; current && number <= last; number++) {
        try {
          const { data } = await renderPage(doc, number, 288, true)
          if (current) setPreviews(previous => ({ ...previous, [number]: data }))
        } catch {
          if (current) setPreviews(previous => ({ ...previous, [number]: '' }))
        }
      }
    })()
    return () => { current = false }
  }, [doc, start, last])

  async function importPages() {
    if (!doc || !selected.length || progress !== undefined) return
    setProgress(0)
    setImporting(true)
    setError('')
    const sheets: LayoutCanvas[] = []
    const title = file.name.replace(/\.pdf$/i, '')
    let page = 0
    try {
      for (const number of [...selected].sort((a, b) => a - b)) {
        page = number
        const { data, ratio } = await renderPage(doc, page, 2400, false)
        const w = Math.min(slideWidth, slideHeight * ratio)
        const h = Math.min(slideHeight, slideWidth / ratio)
        const name = title + ' · 第 ' + page + ' 页'
        sheets.push({ id: crypto.randomUUID(), name, page: {
          images: [{ id: crypto.randomUUID(), name, data, x: (slideWidth - w) / 2,
            y: (slideHeight - h) / 2, w, h, devices: [] }],
        } })
        setProgress(sheets.length)
      }
      onImport(sheets)
    } catch {
      setError('第 ' + page + ' 页渲染失败。请调整选择后重试。')
    } finally {
      setImporting(false)
      setProgress(undefined)
    }
  }

  return <div className="pdf-import">
    <p className="pdf-import-filename">{file.name}</p>
    {!doc && !error && <p role="status">正在读取 PDF…</p>}
    {error && <p role="alert" className="save-error">{error}</p>}
    {doc && <>
      <div className="pdf-toolbar">
        <span>共 {count} 页，已选 {selected.length} 页</span>
        <div className="actions">
          <Button size="1" disabled={progress !== undefined} onClick={() => setSelected(Array.from({ length: count }, (_, i) => i + 1))}>全选</Button>
          <Button size="1" disabled={progress !== undefined || selected.length === 0} onClick={() => setSelected([])}>清空选择</Button>
        </div>
      </div>
      <div className="pdf-previews">
        {visible.map(number => <label className="pdf-page" key={number} data-selected={selected.includes(number) || undefined}>
          <span className="pdf-thumbnail">{previews[number] ?
            <img src={previews[number]} alt=""/> : <span>{previews[number] === '' ? '预览不可用' : '正在预览…'}</span>}</span>
          <span className="pdf-page-number"><input type="checkbox" aria-label={'第 ' + number + ' 页'} checked={selected.includes(number)} disabled={progress !== undefined}
            onChange={event => {
              const checked = event.target.checked
              setSelected(previous => checked ? [...previous, number] : previous.filter(item => item !== number))
            }}/>第 {number} 页</span>
        </label>)}
      </div>
      {count > previewCount && <div className="pdf-toolbar">
        <Button size="1" disabled={group === 0 || progress !== undefined} onClick={() => setGroup(group - 1)}>上一组</Button>
        <span>{start}–{last} / {count} 页</span>
        <Button size="1" disabled={last >= count || progress !== undefined} onClick={() => setGroup(group + 1)}>下一组</Button>
      </div>}
      <div className="actions pdf-actions">
        {progress !== undefined && <span role="status">正在导入 {progress} / {selected.length} 页…</span>}
        <Button className="primary" disabled={!selected.length || progress !== undefined} onClick={() => void importPages()}>导入所选页面</Button>
      </div>
    </>}
  </div>
}
