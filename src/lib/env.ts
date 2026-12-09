import { getCloudflareContext } from '@opennextjs/cloudflare'
import { createDb, type D1Like, type Db } from './db'

/** The part of an R2 bucket this app uses. */
export interface BucketLike {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>
  delete(key: string): Promise<void>
}

export interface AppEnv {
  DB: D1Like
  DOCS: BucketLike
  SESSION_SECRET: string
  /** Optional: the browser connector's signing key. Generated and kept in the database when unset. */
  CONNECTOR_SECRET?: string
}

export async function getEnv(): Promise<AppEnv> {
  const { env } = await getCloudflareContext({ async: true })
  return env as unknown as AppEnv
}

export async function getDb(): Promise<Db> {
  return createDb((await getEnv()).DB)
}

/** Lets work (like sending push notices) finish after the response has gone out. */
export async function afterResponse(work: Promise<unknown>): Promise<void> {
  try { (await getCloudflareContext({ async: true })).ctx.waitUntil(work.catch((e) => console.error(e))) }
  catch { await work.catch((e) => console.error(e)) }
}
