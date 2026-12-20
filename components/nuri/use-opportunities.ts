'use client'

import useSWR from 'swr'
import type { Opportunity } from '@/lib/types'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Failed to load')
  return res.json()
}

export function useOpportunities(fallbackData: Opportunity[]) {
  const swr = useSWR<Opportunity[]>('/api/opportunities', fetcher, {
    fallbackData,
    revalidateOnFocus: true, // picks up steps you ticked off from Telegram
    focusThrottleInterval: 15_000,
  })

  async function update(id: string, patch: Partial<Pick<Opportunity, 'status' | 'saved' | 'checked_requirements' | 'tailored_pitch' | 'prep'>>) {
    await swr.mutate(
      async (current) => {
        const res = await fetch(`/api/opportunities/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        })
        if (!res.ok) throw new Error('Update failed')
        const updated: Opportunity = await res.json()
        return (current ?? []).map((o) => (o.id === id ? updated : o))
      },
      {
        optimisticData: (current) => (current ?? []).map((o) => (o.id === id ? { ...o, ...patch } : o)),
        rollbackOnError: true,
        revalidate: false,
      },
    )
  }

  async function regeneratePitch(id: string) {
    const res = await fetch(`/api/opportunities/${id}/pitch`, { method: 'POST' })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      throw new Error(body.error ?? 'Could not generate pitch')
    }
    const updated: Opportunity = await res.json()
    await swr.mutate((current) => (current ?? []).map((o) => (o.id === id ? updated : o)), { revalidate: false })
  }

  async function rescore(id: string) {
    const res = await fetch(`/api/opportunities/${id}/rescore`, { method: 'POST' })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      throw new Error(body.error ?? 'Could not re-score')
    }
    const updated: Opportunity = await res.json()
    await swr.mutate((current) => (current ?? []).map((o) => (o.id === id ? updated : o)), { revalidate: false })
  }

  return { opportunities: swr.data ?? [], update, regeneratePitch, rescore, refresh: () => swr.mutate() }
}
