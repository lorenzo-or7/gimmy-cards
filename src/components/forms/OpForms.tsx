import { useId, useMemo, useState, type ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Mascot, type MascotPose } from '@/components/brand/Mascot'
import { Flag } from '@/components/cards/Flag'
import { ButtonLink, ChipGroup, cx, Field, Input, Textarea } from '@/components/ui'
import { CONDITIONS, EXPENSE_CATEGORIES, LANGUAGES, money } from '@/lib/format'
import { parseMoney, round2, splitAmount, todaySP } from '@/lib/inventory'
import type { CardCondition, CardLanguage, ExpenseCategory } from '@/lib/types'

/** A fresh idempotency key per form instance: retries and double clicks never duplicate an operation. */
export function useClientKey() {
  const [k, setK] = useState(() => crypto.randomUUID())
  return [k, () => setK(crypto.randomUUID())] as const
}

/** Money input that accepts "1.234,56" and keeps the raw text while typing. */
export function MoneyInput({ value, onChange, id, invalid, placeholder = '0,00', className, ...rest }: { value: string; onChange(v: string): void; id?: string; invalid?: boolean; placeholder?: string; className?: string; 'aria-label'?: string; 'aria-describedby'?: string }) {
  return (
    <div className={cx('relative', className)}>
      <span aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[14px] text-subtle">R$</span>
      <Input id={id} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} placeholder={placeholder} invalid={invalid} className="tabular h-11 pl-10" {...rest} />
    </div>
  )
}
export const moneyOf = (s: string) => {
  const v = parseMoney(s)
  return Number.isFinite(v) ? round2(v) : NaN
}

export function DateField({ value, onChange, label = 'Data' }: { value: string; onChange(v: string): void; label?: string }) {
  return (
    <Field label={label}>
      {(p) => <Input id={p.id} type="date" max={todaySP()} value={value} onChange={(e) => onChange(e.target.value)} className="h-11" />}
    </Field>
  )
}

// ---------------------------------------------------------------------
// Card identity
// ---------------------------------------------------------------------
export interface CardDraft {
  name: string
  pokemon: string
  collection: string
  card_number: string
  language: CardLanguage
  language_note: string
  description: string
  notes: string
}
export const emptyCard = (): CardDraft => ({ name: '', pokemon: '', collection: '', card_number: '', language: 'BR', language_note: '', description: '', notes: '' })

