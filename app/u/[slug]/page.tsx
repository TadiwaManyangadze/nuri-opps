import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArrowUpRight, MapPin, Users } from 'lucide-react'
import { getPublicCard } from '@/lib/public-card'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const card = await getPublicCard((await params).slug)
  if (!card) return { title: 'Builder card' }
  const title = `${card.full_name ?? 'Builder'} · NuriOpps builder card`
  const description = card.headline ?? 'Builder profile'
  return {
    title,
    description,
    // Personal tool: keep cards out of search engines. LinkedIn link previews still work.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: 'profile' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

function Tags({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <section className="flex flex-col gap-2" aria-label={label}>
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</h2>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((t) => (
          <li key={t} className="rounded-md border border-border bg-secondary px-2.5 py-1 text-sm text-foreground">
            {t}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default async function PublicCardPage({ params }: Props) {
  const card = await getPublicCard((await params).slug)
  if (!card) notFound()

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col justify-center gap-6 px-4 py-10">
      <article className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-6 md:p-8">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold text-balance text-foreground">{card.full_name ?? 'Builder'}</h1>
          {card.headline && <p className="text-base leading-relaxed text-pretty text-muted-foreground">{card.headline}</p>}
          {card.location && (
            <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-4" aria-hidden="true" />
              {card.location}
            </p>
          )}
        </header>

        {card.card_looking_for && (
          <section className="flex gap-3 rounded-xl border border-primary/40 bg-primary/10 p-4" aria-label="Looking for">
            <Users className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold text-foreground">Looking for teammates</h2>
              <p className="text-sm leading-relaxed text-foreground">{card.card_looking_for}</p>
            </div>
          </section>
        )}

        <Tags label="Skills" items={card.skills} />
        <Tags label="Tech stack" items={card.tech_stack} />
        <Tags label="Interests" items={card.interests} />

        {card.linkedin_url && (
          <a
            href={card.linkedin_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 w-fit items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Connect on LinkedIn
            <ArrowUpRight className="size-4" aria-hidden="true" />
            <span className="sr-only"> (opens in new tab)</span>
          </a>
        )}
      </article>
      <p className="text-center text-xs text-muted-foreground">Built with NuriOpps</p>
    </main>
  )
}
