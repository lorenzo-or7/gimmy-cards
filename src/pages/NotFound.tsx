import { ButtonLink, EmptyState } from '@/components/ui'

export default function NotFound() {
  return (
    <div className="pt-10">
      <EmptyState title="Página não encontrada" mascot="confused" action={<ButtonLink to="/painel">Voltar para a visão geral</ButtonLink>}>
        O endereço pode ter mudado. Use o menu para continuar.
      </EmptyState>
    </div>
  )
}
