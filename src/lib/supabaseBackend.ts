import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import type { Backend, Session, Topic } from './backend'

// private bucket (20261122000200_inventory_storage.sql): read through signed URLs
const CARD_BUCKET = 'inventory-images'
// public bucket for catalog images (20261125000200_v8_catalog_storage.sql); paths are stored as pub:<path>
const CATALOG_BUCKET = 'catalog-public'
const TCG_ASSETS = 'https://assets.tcgdex.net/'
const SIGNED_TTL = 3600

export function createSupabaseBackend(): Backend {
  const url = import.meta.env.VITE_SUPABASE_URL as string
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string
  const sb = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    realtime: { params: { eventsPerSecond: 5 } },
  })

  const toSession = (s: { user: { id: string; email?: string } } | null): Session | null =>
    s ? { userId: s.user.id, email: s.user.email ?? '' } : null

  const signed = new Map<string, { url: string; until: number }>()
  const thumbOf = (path: string, variant: 'thumb' | 'full') =>
    variant === 'thumb' && path.endsWith('.webp') && !path.endsWith('_thumb.webp') ? path.replace(/\.webp$/, '_thumb.webp') : path

  return {
    mode: 'supabase',

    async rpc<T>(fn: string, args: Record<string, unknown> = {}) {
      const { data, error } = await sb.rpc(fn, args)
      if (error) throw new Error(error.message)
      return data as T
    },

    auth: {
      async getSession() {
        const { data } = await sb.auth.getSession()
        return toSession(data.session)
      },
      onChange(cb) {
        const { data } = sb.auth.onAuthStateChange((_e, s) => cb(toSession(s)))
        return () => data.subscription.unsubscribe()
      },
      async signIn(email, password) {
        const { error } = await sb.auth.signInWithPassword({ email, password })
        if (error) throw new Error(error.message)
      },
      async signOut() {
        await sb.auth.signOut()
      },
      async resetPassword(email) {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/nova-senha` })
        if (error) throw new Error(error.message)
      },
      async updatePassword(password) {
        const { error } = await sb.auth.updateUser({ password })
        if (error) throw new Error(error.message)
      },
    },

    storage: {
      async uploadCardImage(blob, name, folder) {
        const path = `${folder ?? crypto.randomUUID()}/${name}`
        const { error } = await sb.storage.from(CARD_BUCKET).upload(path, blob, {
          contentType: blob.type || 'image/webp',
          cacheControl: '31536000',
          upsert: false,
        })
        if (error) throw new Error(error.message)
        return path
      },
      async uploadCatalogImage(blob, name, folder) {
        const path = `${folder ?? crypto.randomUUID()}/${name}`
        const { error } = await sb.storage.from(CATALOG_BUCKET).upload(path, blob, { contentType: blob.type || 'image/webp', cacheControl: '31536000', upsert: false })
        if (error) throw new Error(error.message)
        return `pub:${path}`
      },
      imageUrl(path, variant = 'full') {
        if (!path) return null
        if (path.startsWith('pub:')) return sb.storage.from(CATALOG_BUCKET).getPublicUrl(thumbOf(path.slice(4), variant)).data.publicUrl
        if (path.startsWith(TCG_ASSETS)) return path
        if (/^\/produtos\/[a-z0-9-]+\.webp$/.test(path)) return `${import.meta.env.BASE_URL}${path.slice(1)}`
        return /^(data:image\/|blob:)/.test(path) ? path : null
      },
      async resolveImage(path, variant = 'full') {
        if (/^(data:image\/|blob:)/.test(path) || path.startsWith(TCG_ASSETS)) return path
        if (path.startsWith('/produtos/')) return `${import.meta.env.BASE_URL}${path.slice(1)}`
        if (path.startsWith('pub:')) return this.imageUrl(path, variant)
        if (/^[a-z]+:/i.test(path)) return null // never load photos from other origins
        const p = thumbOf(path, variant)
        const hit = signed.get(p)
        if (hit && hit.until > Date.now()) return hit.url
        const { data, error } = await sb.storage.from(CARD_BUCKET).createSignedUrl(p, SIGNED_TTL)
        if (error || !data) return variant === 'thumb' && p !== path ? this.resolveImage(path, 'full') : null
        signed.set(p, { url: data.signedUrl, until: Date.now() + (SIGNED_TTL - 120) * 1000 })
        return data.signedUrl
      },
    },

    subscribe(_topic: Topic, _id, cb) {
      // inventory tables are small; any change refreshes the open screen
      const ch: RealtimeChannel = sb.channel(`gc-any-${Math.random().toString(36).slice(2, 8)}`)
      for (const table of ['inv_units', 'inv_sales', 'fin_expenses', 'inv_trades', 'inv_acquisitions', 'mkt_listings'])
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => cb())
      ch.subscribe()
      return () => void sb.removeChannel(ch)
    },
  }
}
