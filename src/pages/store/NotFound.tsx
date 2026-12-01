import { Mascot } from '@/components/brand/Mascot'
import { ButtonLink } from '@/components/ui'

export default function StoreNotFound() {
  return (
    <div className="shell pt-16 text-center">
      <Mascot pose="confused" width={170} className="mx-auto" />
      <h1 className="mt-4 text-[clamp(1.8rem,calc(1.3rem+1.6vw),2.6rem)]">Página não encontrada.</h1>
      <p className="mt-2 text-muted">O endereço pode ter mudado. Que tal ver o que está no catálogo?</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <ButtonLink to="/catalogo">Ver cartas</ButtonLink>
        <ButtonLink to="/" variant="outline">Ir para o início</ButtonLink>
      </div>
    </div>
  )
}
