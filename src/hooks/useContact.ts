import type { MouseEvent } from 'react'
import { useQuery } from '@/hooks/useQuery'
import { store } from '@/lib/api'
import { DEFAULT_CONTACT, instagramHandle, phoneDisplay, waUrl, type Contact } from '@/lib/store'

/** Reads the configured contacts right now (used at the moment a link is followed). Falls back to the official defaults only if the read fails. */
export async function freshContact(): Promise<Contact> {
  try {
    return (await store.contact()) ?? DEFAULT_CONTACT
  } catch {
    return DEFAULT_CONTACT
  }
}

/** Opens an external link in a new tab without giving it access to this page (falls back to the same tab if pop-ups are blocked). */
export function openExternal(url: string) {
  const w = window.open(url, '_blank')
  if (w) w.opener = null
  else window.location.href = url
}

/** Store contacts from the settings (public read), with the official defaults while loading or offline. */
export function useContact() {
  const q = useQuery('store:contact', store.contact)
  const c: Contact = q.data ?? DEFAULT_CONTACT
  const ready = !q.loading
  /**
   * Click handler for a contact link. While the settings are still loading the
   * href holds the default number, so the click waits for the configured one
   * instead of following it.
   */
  const follow = (build: (c: Contact) => string) => (e: MouseEvent) => {
    if (ready) return
    e.preventDefault()
    void freshContact().then((fresh) => openExternal(build(fresh)))
  }
  return { ...c, whatsappUrl: waUrl(c), whatsappDisplay: phoneDisplay(c.whatsapp), instagramHandle: instagramHandle(c.instagram), contact: c, ready, follow }
}
