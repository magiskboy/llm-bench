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
    <div className="min-h-dvh w-full bg-muted/20">
      <div className="flex min-h-dvh w-full flex-col md:flex-row">
        <aside
          className={cn(
            'shrink-0 border-b md:w-56 md:border-b-0 md:border-r',
            'bg-muted/40 md:bg-muted/30',
          )}
        >
          <div className="flex h-full flex-col p-4 md:w-56">
            <div className="px-1 py-1">
              <div className="text-sm font-semibold leading-none tracking-tight">VTBench</div>
              <div className="mt-1 text-xs text-muted-foreground">Benchmark console</div>
            </div>
            <Separator className="my-3" />
            <nav className="flex flex-row flex-wrap gap-1 md:flex-col md:flex-nowrap">
              {navItems.map((item) => {
                const Icon = item.icon
                const isActive = pathname === item.to || (item.to !== '/' && pathname.startsWith(item.to))
                return (
                  <Button
                    key={item.to}
                    asChild
                    variant={isActive ? 'secondary' : 'ghost'}
                    size="sm"
                    className={cn('justify-start gap-2 md:w-full', isActive && 'font-medium')}
                  >
                    <Link to={item.to}>
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </Link>
                  </Button>
                )
              })}
            </nav>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 lg:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
