import { useState } from 'react'

export function DimensionField({ label, value, min, max, disabled, precision = 3, onCommit }: {
  label: string; value: number; min: number; max: number; disabled?: boolean; precision?: number; onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<string>()
  const scale = 10 ** precision
  return <label>{label}<input type="number" step={1 / scale} min={min} max={max} disabled={disabled}
    value={draft ?? value.toFixed(precision)}
    onChange={event => {
      setDraft(event.currentTarget.value)
      const rounded = Math.round(event.currentTarget.valueAsNumber * scale) / scale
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