export function CardFields({ value, onChange, facets, errors = {}, compact, sealed }: { value: CardDraft; onChange(v: CardDraft): void; facets?: { pokemon: string[]; collections: string[] }; errors?: Partial<Record<keyof CardDraft, string>>; compact?: boolean; sealed?: boolean }) {
  const id = useId()
  const set = <K extends keyof CardDraft>(k: K, v: CardDraft[K]) => onChange({ ...value, [k]: v })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={sealed ? 'Nome do produto' : 'Nome da carta'} error={errors.name} className="sm:col-span-2">
        {(p) => <Input id={p.id} value={value.name} onChange={(e) => set('name', e.target.value)} maxLength={160} invalid={p.invalid} placeholder={sealed ? 'Ex.: Elite Trainer Box Fábulas Nebulosas' : 'Ex.: Charizard ex'} aria-describedby={p.describedBy} />}
      </Field>
      {!sealed && <Field label="Pokémon" optional>
        {(p) => <Input id={p.id} list={`${id}-pk`} value={value.pokemon} onChange={(e) => set('pokemon', e.target.value)} maxLength={80} placeholder="Ex.: Charizard" />}
      </Field>}
      <Field label="Coleção" optional>
        {(p) => <Input id={p.id} list={`${id}-col`} value={value.collection} onChange={(e) => set('collection', e.target.value)} maxLength={160} placeholder="Ex.: Obsidian Flames" />}
      </Field>
      {!sealed && <Field label="Número da carta" optional>
        {(p) => <Input id={p.id} value={value.card_number} onChange={(e) => set('card_number', e.target.value)} maxLength={24} placeholder="Ex.: 125/197" />}
      </Field>}
      <div className="sm:col-span-2">
        <ChipGroup
          label="Idioma"
          size="sm"
          value={value.language}
          onChange={(v) => v && set('language', v)}
          options={LANGUAGES.map((l) => ({ value: l.value, label: <><Flag lang={l.value} /> {l.name}</>, title: l.name }))}
        />
        {value.language === 'OUTRO' && (
          <Field label="Qual idioma?" className="mt-3 max-w-xs">
            {(p) => <Input id={p.id} value={value.language_note} onChange={(e) => set('language_note', e.target.value)} maxLength={40} placeholder="Ex.: Coreano" />}
          </Field>
        )}
      </div>
      {!compact && (
        <>
          <Field label="Descrição" optional className="sm:col-span-2">
            {(p) => <Textarea id={p.id} value={value.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} className="min-h-20" placeholder={sealed ? 'Conteúdo da caixa, edição…' : 'Detalhes da carta: arte alternativa, holo, edição…'} />}
          </Field>
          <Field label="Observações internas" optional className="sm:col-span-2">
            {(p) => <Textarea id={p.id} value={value.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} className="min-h-16" placeholder="Visível só para a equipe" />}
          </Field>
        </>
      )}
      <datalist id={`${id}-pk`}>{facets?.pokemon.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id={`${id}-col`}>{facets?.collections.map((p) => <option key={p} value={p} />)}</datalist>
    </div>
  )
}

// ---------------------------------------------------------------------
// Units (quantity, condition, common or individual cost)
// ---------------------------------------------------------------------
export interface UnitsDraft {
  quantity: string
  condition: CardCondition
  mode: 'same' | 'individual'
  costBasis: 'unit' | 'total'
  cost: string
  rows: { condition: CardCondition; cost: string }[]
}
export const emptyUnits = (): UnitsDraft => ({ quantity: '1', condition: 'NM', mode: 'same', costBasis: 'unit', cost: '', rows: [] })

/** Expands the draft into one entry per unit (what the server stores). */
export function expandUnits(u: UnitsDraft): { units: { condition: CardCondition; cost: number }[]; error: string | null } {
  if (u.mode === 'individual') {
    if (!u.rows.length) return { units: [], error: 'Adicione ao menos uma unidade.' }
    const units = u.rows.map((r) => ({ condition: r.condition, cost: moneyOf(r.cost || '0') }))
    if (units.some((x) => !Number.isFinite(x.cost) || x.cost < 0)) return { units: [], error: 'Confira os custos individuais.' }
    return { units, error: null }
  }
  const n = Number(u.quantity)
  if (!Number.isInteger(n) || n < 1 || n > 200) return { units: [], error: 'Quantidade entre 1 e 200.' }
  const c = moneyOf(u.cost || '0')
  if (!Number.isFinite(c) || c < 0) return { units: [], error: 'Informe um custo válido.' }
  const costs = u.costBasis === 'total' ? splitAmount(c, Array(n).fill(1)) : Array(n).fill(c)
  return { units: costs.map((cost) => ({ condition: u.condition, cost })), error: null }
}

