import * as DropdownMenu from '@radix-ui/themes/components/dropdown-menu'
import { IconButton } from './ui'
import { ClockIcon, CounterClockwiseClockIcon, ReloadIcon } from '@radix-ui/react-icons'

export type HistoryState = { labels: string[]; cursor: number; go: (index: number) => void }

export function HistoryControls({ labels, cursor, go, disabled }: HistoryState & { disabled: boolean }) {
  return <div className="history-controls" role="group" aria-label="操作历史">
    <IconButton size="1" variant="ghost" disabled={disabled || cursor === 0} onClick={() => go(cursor - 1)}
      label="撤销" icon={CounterClockwiseClockIcon} title="撤销（Ctrl/⌘ + Z）"/>
    <IconButton size="1" variant="ghost" disabled={disabled || cursor === labels.length - 1} onClick={() => go(cursor + 1)}
      label="重做" icon={ReloadIcon} title="重做（Ctrl/⌘ + Shift + Z）"/>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger><IconButton showLabel size="1" variant="ghost" disabled={disabled} label="历史记录" icon={ClockIcon}/></DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="history-menu">
        <DropdownMenu.Label>当前画布的操作记录</DropdownMenu.Label>
        {[...labels].reverse().map((label, index) => {
          const step = labels.length - 1 - index
          return <DropdownMenu.Item key={step} aria-current={step === cursor ? 'step' : undefined}
            onSelect={() => go(step)}>{step === cursor && <span aria-hidden="true">✓ </span>}{label}</DropdownMenu.Item>
        })}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  </div>
}
