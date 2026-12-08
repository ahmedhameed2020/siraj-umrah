// The Worker entry: OpenNext's generated fetch handler, plus an hourly cron for the night-before reminder and the post-trip review ask (ADR-001).
// @ts-ignore `.open-next/worker.js` is generated at build time
import { default as handler } from './.open-next/worker.js'
import { createDb, type D1Like } from './src/lib/db'
import { sendNightBefore, sendReviewAsk } from './src/lib/tripDay'

export default {
  fetch: handler.fetch,
  async scheduled(event: { scheduledTime: number }, env: { DB: D1Like }, ctx: { waitUntil(p: Promise<unknown>): void }) {
    const db = createDb(env.DB), at = new Date(event.scheduledTime)
    ctx.waitUntil(Promise.all([sendNightBefore(db, at), sendReviewAsk(db, at)]))
  },
}
