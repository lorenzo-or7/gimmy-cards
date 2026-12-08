/**
 * TCGdex search shared by the quick entry and the trade form:
 * code or name → results → pick the exact version. Nothing is chosen automatically.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { PencilLine, RefreshCw, Search, WifiOff } from 'lucide-react'
import { CardImage } from '@/components/cards/CardVisuals'
import { Flag } from '@/components/cards/Flag'
import { Button, cx, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import { searchCards, TCG_LANGS, tcgLangMeta, TcgError, type TcgCard, type TcgLang, type TcgSearch } from '@/lib/tcgdex'

const LANG_KEY = 'gimmy-quick-lang'
const DEBOUNCE_MS = 450

/** A TCGdex card already registered in the catalog. */
export type Found = { id: string; available: number }

export function useTcgSearch(term: string, lang: TcgLang) {
  const [state, setState] = useState<{ loading: boolean; result: TcgSearch | null; error: TcgError | null }>({ loading: false, result: null, error: null })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    const t = term.trim()
    if (t.length < 1) return setState({ loading: false, result: null, error: null })
    const ctl = new AbortController()
    setState((s) => ({ ...s, loading: true, error: null }))
    const timer = setTimeout(() => {
      searchCards(t, lang, ctl.signal)
        .then((result) => setState({ loading: false, result, error: null }))
        .catch((e: unknown) => {
          if (e instanceof TcgError && e.code === 'aborted') return
          setState({ loading: false, result: null, error: e instanceof TcgError ? e : new TcgError('server', 'Falha na busca.') })
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [term, lang, nonce])
  return { ...state, retry: () => setNonce((n) => n + 1) }
}

/** Search language, remembered on this device. */
export function useTcgLang() {
  const [lang, setLang] = useState<TcgLang>(() => {
    try {
      return (localStorage.getItem(LANG_KEY) as TcgLang) || 'pt'
    } catch {
      return 'pt'
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {
      /* ignore */
    }
  }, [lang])
  return [lang, setLang] as const
}

export function TcgFinder({
  term, onTerm, lang, onLang, onPick, onManual, autoFocus, id = 'qe-code', label = 'Código da carta', compact,
}: {
  term: string
  onTerm(v: string): void
  lang: TcgLang
  onLang(v: TcgLang): void
  onPick(card: TcgCard, existing?: Found): void
  onManual(): void
  autoFocus?: boolean
  id?: string
  label?: string
  /** smaller result grid (inside another form) */
  compact?: boolean
}) {
  const search = useTcgSearch(term, lang)
  const [found, setFound] = useState<Map<string, Found>>(new Map())
  const inputRef = useRef<HTMLInputElement>(null)

  // "already in stock?" for the visible results (registered cards never need the API again)
  const ids = useMemo(() => (search.result?.cards ?? []).map((c) => c.id), [search.result])
  useEffect(() => {
    if (!ids.length) return
    let live = true
    api.findApiCards(ids).then((rows) => {
      if (!live) return
      setFound(new Map(rows.filter((r) => r.api_lang === lang).map((r) => [r.api_id, { id: r.id, available: r.available }])))
    }).catch(() => {})
    return () => {
      live = false
    }
  }, [ids, lang])

  const otherLangs = TCG_LANGS.filter((l) => l.value !== lang)
  const grid = compact ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4' : 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4'

  return (
    <>
      <div className={compact ? '' : 'rounded-[24px] border border-line-strong bg-surface/85 p-4 sm:p-5'}>
        <label htmlFor={id} className="mb-2 block text-[15px] font-semibold">{label}</label>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-subtle" />
          <input
            ref={inputRef}
            id={id}
            type="search"
            inputMode="text"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            autoFocus={autoFocus}
            value={term}
            onChange={(e) => onTerm(e.target.value)}
            placeholder="Ex.: 025/165, sv03.5-151 ou Pikachu"
            aria-describedby={`${id}-hint`}
            className={cx('w-full rounded-2xl border border-line-strong bg-bg pr-4 pl-12 placeholder:text-subtle focus:border-accent focus:outline-none', compact ? 'h-12 text-[16px]' : 'h-14 text-[17px]')}
          />
        </div>
        <p id={`${id}-hint`} className="mt-2 text-[13px] text-subtle">Número com o total da coleção (025/165) encontra mais rápido. Só o número repete em várias coleções.</p>
        <div role="radiogroup" aria-label="Idioma da busca" className="mt-3 flex gap-2">
          {TCG_LANGS.map((l) => (
            <button key={l.value} type="button" role="radio" aria-checked={lang === l.value} onClick={() => onLang(l.value)} className={cx('flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border text-[14.5px] font-semibold transition-colors', lang === l.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
              <Flag lang={l.card} /> {l.label}
            </button>
          ))}
        </div>
      </div>

      {term.trim() && (
        <section aria-label="Resultados da TCGdex" aria-live="polite" aria-busy={search.loading} className="mt-4">
          {search.loading && <div className={grid}>{Array.from({ length: compact ? 4 : 8 }, (_, i) => <Skeleton key={i} className="aspect-[5/8] rounded-2xl" />)}</div>}
          {!search.loading && search.error && (
            <div className="rounded-2xl border border-line-strong p-5 text-center">
              <WifiOff aria-hidden className="mx-auto size-6 text-subtle" />
              <p className="mt-2 font-semibold">{search.error.message}</p>
              <p className="mt-1 text-[14px] text-muted">Nada foi registrado. Você pode tentar de novo ou cadastrar sem a TCGdex.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button variant="outline" onClick={search.retry}><RefreshCw className="size-4" /> Tentar de novo</Button>
                <Button variant="ghost" onClick={onManual}><PencilLine className="size-4" /> Cadastro manual</Button>
              </div>
            </div>
          )}
          {!search.loading && !search.error && search.result && (
            search.result.cards.length === 0 ? (
              <div className="rounded-2xl border border-line-strong p-5 text-center">
                <p className="font-semibold">Nenhuma carta em {tcgLangMeta(lang).label.toLowerCase()} com “{term.trim()}”.</p>
                <p className="mt-1 text-[14px] text-muted">A carta pode não existir nesse idioma na TCGdex. Promoções e cartas comemorativas também podem faltar.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {otherLangs.map((l) => <Button key={l.value} variant="outline" onClick={() => onLang(l.value)}>Buscar em {l.label.toLowerCase()}</Button>)}
                  <Button onClick={onManual}><PencilLine className="size-4" /> Cadastro manual</Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mb-3 text-[14px] text-muted">
                  {search.result.cards.length === 1 ? 'Um resultado. Confira antes de seguir.' : `${search.result.total} resultados${search.result.total > search.result.cards.length ? ` (mostrando ${search.result.cards.length})` : ''}. Escolha a versão certa.`}
                  {search.result.total > 12 && search.result.query.kind === 'number' && !search.result.query.setSize && ' Para filtrar, digite com o total da coleção: 25/102.'}
                </p>
                <ul className={grid}>
                  {search.result.cards.map((c) => {
                    const f = found.get(c.id)
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => onPick(c, f)} className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface text-left transition-[border-color,transform] hover:border-accent active:scale-[.98]">
                          <CardImage path={c.image} alt={`${c.name}, ${c.set?.name ?? ''}`} className="aspect-[5/7] w-full" />
                          <span className="flex flex-1 flex-col gap-0.5 p-2.5">
                            <span className="line-clamp-2 text-[14px] leading-snug font-semibold">{c.name}</span>
                            <span className="truncate text-[12.5px] text-muted">{c.set?.name ?? 'Coleção desconhecida'}</span>
                            <span className="mt-auto flex items-center justify-between gap-1 pt-1 text-[12px] text-subtle">
                              <span className="tabular">{c.number}</span>
                              <span className="inline-flex items-center gap-1"><Flag lang={tcgLangMeta(c.lang).card} /> {tcgLangMeta(c.lang).short}</span>
                            </span>
                            {!c.image && <span className="text-[11.5px] text-subtle">sem imagem na TCGdex</span>}
                            {f && <span className="mt-1 rounded-md bg-accent-soft px-1.5 py-0.5 text-[11.5px] font-semibold text-accent-text">No estoque: {f.available}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-4 text-center text-[13.5px] text-muted">
                  Não achou? {otherLangs.map((l, i) => <span key={l.value}>{i > 0 && ' · '}<button type="button" onClick={() => onLang(l.value)} className="font-semibold text-accent-text hover:underline">buscar em {l.label.toLowerCase()}</button></span>)} · <button type="button" onClick={onManual} className="font-semibold text-accent-text hover:underline">cadastro manual</button>
                </p>
              </>
            )
          )}
        </section>
      )}
    </>
  )
}
