import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { FlaskConical, GitBranch, Home, PlayCircle, Stethoscope } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

const navItems = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/llm-endpoints', label: 'LLM Endpoints', icon: FlaskConical },
  { to: '/pipelines', label: 'Pipelines', icon: GitBranch },
  { to: '/runs', label: 'Runs', icon: PlayCircle },
  { to: '/health', label: 'Health', icon: Stethoscope },
] as const

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 py-6 md:grid-cols-[240px_1fr]">
        <aside className="rounded-xl border bg-card p-3">
          <div className="px-2 py-2">
            <div className="text-sm font-medium leading-none">VTBench</div>
            <div className="mt-1 text-xs text-muted-foreground">LLM benchmarking console</div>
          </div>
          <Separator className="my-3" />
          <nav className="grid gap-1">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = pathname === item.to || (item.to !== '/' && pathname.startsWith(item.to))
              return (
                <Button
                  key={item.to}
                  asChild
                  variant={isActive ? 'secondary' : 'ghost'}
                  className={cn('justify-start gap-2', isActive && 'font-medium')}
                >
                  <Link to={item.to}>
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                </Button>
              )
            })}
          </nav>
        </aside>

        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

