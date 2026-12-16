/** What a narrator reads, taken from the records themselves, with the fingerprint each recording must carry (audio.ts textHash). */
import { writeFileSync } from 'node:fs'
import { CHAPTERS } from '../../src/content/guide/chapters'
import { ayah, hadith, hashOf, stateOf, allItems } from '../../src/content/guide/engine'
import { RECORDS } from '../../src/content/guide/records'

export function writeAudioScripts() {
  const items = allItems(), list = RECORDS.filter((r) => r.kind === 'dua' || (r.kind === 'lesson' && r.chapter >= 4 && r.chapter <= 9))
  const words = list.map((r) => [r.title, ...r.body, r.men, r.women].join(' ').split(/\s+/).length).reduce((a, b) => a + b, 0)
  const part = (r: (typeof list)[number]) => `### ${r.title}\n\n\`${r.id}\`، البصمة \`${hashOf(r)}\`، ${stateOf(items.find((i) => i.id === r.id && i.lang === 'ar')!) === 'approved' ? 'معتمد، جاهز للتسجيل' : 'غير معتمد، لا يُسجل بعد'}\n\n${r.kind === 'dua' ? '' : [...r.body, r.men && `للرجل: ${r.men}`, r.women && `للمرأة: ${r.women}`].filter(Boolean).join('\n\n') + '\n'}${(r.hadith ?? []).map((k) => `\n> [بصوت بشري، بالضبط كما كُتب] ${hadith(k).text}\n`).join('')}${(r.quran ?? []).map((k) => `\n> [تلاوة قارئ بشري برخصة مكتوبة، ولا يُولَّد صوتها] ﴿${ayah(k).text}﴾\n`).join('')}`
  writeFileSync('docs/guide/AUDIO-SCRIPTS.md', `# نصوص الرفيق الصوتي\n\nيُولَّد من \`npm run guide audio\`. ${list.length} مقطعًا، ونحو ${Math.max(1, Math.round(words / 120))} دقيقة شرح بسرعة 120 كلمة في الدقيقة، غير الأذكار والآيات.\n\nلا يبدأ التسجيل قبل اعتماد النص: إن تغير حرف تغيرت البصمة وتوقف المقطع.\n\n- الشرح: صوت بشري، أو صوت مولّد بعد مراجعة بشرية.\n- الأذكار: صوت بشري.\n- القرآن: قارئ بشري برخصة مكتوبة فقط.\n\n${CHAPTERS.map((c) => { const rs = list.filter((r) => r.chapter === c.n); return rs.length ? `## ${c.title}\n\n${rs.map(part).join('\n')}` : '' }).filter(Boolean).join('\n')}`)
  console.log(`docs/guide/AUDIO-SCRIPTS.md: ${list.length}`)
}
