import { ImageResponse } from 'next/og'
import { getPublicCard } from '@/lib/public-card'

export const alt = 'Builder card'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const BG = '#060a14'
const CARD = '#0e1526'
const CREAM = '#e8edf7'
const BLUE = '#5eead4'
const MUTED = '#a3b0c8'

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const card = await getPublicCard((await params).slug)
  const name = card?.full_name || 'Builder'
  const tags = [...(card?.tech_stack ?? []), ...(card?.skills ?? [])].slice(0, 8)

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: BG, padding: 56, fontFamily: 'sans-serif' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '100%',
            background: CARD,
            border: '2px solid #243049',
            borderRadius: 32,
            padding: 56,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', color: BLUE, fontSize: 28, letterSpacing: 2 }}>NURIOPPS · BUILDER CARD</div>
            <div style={{ display: 'flex', color: CREAM, fontSize: 76, fontWeight: 700, marginTop: 24, lineHeight: 1.05 }}>{name}</div>
            {card?.headline && (
              <div style={{ display: 'flex', color: MUTED, fontSize: 34, marginTop: 20, lineHeight: 1.3 }}>
                {card.headline.slice(0, 120)}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {card?.card_looking_for && (
              <div style={{ display: 'flex', color: BLUE, fontSize: 30, marginBottom: 24 }}>
                {`Looking for: ${card.card_looking_for.slice(0, 90)}`}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              {tags.map((t) => (
                <div
                  key={t}
                  style={{
                    display: 'flex',
                    color: CREAM,
                    fontSize: 26,
                    background: '#16213a',
                    border: '1px solid #243049',
                    borderRadius: 12,
                    padding: '8px 18px',
                    marginRight: 12,
                    marginBottom: 12,
                  }}
                >
                  {t}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  )
}
