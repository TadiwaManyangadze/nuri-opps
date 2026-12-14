'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/supabase/client'
import { buildPlan, emptyPrep } from '@/lib/prep'
import type { Opportunity } from '@/lib/types'
import { AccountMenu } from './account-menu'
import { AppShell, type ViewKey } from './app-shell'
import { BriefingCard } from './briefing-card'
import { CalendarView } from './calendar-view'
import { CleanupDialog } from './cleanup-dialog'
import { CvDialog } from './cv-dialog'
import { DEFAULT_FILTERS, FilterToolbar, type Filters } from './filter-toolbar'
import { InsightsView } from './insights-view'
import { InspectorDrawer } from './inspector-drawer'
import { KanbanBoard } from './kanban-board'
import { OpportunityCard } from './opportunity-card'
import { PrepView } from './prep-room'
import { useNow } from './primitives'
import { ProfileModal, type ProfileWithMeta } from './profile-modal'
import { formatScanTime, ScanButton, ScanPanel, useScan } from './scan'
import { StatStrip } from './stat-strip'
import { useOpportunities } from './use-opportunities'

const TITLES: Record<ViewKey, string> = { feed: 'Opportunities', kanban: 'Pipeline', prep: 'Prep room', calendar: 'Calendar', insights: 'Insights' }
const DAY = 86_400_000

