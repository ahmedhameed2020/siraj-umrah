import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { D1Like, D1Statement } from '@/lib/db'

const MIGRATIONS = fileURLToPath(new URL('../../migrations', import.meta.url))

/** A D1-shaped wrapper over an in-memory SQLite database, for unit tests. */
export function memoryD1(): D1Like {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')

  const statement = (sql: string, params: unknown[] = []): D1Statement & { sql: string; params: unknown[] } => ({
    sql,
    params,
    bind: (...next: unknown[]) => statement(sql, next),
    first: async <T>() => (sqlite.prepare(sql).get(...(params as never[])) as T | undefined) ?? null,
    all: async <T>() => ({ results: sqlite.prepare(sql).all(...(params as never[])) as T[] }),
    run: async () => {
      const info = sqlite.prepare(sql).run(...(params as never[]))
      return { meta: { changes: Number(info.changes) } }
    },
  })

  return {
    prepare: (sql) => statement(sql),
    exec: async (sql) => { sqlite.exec(sql) },
    batch: async (statements) => {
      sqlite.exec('BEGIN')
      try {
        const out = []
        for (const s of statements as unknown as Array<{ sql: string; params: unknown[] }>) {
          const info = sqlite.prepare(s.sql).run(...(s.params as never[]))
          out.push({ meta: { changes: Number(info.changes) } })
        }
        sqlite.exec('COMMIT')
        return out
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
}

/** A fresh database with every migration applied, in file-name order. */
export async function migratedD1(): Promise<D1Like> {
  const d1 = memoryD1()
  for (const file of readdirSync(MIGRATIONS).sort()) {
    await d1.exec(readFileSync(`${MIGRATIONS}/${file}`, 'utf8'))
  }
  return d1
}
