/**
 * Base path of the site: "/" locally, "/gimmy-cards/" on GitHub Pages
 * (set at build time with `vite build --base=/gimmy-cards/`).
 */
export const BASE = import.meta.env.BASE_URL

/** Site file ("/mascot/x.webp") → URL under the base path. Other URLs are returned as they are. */
export const asset = (path: string) => (path.startsWith('/') && !path.startsWith('//') ? BASE + path.slice(1) : path)

/** Router basename ("" locally, "/gimmy-cards" on GitHub Pages). */
export const ROUTER_BASE = BASE.replace(/\/$/, '')
