'use client'

import { ChevronsUpDown, Copy, FileText, LogOut, Palette, UserRound } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { normalizeTheme, THEMES } from '@/lib/themes'
import { useTheme } from './use-theme'

export function initialsOf(name: string | null | undefined, email: string | null | undefined) {
  const source = (name ?? '').trim() || (email ?? '').split('@')[0] || 'You'
  const parts = source.split(/[\s._-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : source.slice(0, 2)
  return letters.toUpperCase()
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

export function AccountMenu({
  name,
  email,
  cvUpdatedAt,
  onOpenProfile,
  onOpenCv,
  onCleanup,
  onSignOut,
  side = 'top',
}: {
  name: string | null
  email: string | null
  cvUpdatedAt: string | null
  onOpenProfile: () => void
  onOpenCv: () => void
  onCleanup: () => void
  onSignOut: () => void
  side?: 'top' | 'bottom' | 'right'
}) {
  const { theme, setTheme } = useTheme()
  const display = (name ?? '').trim() || email || 'Your account'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-transparent p-2 text-left outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-sidebar-accent"
        aria-label="Account menu"
      >
        <Avatar className="size-8">
          <AvatarFallback>{initialsOf(name, email)}</AvatarFallback>
        </Avatar>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium text-foreground">{display}</span>
          {email && name?.trim() && <span className="truncate text-xs text-muted-foreground">{email}</span>}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownMenuTrigger>

      <DropdownMenuContent side={side} align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Signed in as {email ?? display}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onOpenProfile}>
          <UserRound aria-hidden="true" />
          My profile
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onOpenCv}>
          <FileText aria-hidden="true" />
          CV assistant
          <span className="ml-auto text-xs text-muted-foreground">{cvUpdatedAt ? `Updated ${formatDate(cvUpdatedAt)}` : 'Add your CV'}</span>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Palette aria-hidden="true" />
            Theme
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(normalizeTheme(String(v)))}>
              {THEMES.map((t) => (
                <DropdownMenuRadioItem key={t.id} value={t.id}>
                  <span className="flex size-4 overflow-hidden rounded-full border border-border" aria-hidden="true">
                    <span className="w-1/2" style={{ background: t.swatch[0] }} />
                    <span className="w-1/2" style={{ background: t.swatch[1] }} />
                  </span>
                  <span className="flex flex-col leading-tight">
                    {t.label}
                    <span className="text-xs text-muted-foreground">{t.hint}</span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onCleanup}>
          <Copy aria-hidden="true" />
          Remove duplicates
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onSignOut}>
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