export function UnitsEditor({ value, onChange, costLabel = 'Custo de aquisição', allowZero = true }: { value: UnitsDraft; onChange(v: UnitsDraft): void; costLabel?: string; allowZero?: boolean }) {
  const set = (p: Partial<UnitsDraft>) => onChange({ ...value, ...p })
  const { units, error } = useMemo(() => expandUnits(value), [value])
  const total = round2(units.reduce((a, b) => a + b.cost, 0))
  const toIndividual = () => {
    const { units: u } = expandUnits({ ...value, mode: 'same' })
    set({ mode: 'individual', rows: (u.length ? u : [{ condition: value.condition, cost: 0 }]).map((x) => ({ condition: x.condition, cost: x.cost ? String(x.cost).replace('.', ',') : '' })) })
  }
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Como informar o custo" className="inline-flex rounded-[14px] border border-line bg-surface-2/40 p-[3px]">
        {([['same', 'Unidades iguais'], ['individual', 'Custos ou condições diferentes']] as const).map(([m, l]) => (
          <button key={m} type="button" role="radio" aria-checked={value.mode === m} onClick={() => (m === 'individual' ? toIndividual() : set({ mode: 'same' }))} className={cx('h-9 rounded-[11px] px-3 text-[13.5px] font-medium', value.mode === m ? 'border border-line-strong bg-surface text-ink' : 'text-muted hover:text-ink')}>
            {l}
          </button>
        ))}
      </div>
      {value.mode === 'same' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <Field label="Quantidade">
              {(p) => <Input id={p.id} type="number" min={1} max={200} inputMode="numeric" value={value.quantity} onChange={(e) => set({ quantity: e.target.value })} className="tabular h-11" />}
            </Field>
            <Field label={costLabel} hint={value.costBasis === 'total' ? 'Dividido igualmente entre as unidades (centavos ajustados na última).' : 'Valor pago por unidade.'}>
              {(p) => (
                <div className="flex flex-wrap gap-2">
                  <MoneyInput id={p.id} value={value.cost} onChange={(v) => set({ cost: v })} className="min-w-36 flex-1" aria-describedby={p.describedBy} />
                  <select aria-label="O valor é" value={value.costBasis} onChange={(e) => set({ costBasis: e.target.value as 'unit' | 'total' })} className="h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[14px]">
                    <option value="unit">por unidade</option>
                    <option value="total">total do lote</option>
                  </select>
                </div>
              )}
            </Field>
          </div>
          <ChipGroup label="Condição" size="sm" value={value.condition} onChange={(v) => v && set({ condition: v })} options={CONDITIONS.map((c) => ({ value: c.value, label: c.short, title: `${c.label} · ${c.hint}` }))} />
        </>
      ) : (
        <div>
          <ol className="space-y-2">
            {value.rows.map((r, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="tabular w-8 shrink-0 text-[13px] text-subtle">#{i + 1}</span>
                <select aria-label={`Condição da unidade ${i + 1}`} value={r.condition} onChange={(e) => set({ rows: value.rows.map((x, j) => (j === i ? { ...x, condition: e.target.value as CardCondition } : x)) })} className="h-11 w-[5.5rem] shrink-0 rounded-2xl border border-line-strong bg-surface px-2 text-[14px]">
                  {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.value}</option>)}
                </select>
                <MoneyInput aria-label={`Custo da unidade ${i + 1}`} value={r.cost} onChange={(v) => set({ rows: value.rows.map((x, j) => (j === i ? { ...x, cost: v } : x)) })} className="flex-1" />
                <button type="button" onClick={() => set({ rows: value.rows.filter((_, j) => j !== i) })} disabled={value.rows.length === 1} aria-label={`Remover unidade ${i + 1}`} className="grid size-10 shrink-0 place-items-center rounded-xl text-subtle hover:bg-danger-soft hover:text-danger disabled:opacity-30">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => set({ rows: [...value.rows, { condition: value.rows.at(-1)?.condition ?? 'NM', cost: value.rows.at(-1)?.cost ?? '' }] })} disabled={value.rows.length >= 200} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-[10px] px-2 text-[13.5px] font-semibold text-accent-text hover:bg-accent-soft">
            <Plus className="size-4" /> Adicionar unidade
          </button>
        </div>
      )}
      <p className={cx('tabular rounded-2xl px-3 py-2.5 text-[14px]', error ? 'bg-danger-soft text-danger' : 'bg-surface-2/70 text-muted')} role={error ? 'alert' : undefined}>
        {error ?? (
          <>
            <b className="font-semibold text-ink">{units.length} {units.length === 1 ? 'unidade' : 'unidades'}</b> · custo total <b className="font-semibold text-ink">{money(total)}</b>
            {units.length > 1 && <> · cada unidade fica com seu próprio custo no estoque</>}
            {!allowZero && total === 0 && <> · custo zero</>}
          </>
        )}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------
