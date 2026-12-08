/**
 * DEMO backend — development/evaluation only.
 * Runs the project's real SQL migrations inside the browser with PGlite,
 * so every rule (stock, sales, trades, cash, audit) is the production code.
 * Data lives in this browser's IndexedDB and is never sent anywhere.
 * Enabled automatically when Supabase is not configured.
 */
import { PGliteWorker } from '@electric-sql/pglite/worker'
import { reportBoot, type Backend, type DemoAccount, type Session, type Topic } from '../backend'
import { BOOT_CHANNEL, sha256 } from './schema'

// bumped whenever the schema or the sample data change
const DB_NAME = 'gimmy-cards-demo-v9'
const SESSION_KEY = 'gimmy-demo-session'

const READ_PREFIXES = ['get_', 'inv_list', 'inv_get', 'inv_unit_picker', 'inv_facets', 'inv_trade_preview', 'fin_list', 'fin_dashboard', 'audit_list', 'report_rows', 'team_list',
  'inv_find_api_cards', 'mkt_admin_listings', 'mkt_catalog', 'mkt_item', 'mkt_check', 'mkt_facets', 'mkt_contact']

async function acquireTabLock(): Promise<boolean> {
  if (!('locks' in navigator)) return true
  // A document being navigated away from can keep its lock for several
  // seconds, so the outgoing page releases it explicitly on `pagehide`. The
  // incoming page then reopens the persisted database (and its session)
  // instead of falling back to an empty in-memory copy. The timeout only
  // matters when another open tab really owns the database.
  return new Promise((resolve) => {
    navigator.locks
      .request('gimmy-cards-demo-db', { signal: AbortSignal.timeout(5000) }, () => {
        resolve(true)
        return new Promise<void>((release) => {
          addEventListener('pagehide', () => release(), { once: true })
          // restored from the back/forward cache without the lock: start clean
          window.addEventListener('pageshow', (e: PageTransitionEvent) => e.persisted && location.reload())
        })
      })
      .catch(() => resolve(false))
  })
}

