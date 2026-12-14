import Link from 'next/link'
import { AuthShell } from '@/components/auth-shell'

export default function SignUpSuccessPage() {
  return (
    <AuthShell title="Check your email" subtitle="We sent a confirmation link. Open it to activate your account, then sign in to start scanning.">
      <Link href="/auth/login" className="text-sm text-primary underline-offset-4 hover:underline">
        Back to sign in
      </Link>
    </AuthShell>
  )
}
