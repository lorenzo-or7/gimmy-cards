/** Community raffles: the five official milestones and the official art. No counts, dates or winners are invented. */
import { useEffect } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { CircleCheck, Gift, Users } from 'lucide-react'
import { Mascot } from '@/components/brand/Mascot'
import { cx } from '@/components/ui'
import { RAFFLES, WHATSAPP_GROUP_URL } from '@/lib/store'

const fmt = new Intl.NumberFormat('pt-BR')

export function RaffleGrid({ compact }: { compact?: boolean }) {
  const reduce = useReducedMotion()
  return (
    <ol className={cx('grid gap-4 min-[480px]:grid-cols-2 md:grid-cols-3', compact ? 'lg:grid-cols-5' : 'xl:grid-cols-3')}>
      {RAFFLES.map((r, i) => (
        <motion.li
          key={r.members}
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.5, delay: i * 0.06, ease: [0.2, 0.8, 0.2, 1] }}
          className="group flex flex-col overflow-hidden rounded-[1.4rem] border border-line bg-surface transition-[border-color,transform] duration-300 hover:-translate-y-1 hover:border-accent/40"
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[13px] font-semibold text-accent-text">
              <Users aria-hidden className="size-3.5" /> {fmt.format(r.members)} membros
            </span>
            {r.done ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success px-2.5 py-1 text-[12.5px] font-bold text-bg">
                <CircleCheck aria-hidden className="size-3.5" /> Concluído
              </span>
            ) : (
              <span className="tabular text-[12px] font-semibold text-subtle">Marco {i + 1}</span>
            )}
          </div>
          {/* official art carries its own title: shown whole, never cropped */}
          <div className="mx-3 overflow-hidden rounded-[1rem] bg-[#0b1218]">
            <img src={r.image} alt={`Arte oficial do sorteio: ${r.prize} ${r.language}`} width={800} height={800} loading="lazy" decoding="async" className="aspect-square w-full object-contain" />
          </div>
          <div className="px-4 pt-3.5 pb-4">
            <p className="text-[12px] font-semibold tracking-[0.1em] text-subtle uppercase">Prêmio</p>
            <p className="mt-0.5 text-[17px] leading-snug font-semibold">{r.prize}</p>
            <p className="text-[14px] text-muted">{r.language}{r.done && <> · <span className="font-semibold text-success">sorteio concluído</span></>}</p>
          </div>
        </motion.li>
      ))}
    </ol>
  )
}

export default function Raffles() {
  useEffect(() => {
    document.title = 'Sorteios · Gimmy Cards'
  }, [])
  return (
    <div className="shell pt-8 pb-6 lg:pt-12">
      <header className="mb-10 grid items-end gap-6 md:grid-cols-[1fr_auto]">
        <div className="max-w-2xl">
          <p className="t-eyebrow inline-flex items-center gap-2"><Gift aria-hidden className="size-4" /> Sorteios da comunidade</p>
          <h1 className="mt-2 text-[clamp(2.2rem,calc(1.4rem+3vw),3.6rem)] leading-[1.02]">Cada marco do grupo vale um prêmio.</h1>
          <p className="mt-4 text-[17px] text-muted">Prêmios oficiais da coleção de 30 anos, por número de membros no grupo da Gimmy Cards no WhatsApp. Para participar e acompanhar, entre no grupo.</p>
          <a href={WHATSAPP_GROUP_URL} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-bg transition-transform active:scale-[.98]">
            Entrar no grupo <span className="sr-only">(abre o WhatsApp em nova aba)</span>
          </a>
        </div>
        <Mascot pose="celebrating" width={190} className="hidden w-[170px] md:block" />
      </header>
      <RaffleGrid />
      <p className="mt-6 text-[13.5px] text-subtle">O site não mostra contagem de membros, datas nem ganhadores: essas informações ficam no grupo.</p>
    </div>
  )
}