// Expenses linked to an operation (fees, shipping…)
// ---------------------------------------------------------------------
export interface ExpenseDraft {
  category: ExpenseCategory
  amount: string
  description: string
}
export const expandExpenses = (list: ExpenseDraft[]) =>
  list.filter((e) => e.amount.trim()).map((e) => ({ category: e.category, amount: moneyOf(e.amount), description: e.description.trim() }))

export function ExpenseLines({ value, onChange, defaults = 'envio', title = 'Despesas desta operação', hint }: { value: ExpenseDraft[]; onChange(v: ExpenseDraft[]): void; defaults?: ExpenseCategory; title?: string; hint?: ReactNode }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{title} <span className="font-normal text-subtle">(opcional)</span></legend>
      {hint && <p className="mt-0.5 text-[13px] text-subtle">{hint}</p>}
      <ul className="mt-2 space-y-2">
        {value.map((e, i) => (
          <li key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[11rem_9rem_1fr_auto]">
            <select aria-label={`Categoria da despesa ${i + 1}`} value={e.category} onChange={(ev) => onChange(value.map((x, j) => (j === i ? { ...x, category: ev.target.value as ExpenseCategory } : x)))} className="col-span-2 h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[14px] sm:col-span-1">
              {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <MoneyInput aria-label={`Valor da despesa ${i + 1}`} value={e.amount} onChange={(v) => onChange(value.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
            <Input aria-label={`Descrição da despesa ${i + 1}`} value={e.description} onChange={(ev) => onChange(value.map((x, j) => (j === i ? { ...x, description: ev.target.value } : x)))} placeholder="Descrição" maxLength={500} className="col-span-2 h-11 sm:col-span-1" />
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remover despesa ${i + 1}`} className="row-start-2 grid size-11 place-items-center rounded-xl text-subtle hover:bg-danger-soft hover:text-danger sm:row-start-auto">
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => onChange([...value, { category: defaults, amount: '', description: '' }])} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-[10px] px-2 text-[13.5px] font-semibold text-accent-text hover:bg-accent-soft">
        <Plus className="size-4" /> Adicionar despesa
      </button>
    </fieldset>
  )
}

/** Shown after the server confirms an operation. */
export function Done({ pose = 'celebrating', title, children, actions }: { pose?: MascotPose; title: string; children?: ReactNode; actions: { to: string; label: string; primary?: boolean }[] }) {
  return (
    <div role="status" className="mx-auto max-w-xl rounded-[28px] border border-line-strong bg-bg-elevated p-8 text-center shadow-pop">
      <Mascot pose={pose} width={132} motion="pop" eager className="mx-auto" />
      <h1 className="mt-4 text-[1.75rem] font-bold">{title}</h1>
      {children && <div className="mt-2 text-[15px] text-muted">{children}</div>}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {actions.map((a) => <ButtonLink key={a.to} to={a.to} variant={a.primary ? 'primary' : 'outline'}>{a.label}</ButtonLink>)}
      </div>
    </div>
  )
}

/** Sticky summary column used by the operation forms. */
export function Summary({ title = 'Resumo', children, footer }: { title?: string; children: ReactNode; footer: ReactNode }) {
  return (
    <aside className="lg:sticky lg:top-6">
      <div className="rounded-[22px] border border-line-strong bg-bg-elevated p-5 shadow-pop">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        <dl className="mt-3 text-[14px]">{children}</dl>
        <div className="mt-4">{footer}</div>
      </div>
    </aside>
  )
}