export function Dashboard({
  initialOpportunities,
  initialProfile,
  userEmail,
}: {
  initialOpportunities: Opportunity[]
  initialProfile: ProfileWithMeta
  userEmail: string | null
}) {
  const router = useRouter()
  const now = useNow()
  const { opportunities, update, regeneratePitch, rescore, refresh } = useOpportunities(initialOpportunities)
  const [profile, setProfile] = useState(initialProfile)
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [view, setView] = useState<ViewKey>('feed')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [prepId, setPrepId] = useState<string | null>(null)
  const [freshRoomId, setFreshRoomId] = useState<string | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [cvOpen, setCvOpen] = useState(false)
  const [cleanupOpen, setCleanupOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [removingDemo, setRemovingDemo] = useState(false)

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  async function onScanComplete() {
    await refresh()
    const res = await fetch('/api/profile')
    if (res.ok) setProfile(await res.json())
  }
  const { scan, scanning, run, dismiss } = useScan(onScanComplete)

  const demoCount = opportunities.filter((o) => o.source === 'sample').length

  const filtered = useMemo(() => {
    const q = filters.query.trim().toLowerCase()
    const list = opportunities.filter((o) => {
      if (filters.category !== 'All' && o.category !== filters.category) return false
      if (filters.scope !== 'All' && o.location_mode !== filters.scope) return false
      if (o.fit_score < filters.minFit) return false
      if (filters.savedOnly && !o.saved) return false
      if (!q) return true
      return [o.title, o.organizer ?? '', ...o.requirements].some((t) => t.toLowerCase().includes(q))
    })
    const deadlineValue = (o: Opportunity) => (o.deadline ? new Date(o.deadline).getTime() : Number.MAX_SAFE_INTEGER)
    return list.sort((a, b) => {
      if (filters.sort === 'fit') return b.fit_score - a.fit_score
      if (filters.sort === 'newest') return new Date(b.discovered_at).getTime() - new Date(a.discovered_at).getTime()
      return deadlineValue(a) - deadlineValue(b)
    })
  }, [opportunities, filters])

  const counts = useMemo(
    () => ({
      feed: opportunities.length,
      kanban: opportunities.filter((o) => o.status === 'shortlisted' || o.status === 'drafting').length,
      prep: opportunities.filter((o) => o.source !== 'sample' && o.prep !== null && o.status !== 'submitted' && o.status !== 'won').length,
      calendar: now
        ? opportunities.filter((o) => {
            if (!o.deadline || o.status === 'submitted' || o.status === 'won') return false
            const ms = new Date(o.deadline).getTime() - now
            return ms > 0 && ms < 7 * DAY
          }).length
        : 0,
    }),
    [opportunities, now],
  )

  const selected = opportunities.find((o) => o.id === selectedId) ?? null
  const showFilters = view !== 'insights' && view !== 'prep'

  async function signOut() {
    await createClient().auth.signOut()
    router.push('/auth/login')
    router.refresh()
  }

  /** Creates the room (plan counted back from the deadline) and moves a new find into your pipeline. */
  async function startRoom(id: string) {
    const opp = opportunities.find((o) => o.id === id)
    if (!opp) return
    if (!opp.prep) {
      const prep = { ...emptyPrep(), tasks: buildPlan(opp.category, opp.deadline, Date.now()) }
      await update(id, opp.status === 'discovered' ? { prep, status: 'shortlisted' } : { prep })
      setFreshRoomId(id) // a brand-new room reads the official page for you
    }
    setSelectedId(null)
    setPrepId(id)
    setView('prep')
  }

  async function removeDemo() {
    setRemovingDemo(true)
    try {
      await fetch('/api/opportunities/samples', { method: 'DELETE' })
      await refresh()
    } finally {
      setRemovingDemo(false)
    }
  }

  const account = (
    <AccountMenu
      name={profile.full_name}
      email={userEmail}
      cvUpdatedAt={profile.cv_updated_at}
      onOpenProfile={() => setProfileOpen(true)}
      onOpenCv={() => setCvOpen(true)}
      onCleanup={() => setCleanupOpen(true)}
      onSignOut={signOut}
    />
  )

  const topbar = (
    <>
      {showFilters ? (
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search opportunities"
            placeholder="Search title, organizer, requirement"
            value={filters.query}
            onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
            className="h-9 pl-9"
          />
        </div>
      ) : (
        <div className="flex-1" />
      )}
      <span className="hidden text-xs text-muted-foreground md:inline">Last scan: {formatScanTime(profile.last_scan_at)}</span>
      <ScanButton scanning={scanning} onClick={run} />
    </>
  )

  return (
    <AppShell view={view} onView={setView} counts={counts} account={account} topbar={topbar}>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl text-foreground md:text-4xl">{TITLES[view]}</h1>
        <p className="text-sm text-muted-foreground">
          {view === 'insights'
            ? 'How your search is going, and how well the scanner is working.'
            : view === 'prep'
              ? 'Plan, team and submission for the opportunities you are going after.'
              : view === 'calendar'
                ? 'Every deadline on one page.'
              : `${filtered.length} of ${opportunities.length} shown · Last scan ${formatScanTime(profile.last_scan_at)}`}
        </p>
      </div>

      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary px-4 py-2.5 text-sm text-foreground">
          {notice}
          <button type="button" onClick={() => setNotice(null)} className="text-muted-foreground hover:text-foreground" aria-label="Dismiss message">
            <X className="size-4" />
          </button>
        </div>
      )}

      {scan && <ScanPanel scan={scan} onDismiss={dismiss} />}

      {demoCount > 0 && (
        <div role="note" className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{demoCount} sample opportunities</span> are shown so you can explore. They are marked “Demo” and never counted in your numbers.
          </p>
          <Button variant="outline" size="sm" onClick={removeDemo} disabled={removingDemo}>
            {removingDemo ? 'Removing…' : 'Remove samples'}
          </Button>
        </div>
      )}

      {view === 'feed' && <StatStrip opportunities={opportunities} />}
      {showFilters && <BriefingCard opportunities={opportunities} onOpen={setSelectedId} />}
      {showFilters && (
        <FilterToolbar
          filters={filters}
          onChange={(f) => setFilters((prev) => ({ ...prev, ...f }))}
          onReset={() => setFilters(DEFAULT_FILTERS)}
          resultCount={filtered.length}
        />
      )}

      {view === 'insights' ? (
        <InsightsView opportunities={opportunities} />
      ) : view === 'prep' ? (
        <PrepView
          opportunities={opportunities}
          selectedId={prepId}
          onSelect={setPrepId}
          onUpdate={update}
          onStart={startRoom}
          autoReadId={freshRoomId}
          onOpenDetails={setSelectedId}
          cardSlug={profile.card_enabled ? profile.card_slug : null}
        />
      ) : view === 'calendar' ? (
        <CalendarView opportunities={filtered} onOpen={setSelectedId} />
      ) : view === 'kanban' ? (
        <KanbanBoard opportunities={filtered} onMove={(id, status) => update(id, { status })} onOpen={setSelectedId} />
      ) : opportunities.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-input px-6 py-16 text-center">
          <div className="flex max-w-sm flex-col gap-1.5">
            <p className="text-base font-semibold text-foreground">Nothing here yet</p>
            <p className="text-sm text-muted-foreground">Run your first scan to pull in hackathons, certifications and research calls that fit you. Adding your CV first makes the matching sharper.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <ScanButton scanning={scanning} onClick={run} />
            <Button variant="outline" onClick={() => setCvOpen(true)}>
              Add your CV
            </Button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-input p-12 text-center">
          <p className="text-sm font-medium text-foreground">No opportunities match these filters</p>
          <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className="text-sm text-primary underline-offset-4 hover:underline">
            Reset filters
          </button>
        </div>
      ) : (
        <section aria-label="Opportunity feed" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((opp) => (
            <OpportunityCard key={opp.id} opp={opp} onOpen={() => setSelectedId(opp.id)} onToggleSave={() => update(opp.id, { saved: !opp.saved })} />
          ))}
        </section>
      )}

      <InspectorDrawer opp={selected} onClose={() => setSelectedId(null)} onUpdate={update} onRegenerate={regeneratePitch} onRescore={rescore} onOpenPrep={startRoom} />
      <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} profile={profile} onSaved={setProfile} />
      <CvDialog
        open={cvOpen}
        onOpenChange={setCvOpen}
        profile={profile}
        onSaved={(p, message) => {
          setProfile(p)
          setNotice(message)
        }}
      />
      <CleanupDialog
        open={cleanupOpen}
        onOpenChange={setCleanupOpen}
        onDone={async (removed) => {
          await refresh()
          setNotice(removed === 0 ? 'No duplicates found.' : `Removed ${removed} duplicate ${removed === 1 ? 'copy' : 'copies'}.`)
        }}
      />
    </AppShell>
  )
}
