import { useState } from 'react'

export function DimensionField({ label, value, min, max, disabled, onCommit }: {
  label: string; value: number; min: number; max: number; disabled?: boolean; onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<string>()
  return <label>{label}<input type="number" step=".001" min={min} max={max} disabled={disabled}
    value={draft ?? value.toFixed(3)}
    onChange={event => {
      setDraft(event.currentTarget.value)
      const rounded = Math.round(event.currentTarget.valueAsNumber * 1000) / 1000
      if (Number.isFinite(rounded) && rounded >= min && rounded <= max &&
          Math.abs(rounded - value) > 1e-8) onCommit(rounded)
    }}
    onBlur={() => setDraft(undefined)}
    onKeyDown={event => {
      if (event.key === 'Enter') event.currentTarget.blur()
      if (event.key === 'Escape') {
        event.stopPropagation()
        event.currentTarget.blur()
      }
    }}/></label>
}
