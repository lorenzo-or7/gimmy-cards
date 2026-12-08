import { useNavigate } from 'react-router-dom'
import { useAuth, useBackend } from '@/app/providers'
import { Mascot } from '@/components/brand/Mascot'
import { Button } from '@/components/ui'
import { AuthShell } from './AuthShell'

/** Signed in, but not part of the team. The database refuses every call anyway. */
export default function NoAccess() {
  const backend = useBackend()
  const { profile, session } = useAuth()
  const nav = useNavigate()
  return (
    <AuthShell title="Acesso não liberado">
      <div className="text-center">
        <Mascot pose="confused" width={120} motion="rise" className="mx-auto" />
        <p className="mt-4 text-[15px] text-muted">
          A conta <strong className="text-ink">{session?.email ?? profile?.full_name}</strong> ainda não faz parte da equipe Gimmy Cards. Peça para um administrador liberar o seu acesso em Configurações.
        </p>
        <Button
          variant="outline"
          className="mt-6 w-full"
          onClick={async () => {
            await backend.auth.signOut()
            nav('/entrar', { replace: true })
          }}
        >
          Sair e entrar com outra conta
        </Button>
      </div>
    </AuthShell>
  )
}