export async function createDemoBackend(): Promise<Backend> {
  const exclusive = await acquireTabLock()
  // the database lives in a Web Worker so it never blocks the UI thread
  const make = (persist: boolean) =>
    new PGliteWorker(new Worker(new URL('./pglite.worker.ts', import.meta.url), { type: 'module' }), {
      dataDir: persist ? `idb://${DB_NAME}` : undefined,
      id: persist ? DB_NAME : `gimmy-mem-${crypto.randomUUID()}`,
    })
  const db = make(exclusive)
  const bus = new EventTarget()
  const authBus = new EventTarget()
  let uid: string | null = null

  async function setUser(id: string | null) {
    uid = id
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id ?? ''])
  }

  // schema + sample data are prepared inside the worker; mirror its progress
  async function ensureSchema() {
    const ch = new BroadcastChannel(BOOT_CHANNEL)
    ch.onmessage = (e: MessageEvent<{ done: number; total: number; label: string }>) => reportBoot(e.data.done, e.data.total, e.data.label)
    reportBoot(1, 5, 'Abrindo banco local')
    try {
      await db.waitReady
    } finally {
      ch.close()
    }
  }

  await ensureSchema()
  reportBoot(4, 5, 'Restaurando sua sessão')
  try {
    const saved = localStorage.getItem(SESSION_KEY)
    if (saved) {
      const ok = await db.query(`select 1 from auth.users where id = $1`, [saved])
      await setUser(ok.rows.length ? saved : null)
    }
  } catch {
    /* storage blocked: start signed out */
  }

  const session = async (): Promise<Session | null> => {
    if (!uid) return null
    const r = await db.query<{ email: string }>(`select email from auth.users where id = $1`, [uid])
    return r.rows[0] ? { userId: uid, email: r.rows[0].email } : null
  }
  const emitAuth = async () => authBus.dispatchEvent(new CustomEvent('auth', { detail: await session() }))
  const persistSession = (id: string | null) => {
    try {
      if (id) localStorage.setItem(SESSION_KEY, id)
      else localStorage.removeItem(SESSION_KEY)
    } catch {
      /* ignore */
    }
  }

  // queue: PGlite runs one statement at a time; keep the session GUC consistent.
  // Anything that changes the session (setUser) must run inside serial().
  let chain: Promise<unknown> = Promise.resolve()
  const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn)
    chain = next.catch(() => {})
    return next
  }

  const backend: Backend = {
    mode: 'demo',

    rpc<T>(fn: string, args: Record<string, unknown> = {}) {
      return serial(async () => {
        if (!/^[a-z_]+$/.test(fn)) throw new Error('INVALID_REQUEST')
        const keys = Object.keys(args)
        const values = keys.map((k) => {
          const v = args[k]
          return v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v
        })
        const call = keys.map((k, i) => `${k} => $${i + 1}`).join(', ')
        // small artificial latency so loading states are visible and realistic
        await new Promise((r) => setTimeout(r, 40 + Math.random() * 60))
        // every call is its own transaction, like a PostgREST request
        const res = await db.query<{ r: unknown }>(`select public.${fn}(${call}) as r`, values)
        if (!READ_PREFIXES.some((p) => fn.startsWith(p))) {
          setTimeout(() => bus.dispatchEvent(new Event('change')), 0)
        }
        return res.rows[0]?.r as T
      })
    },

    auth: {
      getSession: () => serial(session),
      onChange(cb) {
        const h = (e: Event) => cb((e as CustomEvent<Session | null>).detail)
        authBus.addEventListener('auth', h)
        return () => authBus.removeEventListener('auth', h)
      },
      signIn: (email, password) =>
        serial(async () => {
          const r = await db.query<{ id: string; demo_password_hash: string | null }>(
            `select id, demo_password_hash from auth.users where lower(email) = lower($1)`, [email.trim()])
          const u = r.rows[0]
          if (!u || !u.demo_password_hash || u.demo_password_hash !== (await sha256(password))) {
            throw new Error('Invalid login credentials')
          }
          await setUser(u.id)
          persistSession(u.id)
          await emitAuth()
        }),
      signOut: () =>
        serial(async () => {
          await setUser(null)
          persistSession(null)
          await emitAuth()
        }),
      async resetPassword() {
        /* demo: no e-mail is sent */
      },
      updatePassword: (password) =>
        serial(async () => {
          if (!uid) throw new Error('AUTH_REQUIRED')
          if (password.length < 8) throw new Error('Password should be at least 8 characters')
          await db.query(`update auth.users set demo_password_hash = $2 where id = $1`, [uid, await sha256(password)])
        }),
      demoAccounts: () =>
        serial(async () => {
          const r = await db.query<DemoAccount>(
            `select u.id, u.demo_label as label, u.demo_description as description from auth.users u
             where u.demo_label is not null order by u.demo_label`)
          return r.rows
        }),
      signInAs: (id) =>
        serial(async () => {
          await setUser(id)
          persistSession(id)
          await emitAuth()
        }),
    },

    storage: {
      async uploadCardImage(blob) {
        return blobToDataUrl(blob)
      },
      async uploadCatalogImage(blob) {
        return blobToDataUrl(blob)
      },
      imageUrl(path) {
        return path ?? null
      },
      async resolveImage(path) {
        return path
      },
    },

    subscribe(_topic: Topic, _id, cb) {
      const h = () => cb()
      bus.addEventListener('change', h)
      return () => bus.removeEventListener('change', h)
    },

    demo: {
      reset: () =>
        serial(async () => {
          await db.close()
          if (exclusive) indexedDB.deleteDatabase(`/pglite/${DB_NAME}`)
          persistSession(null)
          location.reload()
        }),
    },
  }

  if (!exclusive) console.warn('[gimmy] Demo aberta em outra aba: esta aba usa um banco temporário em memória.')
  return backend
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}
