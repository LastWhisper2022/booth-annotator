import { Button as ShadcnButton } from './components/ui/button'
import { cn } from './lib/utils'
import type { ComponentProps } from 'react'
import type { PlusIcon } from '@radix-ui/react-icons'

type ButtonProps = Omit<ComponentProps<typeof ShadcnButton>, 'variant' | 'size'> & {
  variant?: 'surface' | 'soft' | 'solid' | 'ghost'
  size?: '1' | '2'
  danger?: boolean
}

function buttonVariant({ className, variant, danger, 'aria-pressed': pressed }: ButtonProps) {
  if (danger) return 'destructive'
  if (variant === 'ghost') return 'ghost'
  if (variant === 'solid' || className?.split(' ').includes('primary')) return 'default'
  if (pressed || variant === 'soft') return 'secondary'
  return 'outline'
}

export function Button({ className, variant, size = '2', danger, ...props }: ButtonProps) {
  return <ShadcnButton type="button" size={size === '1' ? 'sm' : 'default'}
    className={cn('ui-button', className)} data-danger={danger || undefined}
    variant={buttonVariant({ className, variant, danger, ...props })} {...props}/>
}

type IconButtonProps = Omit<ButtonProps, 'children' | 'aria-label'> & {
  label: string
  icon: typeof PlusIcon
  showLabel?: boolean
}

export function IconButton({ icon: Icon, label, title, className, variant, size = '2', showLabel = false, danger, ...props }: IconButtonProps) {
  return <ShadcnButton type="button"
    size={showLabel ? (size === '1' ? 'sm' : 'default') : (size === '1' ? 'icon-sm' : 'icon')}
    className={cn(showLabel ? 'ui-button' : 'ui-icon-button', className)}
    aria-label={label} title={title ?? label} data-danger={danger || undefined}
    variant={buttonVariant({ className, variant, danger, ...props })} {...props}>
    <Icon width={17} height={17} aria-hidden="true"/>
    {showLabel && label}
  </ShadcnButton>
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
