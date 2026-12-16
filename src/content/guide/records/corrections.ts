import type { GuideRecord } from '../types'
const c = (id: string, path: string, was: string, now: string, why: string, sources: GuideRecord['sources']): GuideRecord =>
  ({ id: `fix.${id}`, chapter: 0, kind: 'correction', nature: 'religious', title: now, body: [], why, replaces: { path, was }, sources, editions: [] })

/**
 * Corrections to the guide already on the site. `was` is its exact wording (a test compares them), `title` the new
 * wording. Each takes effect only once approved: until then pilgrims keep seeing the published sentence.
 */
export const CORRECTIONS: GuideRecord[] = [
  c('safa-repeat', 'duas.safa.source', 'رواه مسلم (١٢١٨)، ويدعو بعده بما شاء', 'رواه مسلم (١٢١٨). يقوله ثلاث مرات، ويدعو بين ذلك بما شاء', 'النص: «ثم دعا بين ذلك، قال مثل هذا ثلاث مرات».', [{ id: 'h:safa-times' }]),
  c('safa-companion', 'companion.sai.onHill', 'على الصفا والمروة: استقبل القبلة وكبّر وقل الذكر، ثم ادعُ بما شئت.', 'على الصفا والمروة: استقبل القبلة وكبّر، وقل الذكر ثلاث مرات، وادعُ بين ذلك بما شئت.', 'ليوافق نص الحديث.', [{ id: 'h:safa-times' }, { id: 'sifat', at: 'ص 21' }]),
  c('say-steps', 'steps.sai.body.0', 'يرقى الصفا ويقرأ أول الآية، ثم يستقبل القبلة فيكبّر ويذكر الله ويدعو.', 'يقرأ أول الآية حين يقترب من الصفا، ثم يستقبل القبلة فيكبّر، ويقول الذكر ثلاث مرات ويدعو بين ذلك.', 'في الحديث أن القراءة كانت حين دنا من الصفا، والذكر ثلاثًا.', [{ id: 'h:safa-times' }, { id: 'h:safa-start' }, { id: 'sifat', at: 'ص 20–21' }]),
  c('talbiyah-end', 'duas.talbiyah.when', 'التلبية: من الإحرام حتى بدء الطواف', 'التلبية: من الإحرام حتى بدء الطواف، على قول أكثر أهل العلم', 'في المسألة قول آخر نقله الترمذي.', [{ id: 'h:talbiyah-stop' }]),
]
