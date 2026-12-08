/**
 * Serves dist/ the way GitHub Pages does, under /gimmy-cards/:
 * existing files (or folder/index.html) are served; anything else gets
 * 404.html with status 404. Used by the Playwright "pages" tests to prove
 * deep links and refreshes work without a server-side SPA fallback.
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'

const ROOT = resolve(process.argv[2] ?? 'dist')
const BASE = '/gimmy-cards/'
const PORT = Number(process.env.PORT ?? 5190)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.txt': 'text/plain', '.woff2': 'font/woff2', '.woff': 'font/woff' }

async function file(p) {
  try {
    const s = await stat(p)
    if (s.isFile()) return p
    if (s.isDirectory()) return file(join(p, 'index.html'))
  } catch {
    /* missing */
  }
  return null
}

createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
  if (!url.startsWith(BASE)) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found (outside /gimmy-cards/)')
    return
  }
  const target = resolve(ROOT, normalize(url.slice(BASE.length)))
  // never serve anything outside dist/
  const hit = target === ROOT || target.startsWith(ROOT + sep) ? await file(target) : null
  const path = hit ?? join(ROOT, '404.html')
  res.writeHead(hit ? 200 : 404, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' })
  res.end(await readFile(path))
}).listen(PORT, () => console.log(`GitHub Pages simulation: http://localhost:${PORT}${BASE}`))
