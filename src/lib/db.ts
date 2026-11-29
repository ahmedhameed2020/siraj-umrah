/** The part of Cloudflare's D1Database this app uses. */
export interface D1Statement {
  bind(...params: unknown[]): D1Statement
  first<T = unknown>(): Promise<T | null>
  all<T = unknown>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}

export interface D1Like {
  prepare(sql: string): D1Statement
  exec(sql: string): Promise<unknown>
  batch(statements: D1Statement[]): Promise<Array<{ meta: { changes: number } }>>
}

export interface SqlStatement {
  sql: string
  params: unknown[]
}

export interface Db {
  first<T = unknown>(sql: string, ...params: unknown[]): Promise<T | null>
  all<T = unknown>(sql: string, ...params: unknown[]): Promise<T[]>
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>
  /** Runs every statement in one transaction; any failure rolls all of them back. */
  batch(statements: SqlStatement[]): Promise<Array<{ changes: number }>>
}

export function createDb(d1: D1Like): Db {
  return {
    first: (sql, ...params) => d1.prepare(sql).bind(...params).first(),
    all: async (sql, ...params) => (await d1.prepare(sql).bind(...params).all()).results as never,
    run: async (sql, ...params) => ({ changes: (await d1.prepare(sql).bind(...params).run()).meta.changes }),
    batch: async (statements) => {
      const results = await d1.batch(statements.map((s) => d1.prepare(s.sql).bind(...s.params)))
      return results.map((r) => ({ changes: r.meta.changes }))
    },
  }
}
