import { extractProfileFromCv } from '@/lib/gemini'
import { getSessionContext, unauthorized } from '@/lib/session'

export const maxDuration = 60

const MAX_BYTES = 5 * 1024 * 1024

const clean = (items: string[], max: number, len = 40) =>
  [...new Set(items.map((s) => s.trim().slice(0, len)).filter(Boolean))].slice(0, max)

/**
 * Reads a CV (PDF) and returns SUGGESTED profile fields.
 * Nothing is saved here and the file is never stored: the user reviews the
 * suggestions in the profile form and presses Save.
 */
export async function POST(request: Request) {
  const { user } = await getSessionContext()
  if (!user) return unauthorized()

  const form = await request.formData().catch(() => null)
  const file = form?.get('cv')
  if (!(file instanceof File)) return Response.json({ error: 'Attach a PDF file' }, { status: 400 })
  if (file.size === 0 || file.size > MAX_BYTES) {
    return Response.json({ error: 'PDF must be between 1 byte and 5 MB' }, { status: 400 })
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  // Do not trust the filename or browser MIME type: check the PDF magic bytes.
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
    return Response.json({ error: 'That does not look like a PDF' }, { status: 400 })
  }

  try {
    const cv = await extractProfileFromCv(bytes)
    return Response.json({
      full_name: cv.full_name?.trim().slice(0, 100) || null,
      headline: cv.headline.trim().slice(0, 160),
      location: cv.location?.trim().slice(0, 100) || null,
      skills: clean(cv.skills, 20),
      tech_stack: clean(cv.tech_stack, 25),
      interests: clean(cv.interests, 10),
      past_projects: cv.past_projects.trim().slice(0, 3000),
      cv_summary: cv.cv_summary.trim().slice(0, 4000),
    })
  } catch (error) {
    console.error('[nuriopps] cv import failed', error)
    return Response.json({ error: 'Could not read that CV. Try a text-based PDF under 5 MB.' }, { status: 502 })
  }
}
