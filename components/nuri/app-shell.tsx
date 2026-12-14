'use client'

import { useState, type ReactNode } from 'react'
import { BarChart3, CalendarDays, ClipboardCheck, Columns3, LayoutList, Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { Logomark, Wordmark } from './brand'

export type ViewKey = 'feed' | 'kanban' | 'prep' | 'calendar' | 'insights'

export const NAV: { key: ViewKey; label: string; icon: typeof LayoutList }[] = [
  { key: 'feed', label: 'Opportunities', icon: LayoutList },
  { key: 'kanban', label: 'Pipeline', icon: Columns3 },
  { key: 'prep', label: 'Prep room', icon: ClipboardCheck },
  { key: 'calendar', label: 'Calendar', icon: CalendarDays },
  { key: 'insights', label: 'Insights', icon: BarChart3 },
]

function SidebarBody({
  view,
  onView,
  counts,
  account,
}: {
  view: ViewKey
  onView: (v: ViewKey) => void
  counts: Partial<Record<ViewKey, number>>
  account: ReactNode
}) {
  return (
    <div className="flex h-full flex-col gap-6 p-3">
      <div className="flex items-center gap-2.5 px-2 pt-2">
        <Logomark />
        <Wordmark />
      </div>

      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {NAV.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => onView(key)}
            aria-current={view === key ? 'page' : undefined}
            className={cn(
              'nuri-row relative flex h-9 w-full cursor-pointer items-center gap-3 rounded-md px-2.5 text-sm font-medium text-muted-foreground outline-none',
              'hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
              'aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-foreground',
              'before:absolute before:top-2 before:bottom-2 before:left-0 before:w-0.5 before:rounded-full aria-[current=page]:before:bg-primary',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
            {counts[key] !== undefined && counts[key]! > 0 && (
              <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">{counts[key]}</span>
            )}
          </button>
        ))}
      </nav>

      <div className="mt-auto border-t border-sidebar-border pt-3">{account}</div>
    </div>
  )
}

export function AppShell({
  view,
  onView,
  counts,
  account,
  topbar,
  children,
}: {
  view: ViewKey
  onView: (v: ViewKey) => void
  counts: Partial<Record<ViewKey, number>>
  account: ReactNode
  topbar: ReactNode
  children: ReactNode
}) {
  const [navOpen, setNavOpen] = useState(false)

  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-svh border-r border-sidebar-border bg-sidebar lg:block" aria-label="Sidebar">
        <SidebarBody view={view} onView={onView} counts={counts} account={account} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background px-4 md:px-8">
          <Button variant="ghost" size="icon" className="size-9 lg:hidden" onClick={() => setNavOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-3">{topbar}</div>
        </header>

        <main id="main" className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>

      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw] bg-sidebar p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBody
            view={view}
            onView={(v) => {
              onView(v)
              setNavOpen(false)
            }}
            counts={counts}
            account={account}
          />
        </SheetContent>
      </Sheet>
    </div>
  )
}
