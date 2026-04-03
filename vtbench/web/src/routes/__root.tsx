import { createRootRoute } from '@tanstack/react-router'
import { Toaster } from '@/components/ui/sonner'
import { AppShell } from '@/components/app/AppShell'

export const Route = createRootRoute({
  component: () => (
    <>
      <AppShell />
      <Toaster richColors closeButton />
    </>
  ),
})