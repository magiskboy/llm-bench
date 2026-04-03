import * as React from 'react'
import { Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type Row = { key: string; value: string }

function toRows(obj: Record<string, string> | undefined): Row[] {
  const entries = Object.entries(obj ?? {})
  return entries.length ? entries.map(([key, value]) => ({ key, value })) : [{ key: '', value: '' }]
}

function toObject(rows: Row[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const r of rows) {
    const k = r.key.trim()
    if (!k) continue
    out[k] = r.value
  }
  return out
}

export function KeyValueEditor({
  value,
  onChange,
  className,
}: {
  value?: Record<string, string>
  onChange: (next: Record<string, string>) => void
  className?: string
}) {
  const [rows, setRows] = React.useState<Row[]>(() => toRows(value))

  React.useEffect(() => {
    setRows(toRows(value))
  }, [value])

  function update(next: Row[]) {
    setRows(next)
    onChange(toObject(next))
  }

  return (
    <div className={cn('space-y-2', className)}>
      {rows.map((r, idx) => (
        <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Input
            placeholder="Header name"
            value={r.key}
            onChange={(e) => {
              const next = rows.slice()
              next[idx] = { ...next[idx], key: e.target.value }
              update(next)
            }}
          />
          <Input
            placeholder="Header value"
            value={r.value}
            onChange={(e) => {
              const next = rows.slice()
              next[idx] = { ...next[idx], value: e.target.value }
              update(next)
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              const next = rows.filter((_, i) => i !== idx)
              update(next.length ? next : [{ key: '', value: '' }])
            }}
            aria-label="Remove row"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => update([...rows, { key: '', value: '' }])}
        >
          Add header
        </Button>
      </div>
    </div>
  )
}

