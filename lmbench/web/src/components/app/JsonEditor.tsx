import * as React from 'react'

import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

export function JsonEditor({
  value,
  onChange,
  className,
  placeholder = '{\n  \n}',
  disabled = false,
}: {
  value: Record<string, unknown> | undefined
  onChange: (next: Record<string, unknown>) => void
  className?: string
  placeholder?: string
  disabled?: boolean
}) {
  const [text, setText] = React.useState(() => (value ? JSON.stringify(value, null, 2) : ''))
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    setText(value ? JSON.stringify(value, null, 2) : '')
    setError(null)
  }, [value])

  function handleChange(nextText: string) {
    setText(nextText)
    if (!nextText.trim()) {
      setError(null)
      onChange({})
      return
    }
    try {
      const parsed = JSON.parse(nextText)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('Must be a JSON object')
        return
      }
      setError(null)
      onChange(parsed as Record<string, unknown>)
    } catch {
      setError('Invalid JSON')
    }
  }

  return (
    <div className={cn('w-full space-y-1.5', className)}>
      <Textarea
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder}
        className="min-h-40 w-full font-mono text-xs"
        disabled={disabled}
      />
      {error ? <div className="text-xs text-destructive">{error}</div> : null}
    </div>
  )
}

