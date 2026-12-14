import Link from 'next/link'
import { AuthShell } from '@/components/auth-shell'

export default function AuthErrorPage() {
  return (
    <AuthShell title="Authentication failed" subtitle="The link may have expired or already been used. Please sign in again or request a new link.">
      <Link href="/auth/login" className="text-sm text-primary underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </AuthShell>
  )
}
