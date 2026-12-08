// The Worker entry: OpenNext's generated fetch handler, plus an hourly cron for the night-before reminder (ADR-001).
// @ts-ignore `.open-next/worker.js` is generated at build time
import { default as handler } from './.open-next/worker.js'
import { createDb, type D1Like } from './src/lib/db'
import { sendNightBefore } from './src/lib/tripDay'

export default {
  fetch: handler.fetch,
  async scheduled(event: { scheduledTime: number }, env: { DB: D1Like }, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(sendNightBefore(createDb(env.DB), new Date(event.scheduledTime)))
  },
}
