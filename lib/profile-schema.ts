import { z } from 'zod'
import { LINKEDIN_RE } from '@/lib/card'

const tagList = z.array(z.string().trim().min(1).max(40)).max(30)

export const profileSchema = z
  .object({
    full_name: z.string().trim().max(100).nullable(),
    location: z.string().trim().max(100).nullable(),
    headline: z.string().trim().max(160).nullable(),
    skills: tagList,
    tech_stack: tagList,
    interests: tagList,
    past_projects: z.string().trim().max(3000).nullable(),
    cv_summary: z
      .string()
      .trim()
      .max(6000)
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    telegram_enabled: z.boolean(),
    telegram_chat_id: z
      .string()
      .trim()
      .regex(/^-?\d{4,20}$|^@[A-Za-z0-9_]{4,32}$/, 'Invalid Telegram chat ID')
      .nullable()
      .or(z.literal('').transform(() => null)),
    email_digest_enabled: z.boolean(),
    digest_email: z.email().nullable().or(z.literal('').transform(() => null)),
    card_enabled: z.boolean(),
    card_looking_for: z
      .string()
      .trim()
      .max(240)
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    linkedin_url: z
      .string()
      .trim()
      .regex(LINKEDIN_RE, 'Use a full LinkedIn profile URL, e.g. https://www.linkedin.com/in/your-name')
      .nullable()
      .or(z.literal('').transform(() => null)),
  })
  .partial()
  .strict()
