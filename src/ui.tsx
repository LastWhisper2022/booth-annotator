import { Button as RadixButton } from '@radix-ui/themes/components/button'
import { IconButton as RadixIconButton } from '@radix-ui/themes/components/icon-button'
import type { ComponentProps } from 'react'
import type { PlusIcon } from '@radix-ui/react-icons'

export function Button({ className, variant, size = '2', ...props }: ComponentProps<typeof RadixButton>) {
  const primary = className?.split(' ').includes('primary')
  return <RadixButton type="button" size={size} className={className}
    variant={variant ?? (primary ? 'solid' : props['aria-pressed'] ? 'soft' : 'surface')}
    color={primary || props['aria-pressed'] ? 'red' : 'gray'} {...props}/>
}

type IconButtonProps = Omit<ComponentProps<typeof RadixIconButton>, 'children' | 'aria-label'> & {
  label: string
  icon: typeof PlusIcon
  showLabel?: boolean
}

export function IconButton({ icon: Icon, label, title, className, variant, size = '2', showLabel = false, ...props }: IconButtonProps) {
  const primary = className?.split(' ').includes('primary')
  const active = props['aria-pressed'] === true
  const Control = showLabel ? RadixButton : RadixIconButton
  return <Control type="button" size={size} className={className}
    aria-label={label} title={title ?? label}
    variant={variant ?? (primary ? 'solid' : active ? 'soft' : 'surface')}
    color={primary || active ? 'red' : 'gray'} {...props}>
    <Icon width={17} height={17} aria-hidden="true"/>
    {showLabel && label}
  </Control>
}

export function LabelLanguageSelect({ value, onChange }: {
  value: import('./ppt').LabelLanguage
  onChange: (language: import('./ppt').LabelLanguage) => void
}) {
  return <label className="label-language">标注语言
    <select aria-label="标注语言" value={value} onChange={event => onChange(event.target.value as import('./ppt').LabelLanguage)}>
      <option value="zh">简体中文</option>
      <option value="en">English</option>
      <option value="zhHant">繁體中文</option>
    </select>
  </label>
}
