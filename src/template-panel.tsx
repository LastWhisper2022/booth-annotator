import { Cross2Icon, PlusIcon } from '@radix-ui/react-icons'
import { useState } from 'react'
import { lightKinds, materialOptions, structureOptions, templateFields, templateLightGraphic, type BoothTemplate, type LightKind } from './booth-template'
import type { GalleryImage } from './deck'
import { Input } from './components/ui/input'
import { Textarea } from './components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select'
import { Button, IconButton } from './ui'

const lightOptions = Object.entries(lightKinds) as [LightKind, string][]
type Options = readonly (readonly [string, string])[]

function Choice({ label, value, options, change }: { label: string; value?: string; options: Options; change: (value: string) => void }) {
  return <Select value={value ?? ''} onValueChange={change}>
    <SelectTrigger aria-label={label} className="w-full"><SelectValue placeholder={label}/></SelectTrigger>
    <SelectContent position="popper">
      {options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
    </SelectContent>
  </Select>
}

export function TemplatePanel({ template, change, counts, gallery, placing, place, changeLightKind, removeLight, insertPicture }: {
  template: BoothTemplate
  change: (template: BoothTemplate, batch?: string) => void
  counts: Map<string, number>
  gallery: GalleryImage[]
  placing?: string
  place: (id: string) => void
  changeLightKind: (id: string, kind: LightKind) => void
  removeLight: (id: string) => void
  insertPicture: () => void
}) {
  const [custom, setCustom] = useState('')
  const materialChoices = [...new Set([...materialOptions, ...template.customMaterials, ...template.materials.map(row => row.name)])]
    .filter(Boolean).map(name => [name, name] as const)
  const addMaterial = (name: string, isCustom = false) => change({
    ...template,
    materials: [...template.materials, { id: crypto.randomUUID(), name, quantity: '1' }],
    customMaterials: isCustom ? [...new Set([...template.customMaterials, name])] : template.customMaterials,
  })
  return <section className="panel-section template-panel" aria-label="展位模板">
    <div className="template-panel-heading"><h2>展位模板</h2>
      <Button size="1" onClick={insertPicture}>导入右侧图片</Button>
    </div>
    <details open><summary>展会信息</summary>
      <div className="template-fields">
        {templateFields.map(field => <label key={field}>{field}
          <Input value={template.details[field]} onChange={event => change({
            ...template, details: { ...template.details, [field]: event.currentTarget.value },
          }, field)}/>
        </label>)}
      </div>
    </details>
    <details><summary>红字说明</summary>
      <div className="template-fields">
        {template.structures.map((text, index) => <div className="template-entry" key={index}>
          <div className="template-entry-controls">
            <Choice label={`选择红字说明 ${index + 1}`} value={structureOptions.includes(text) ? text : undefined}
              options={structureOptions.map(option => [option, option])}
              change={value => change({ ...template, structures: template.structures.map((row, at) => at === index ? value : row) })}/>
            <IconButton danger size="1" label={`删除红字说明 ${index + 1}`} icon={Cross2Icon}
              onClick={() => change({ ...template, structures: template.structures.filter((_, at) => at !== index) })}/>
          </div>
          <Textarea aria-label={`红字说明 ${index + 1}`} value={text}
            onChange={event => change({ ...template, structures: template.structures.map((row, at) => at === index ? event.currentTarget.value : row) }, 'structure-' + index)}/>
        </div>)}
        <IconButton size="1" showLabel label="新增红字说明" icon={PlusIcon}
          onClick={() => change({ ...template, structures: [...template.structures, ''] })}/>
      </div>
    </details>
    <details><summary>材料清单 <span>{template.materials.length}</span></summary>
      <div className="template-fields">
        <Choice label="添加材料" options={materialChoices} change={name => addMaterial(name)}/>
        <form className="template-entry-controls" onSubmit={event => {
          event.preventDefault()
          if (custom.trim()) { addMaterial(custom.trim(), true); setCustom('') }
        }}>
          <Input aria-label="新增材料名称" placeholder="自定义材料" value={custom} onChange={event => setCustom(event.target.value)}/>
          <IconButton size="1" type="submit" label="添加自定义材料" icon={PlusIcon} disabled={!custom.trim()}/>
        </form>
        <div className="template-entry-list">
          {template.materials.map((row, index) => <div key={row.id} className="template-entry">
            <div className="template-entry-controls">
              <Choice label={`选择材料 ${index + 1}`} value={row.name} options={materialChoices}
                change={name => change({ ...template, materials: template.materials.map(item => item.id === row.id ? { ...item, name } : item) })}/>
              <IconButton size="1" danger label={`删除材料 ${index + 1}`} icon={Cross2Icon}
                onClick={() => change({ ...template, materials: template.materials.filter(item => item.id !== row.id) })}/>
            </div>
            <Input aria-label={`材料 ${index + 1} 名称`} value={row.name} onChange={event => change({
              ...template, materials: template.materials.map(item => item.id === row.id ? { ...item, name: event.currentTarget.value } : item),
            }, row.id + '-name')}/>
            <label>数量<Input aria-label={`材料 ${index + 1} 数量`} value={row.quantity} onChange={event => change({
              ...template, materials: template.materials.map(item => item.id === row.id ? { ...item, quantity: event.currentTarget.value } : item),
            }, row.id + '-quantity')}/></label>
          </div>)}
        </div>
      </div>
    </details>
    <details open><summary>灯具与点位 <span>{[...counts.values()].reduce((sum, count) => sum + count, 0)}</span></summary>
      <div className="template-fields">
        <Choice label="添加灯具类型" options={lightOptions} change={kind => {
          const type = kind as LightKind
          change({ ...template, lights: [...template.lights, { id: crypto.randomUUID(), kind: type, name: lightKinds[type] }] })
        }}/>
        <div className="template-entry-list">
          {template.lights.map(light => <div className="template-entry" key={light.id}>
            <div className="template-entry-controls">
              <img className="template-light-icon" src={templateLightGraphic(light.kind, gallery).data} alt=""/>
              <Input aria-label={`灯具名称 ${lightKinds[light.kind]}`} value={light.name}
                onChange={event => change({ ...template, lights: template.lights.map(item =>
                  item.id === light.id ? { ...item, name: event.currentTarget.value } : item) }, light.id + '-name')}/>
              <output aria-label={`${light.name || lightKinds[light.kind]} 数量`}>{counts.get(light.id) ?? 0}</output>
            </div>
            <Choice label={`更改 ${light.name || lightKinds[light.kind]} 的图标`} value={light.kind}
              options={lightOptions} change={kind => changeLightKind(light.id, kind as LightKind)}/>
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
  </section>
}
