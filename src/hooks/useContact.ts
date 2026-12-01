import { useQuery } from '@/hooks/useQuery'
import { store } from '@/lib/api'
import { DEFAULT_CONTACT, instagramHandle, phoneDisplay, waUrl, type Contact } from '@/lib/store'

/** Store contacts from the settings (public read), with the official defaults while loading or offline. */
export function useContact() {
  const q = useQuery('store:contact', store.contact)
  const c: Contact = q.data ?? DEFAULT_CONTACT
  return { ...c, whatsappUrl: waUrl(c), whatsappDisplay: phoneDisplay(c.whatsapp), instagramHandle: instagramHandle(c.instagram), contact: c }
}
