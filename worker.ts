// The Worker entry: OpenNext's generated fetch handler, plus an hourly cron for the night-before reminder and the post-trip review ask (ADR-001),
// the countdown reminders a week, three days and two hours before (ADR-013), the staff morning digest at 08:00 Qatar time (ADR-007), clearing lost-pilgrim positions after a trip (ADR-009),
// and deleting travellers' replaced document files 30 days after they were replaced.
// @ts-ignore `.open-next/worker.js` is generated at build time
import { default as handler } from './.open-next/worker.js'
import { createDb, type D1Like } from './src/lib/db'
import { purgeRetiredFiles } from './src/lib/documents'
import type { BucketLike } from './src/lib/env'
import { sendMorningDigest } from './src/lib/digest'
import { purgeOldPositions } from './src/lib/lost'
import { sendCountdown } from './src/lib/reminders'
import { sendNightBefore, sendReviewAsk } from './src/lib/tripDay'

export default {
  fetch: handler.fetch,
  async scheduled(event: { scheduledTime: number }, env: { DB: D1Like; DOCS: BucketLike }, ctx: { waitUntil(p: Promise<unknown>): void }) {
    const db = createDb(env.DB), at = new Date(event.scheduledTime)
    ctx.waitUntil(Promise.all([sendNightBefore(db, at), sendCountdown(db, at), sendReviewAsk(db, at), sendMorningDigest(db, at), purgeOldPositions(db, at), purgeRetiredFiles(db, env.DOCS, at)]))
  },
}
