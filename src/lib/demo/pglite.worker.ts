/// <reference lib="webworker" />
// DEMO database runs here, off the main thread: WASM compilation, migrations,
// seeding and every query no longer block rendering, input or scrolling.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { worker } from '@electric-sql/pglite/worker'
import { BOOT_CHANNEL, initDemoDatabase } from './schema'

const extensions = { pgcrypto }

async function seeded(pg: PGlite) {
  const r = await pg.query<{ ok: boolean }>(`select to_regclass('public.demo_meta') is not null as ok`)
  if (!r.rows[0].ok) return false
  return (await pg.query(`select 1 from public.demo_meta where key = 'seeded_at'`)).rows.length > 0
}

const deleteIdb = (name: string) =>
  new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = req.onerror = req.onblocked = () => resolve()
  })

void worker({
  async init(options) {
    const boot = new BroadcastChannel(BOOT_CHANNEL)
    const report = (done: number, label: string) => boot.postMessage({ done, total: 5, label })
    report(1, 'Abrindo banco local')
    const dataDir = options.dataDir
    try {
      if (!dataDir?.startsWith('idb://')) {
        const mem = new PGlite({ extensions })
        await initDemoDatabase(mem, report)
        return mem
      }
      // Persisted demo: reopen it when it is already there.
      const pg = new PGlite({ dataDir, extensions })
      await pg.waitReady
      if (await seeded(pg)) return pg
      await pg.close()
      // First visit: building ~250 statements straight into IndexedDB syncs after
      // every statement (≈30 s). Build in memory instead, then store the finished
      // database in one go. Later queries use PGlite's normal (durable) mode.
      const mem = new PGlite({ extensions })
      await initDemoDatabase(mem, report)
      report(4, 'Salvando banco local')
      const dump = await mem.dumpDataDir('none')
      await mem.close()
      await deleteIdb(`/pglite/${dataDir.slice('idb://'.length)}`)
      const persisted = new PGlite({ dataDir, extensions, loadDataDir: dump })
      await persisted.waitReady
      return persisted
    } finally {
      boot.close()
    }
  },
})
