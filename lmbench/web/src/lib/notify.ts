import { toast } from 'sonner'

export function toastError(err: unknown, fallback = 'Something went wrong') {
  const msg = err instanceof Error ? err.message : fallback
  toast.error(msg)
}

export function toastSuccess(message: string) {
  toast.success(message)
}

