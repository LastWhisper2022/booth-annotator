import { ChevronDownIcon, Cross2Icon, ImageIcon, LockClosedIcon, MagnifyingGlassIcon, PlusIcon, TrashIcon } from '@radix-ui/react-icons'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { lightKinds, materialOptions, structureOptions, templateFields, templateLightGraphic, type BoothTemplate, type LightKind } from './booth-template'
import type { GalleryImage } from './deck'
import { Input } from './components/ui/input'
import { Textarea } from './components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select'
import { Popover, PopoverAnchor, PopoverContent } from './components/ui/popover'
import { Button, IconButton } from './ui'

const lightOptions = Object.entries(lightKinds) as [LightKind, string][]
type Options = readonly (readonly [string, string])[]

function Choice({ label, value, options, change, onCloseAutoFocus, triggerText }: {
  label: string; value?: string; options: Options; change: (value: string) => void
  onCloseAutoFocus?: (event: Event) => void
  triggerText?: string
}) {
  return <Select value={value ?? ''} onValueChange={change}>
    <SelectTrigger aria-label={label} className="w-full"><SelectValue placeholder={triggerText ?? label}>{triggerText}</SelectValue></SelectTrigger>
    <SelectContent position="popper" onCloseAutoFocus={onCloseAutoFocus}>
      {options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
    </SelectContent>
  </Select>
}

const structureHistoryKey = 'booth-annotator:structure-presets:v1'

function readStructureHistory(): string[] {
  try {
    const history: unknown = JSON.parse(localStorage.getItem(structureHistoryKey) ?? '[]')
    return Array.isArray(history) ? history.filter((item): item is string => typeof item === 'string') : []
  } catch { return [] }
}

function StructurePresetPicker({ label, value, history, choose, remove }: {
  label: string; value: string; history: string[]; choose: (text: string) => void; remove: (text: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const resultsId = useId()
  const keywords = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = (texts: string[]) => texts.filter(text => keywords.every(word => text.toLowerCase().includes(word)))
  const groups = [
    { name: '历史预设', items: matches(history), removable: true },
    { name: '内置预设', items: matches(structureOptions), removable: false },
  ]
  const firstMatch = groups.find(group => group.items.length)?.items[0]
  const chosen = [...history, ...structureOptions].includes(value) ? value : ''
  function show() {
    if (!open) { setQuery(''); setOpen(true) }
  }
  function select(text: string) {
    choose(text)
    setOpen(false)
  }
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverAnchor asChild>
      <div className="structure-preset-search">
        <MagnifyingGlassIcon aria-hidden="true"/>
        <Input ref={search} aria-label={label} placeholder="搜索或选用预设"
          aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? resultsId : undefined}
          value={open ? query : chosen} onFocus={show} onClick={show}
          onChange={event => { setQuery(event.currentTarget.value); setOpen(true) }}
          onKeyDown={event => {
            if (event.key === 'Escape' && open) {
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
            } else if (event.key === 'Enter' && !event.nativeEvent.isComposing && open && firstMatch) {
              event.preventDefault()
              select(firstMatch)
            }
          }}/>
      </div>
    </PopoverAnchor>
    <PopoverContent id={resultsId} className="structure-preset-menu" align="start" aria-label="红字说明预设"
      onOpenAutoFocus={event => event.preventDefault()}
      onCloseAutoFocus={event => event.preventDefault()}
      onInteractOutside={event => { if (event.target === search.current) event.preventDefault() }}>
      {firstMatch ? groups.filter(group => group.items.length).map(group => <section key={group.name}>
        <h3>{group.name}</h3>
        <ul aria-label={group.name}>
          {group.items.map(text => <li key={text} data-selected={chosen === text || undefined}>
            <Button size="1" variant="ghost" aria-pressed={chosen === text} onClick={() => select(text)}>{text}</Button>
            {group.removable && <IconButton size="1" danger icon={TrashIcon} label={`删除预设 ${text}`}
              onClick={() => { remove(text); search.current?.focus() }}/>}
          </li>)}
        </ul>
      </section>) : <p role="status">没有匹配的预设</p>}
    </PopoverContent>
  </Popover>
}

export function TemplatePanel({ template, change, counts, gallery, placing, place, changeLightKind, removeLight, insertPicture, exitEditing }: {
  template: BoothTemplate
  change: (template: BoothTemplate, batch?: string) => void
  counts: Map<string, number>
  gallery: GalleryImage[]
  placing?: string
  place: (id: string) => void
  changeLightKind: (id: string, kind: LightKind) => void
  removeLight: (id: string) => void
  insertPicture: () => void
  exitEditing: () => void
}) {
  const [structureHistory, setStructureHistory] = useState(readStructureHistory)
  function updateStructureHistory(next: string[]) {
    setStructureHistory(next)
    try { localStorage.setItem(structureHistoryKey, JSON.stringify(next)) }
    catch { /* Keep presets available during this session. */ }
  }
  const [custom, setCustom] = useState('')
  const [pendingMaterial, setPendingMaterial] = useState<{ name: string; custom?: boolean }>()
  const quantityInput = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const panel = panelRef.current
    const workspace = panel?.closest<HTMLElement>('.layout-workspace')
    if (!panel || !workspace) return
    const updateHeight = () => {
      const available = workspace.getBoundingClientRect().bottom - panel.getBoundingClientRect().top - workspace.scrollTop - 12
      panel.style.setProperty('--template-available-height', Math.max(100, available) + 'px')
    }
    const observer = new ResizeObserver(updateHeight)
    observer.observe(workspace)
    const toolbar = workspace.querySelector('.canvas-toolbar')
    if (toolbar) observer.observe(toolbar)
    updateHeight()
    return () => observer.disconnect()
  }, [])
  const materialChoices = [...new Set([...materialOptions, ...template.customMaterials, ...template.materials.map(row => row.name)])]
    .filter(Boolean).map(name => [name, name] as const)
  function finishMaterial(value: string) {
    if (!pendingMaterial) return
    const quantity = value.trim()
    setPendingMaterial(undefined)
    if (!quantity) return
    const { name, custom: isCustom } = pendingMaterial
    change({
      ...template,
      materials: [...template.materials, { id: crypto.randomUUID(), name, quantity }],
      customMaterials: isCustom ? [...new Set([...template.customMaterials, name])] : template.customMaterials,
    })
  }
  return <section ref={panelRef} className="panel-section template-panel" aria-label="展位模板">
    <header className="template-panel-header">
      <div className="template-panel-heading"><h2>展位模板</h2>
        <span className="template-edit-status"><LockClosedIcon aria-hidden="true"/>编辑中</span>
      </div>
      <div className="template-panel-actions">
        <IconButton size="1" showLabel label="导入右侧图片" icon={ImageIcon} onClick={insertPicture}/>
        <Button size="1" variant="ghost" onClick={exitEditing}>退出编辑</Button>
      </div>
    </header>
    <div className="template-panel-body">
    <details className="template-section"><summary>展会信息 <ChevronDownIcon aria-hidden="true"/></summary>
      <div className="template-fields">
        {templateFields.map(field => <label key={field}>{field}
          <Input value={template.details[field]} onChange={event => change({
            ...template, details: { ...template.details, [field]: event.currentTarget.value },
          }, field)}/>
        </label>)}
      </div>
    </details>
    <details className="template-section"><summary>红字说明 <ChevronDownIcon aria-hidden="true"/></summary>
      <div className="template-fields">
        {template.structures.map((text, index) => <div className="template-entry" key={index}>
          <div className="template-entry-controls">
            <StructurePresetPicker label={`搜索或选用红字预设 ${index + 1}`} value={text} history={structureHistory}
              choose={value => change({ ...template, structures: template.structures.map((row, at) => at === index ? value : row) })}
              remove={value => updateStructureHistory(structureHistory.filter(item => item !== value))}/>
            <IconButton danger size="1" label={`删除红字说明 ${index + 1}`} icon={Cross2Icon}
              onClick={() => change({ ...template, structures: template.structures.filter((_, at) => at !== index) })}/>
          </div>
          <Textarea aria-label={`红字说明 ${index + 1}`} value={text}
            onChange={event => change({ ...template, structures: template.structures.map((row, at) => at === index ? event.currentTarget.value : row) }, 'structure-' + index)}/>
          <Button size="1" variant="ghost"
            disabled={!text.trim() || [...structureOptions, ...structureHistory].includes(text.trim())}
            onClick={() => updateStructureHistory([text.trim(), ...structureHistory])}>保存为预设</Button>
        </div>)}
        <IconButton size="1" showLabel label="新增红字说明" icon={PlusIcon}
          onClick={() => change({ ...template, structures: [...template.structures, ''] })}/>
      </div>
    </details>
    <details className="template-section"><summary>材料清单 <span className="template-section-count">{template.materials.length}</span><ChevronDownIcon aria-hidden="true"/></summary>
      <div className="template-fields">
        <Choice label="添加材料" options={materialChoices} change={name => setPendingMaterial({ name })}
          onCloseAutoFocus={event => {
            if (!quantityInput.current) return
            event.preventDefault()
            quantityInput.current.focus()
          }}/>
        <form className="template-entry-controls" onSubmit={event => {
          event.preventDefault()
          if (custom.trim()) { setPendingMaterial({ name: custom.trim(), custom: true }); setCustom('') }
        }}>
          <Input aria-label="新增材料名称" placeholder="自定义材料" value={custom} onChange={event => setCustom(event.target.value)}/>
          <IconButton size="1" type="submit" label="添加自定义材料" icon={PlusIcon} disabled={!custom.trim()}/>
        </form>
        {pendingMaterial && <label className="template-entry">
          <span>{pendingMaterial.name}</span>
          <Input key={pendingMaterial.name} ref={quantityInput} aria-label="新材料数量"
            placeholder="输入数量，按 Enter 添加" autoFocus={pendingMaterial.custom}
            onBlur={event => finishMaterial(event.currentTarget.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                event.currentTarget.blur()
              } else if (event.key === 'Escape') {
                event.stopPropagation()
                setPendingMaterial(undefined)
              }
            }}/>
        </label>}
        <div className="template-entry-list">
          {template.materials.map((row, index) => <div key={row.id} className="template-entry">
            <div className="template-entry-controls">
              <Input aria-label={`材料 ${index + 1} 名称`} value={row.name} onChange={event => change({
                ...template, materials: template.materials.map(item => item.id === row.id ? { ...item, name: event.currentTarget.value } : item),
              }, row.id + '-name')}/>
              <IconButton size="1" danger label={`删除材料 ${index + 1}`} icon={Cross2Icon}
                onClick={() => change({ ...template, materials: template.materials.filter(item => item.id !== row.id) })}/>
            </div>
            <div className="template-material-row">
              <label>数量<Input aria-label={`材料 ${index + 1} 数量`} value={row.quantity} onChange={event => change({
                ...template, materials: template.materials.map(item => item.id === row.id ? { ...item, quantity: event.currentTarget.value } : item),
              }, row.id + '-quantity')}/></label>
              <Choice label={`选择材料 ${index + 1}`} triggerText="更换材料" value={row.name} options={materialChoices}
                change={name => change({ ...template, materials: template.materials.map(item => item.id === row.id ? { ...item, name } : item) })}/>
            </div>
          </div>)}
        </div>
      </div>
    </details>
    <details className="template-section"><summary>灯具与点位 <span className="template-section-count">{[...counts.values()].reduce((sum, count) => sum + count, 0)}</span><ChevronDownIcon aria-hidden="true"/></summary>
      <div className="template-fields">
        <Choice label="添加灯具类型" options={lightOptions} change={kind => {
          const type = kind as LightKind
          change({ ...template, lights: [...template.lights, { id: crypto.randomUUID(), kind: type, name: lightKinds[type] }] })
        }}/>
        <div className="template-entry-list">
          {template.lights.map(light => <div className="template-entry template-light-entry" key={light.id} data-placing={placing === light.id || undefined}>
            <div className="template-entry-controls">
              <img className="template-light-icon" src={templateLightGraphic(light.kind, gallery).data} alt=""/>
              <Input aria-label={`灯具名称 ${lightKinds[light.kind]}`} value={light.name}
                onChange={event => change({ ...template, lights: template.lights.map(item =>
                  item.id === light.id ? { ...item, name: event.currentTarget.value } : item) }, light.id + '-name')}/>
              <output aria-label={`${light.name || lightKinds[light.kind]} 数量`}>{counts.get(light.id) ?? 0}</output>
            </div>
            <label className="template-icon-field">图标类型
              <Choice label={`更改 ${light.name || lightKinds[light.kind]} 的图标`} value={light.kind}
                options={lightOptions} change={kind => changeLightKind(light.id, kind as LightKind)}/>
            </label>
            <div className="template-entry-controls">
              <Button size="1" aria-label={`标注 ${light.name || lightKinds[light.kind]}`} aria-pressed={placing === light.id} onClick={() => place(light.id)}>
                {placing === light.id ? '结束标注' : '标注点位'}
              </Button>
              <IconButton size="1" danger label={`删除 ${light.name || lightKinds[light.kind]} 及其点位`} icon={Cross2Icon}
                onClick={() => removeLight(light.id)}/>
            </div>
          </div>)}
        </div>
      </div>
    </details>
    </div>
  </section>
}
