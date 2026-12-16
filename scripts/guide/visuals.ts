/** The visual production registry (ADR-014): `npm run guide visuals` writes the manifest, the JSON and the cost sheet from it. */
import { readFileSync, writeFileSync } from 'node:fs'
import { CHAPTERS } from '../../src/content/guide/chapters'

/** A: AI editorial scene. B: AI educational illustration. C: licensed real photograph. D: precision diagram drawn in code. */
type Category = 'A' | 'B' | 'C' | 'D'
type Review = 'religious' | 'architectural' | 'medical' | 'design'
interface Seed { id: string; ch: number; cat: Category; purpose: string; alt: string; scene?: string; ratio?: string; review: Review[]; use: 'PWA' | 'PDF' | 'PWA+PDF'; refs?: string; pilot?: number; done?: string }

export const MODEL = 'xai/grok-imagine-image-2.0', PRICE = 0.08, PRICE_SEEN = 'صفحة النموذج في Higgsfield، 16-12-2026: دقة 2k بجودة medium بـ0.08$، و1k medium أو 2k low بـ0.06$، و1k low بـ0.04$'
interface Request { asset: string; try: number; at: string; usd: number; requestId: string; status: string; file?: string; note: string }
const SPEND = JSON.parse(readFileSync('docs/guide/visual-spend.json', 'utf8')) as { capUsd: number; requests: Request[] }
/** The try kept for each pilot, and what a person still has to say about it. */
const PICKED: Record<string, { file: string; state: string }> = {
  'RQ-001': { file: 'rq-001-t1.png', state: 'visually approved, awaiting religious review' }, 'RQ-002': { file: 'rq-002-t8.png', state: 'visually approved, reference only' }, 'RQ-003': { file: 'rq-003-t2.png', state: 'visually approved, awaiting religious review' },
  'RQ-004': { file: 'rq-004-t5.png', state: 'generated, not accurate enough' }, 'RQ-005': { file: 'rq-005-t5.png', state: 'visually approved, awaiting religious review' },
  ...Object.fromEntries(([['007', 1], ['008', 2], ['009', 1], ['010', 2], ['011', 1], ['012', 1], ['040', 1], ['044', 2]] as const).map(([n, t]) => [`RQ-${n}`, { file: `rq-${n}-t${t}.png`, state: 'generated, awaiting owner and religious approval' }])),
}
const spent = (id?: string) => SPEND.requests.filter((r) => !id || r.asset === id).reduce((n, r) => n + r.usd, 0)
const TRIES = 3, EDITS = 1
const STYLE = 'Calm premium editorial look, natural soft light, true-to-life skin and fabric, restrained palette of deep green #123D35, warm ivory #FAF7EF, muted gold #B89B5E and sage #DCE8DF. Modest, dignified, unhurried. Quiet empty area kept for a programmatic title. No writing of any kind in the image.'
const FLAT = 'Refined educational illustration in consistent soft-shaded style, clean edges, plain warm ivory #FAF7EF background, palette of deep green, muted gold and sage, one clear subject, generous margin. No writing, no numbers, no arrows; labels are added later in code.'
const NEGATIVE = 'text, letters, Arabic script, calligraphy, Quran verses, numbers, arrows, logos, watermark, signage, women, children in focus, celebrities, depiction of prophets or companions, halo, cartoon, caricature, clipart, extra fingers, distorted hands, stitched garments on pilgrims in ihram, covered heads on men in ihram, shoes inside the mosque, distorted or invented Kaaba details, heavy gold, lens flare, crowds in distress'
const CHARACTER = 'the same man as in the reference sheet RQ-002: mid-forties, short dark beard with some grey, warm brown skin, kind calm face'

const S: Seed[] = [
  { id: 'RQ-001', pilot: 1, ch: 1, cat: 'A', purpose: 'غلاف الدليل والشاشة الأولى', ratio: '9:16', use: 'PWA+PDF', review: ['religious', 'design'], alt: 'معتمر بثياب الإحرام من الخلف ينظر إلى أفق هادئ عند الفجر', scene: 'Full-height portrait cover. A single male pilgrim in two plain unstitched white ihram cloths, upper cloth over both shoulders, head bare, seen from behind from the waist up, standing still at dawn on a quiet stone terrace, looking toward a soft open horizon of low desert hills. The Kaaba is not shown. He stands in the lower third; the upper half is calm gradient sky for the title.' },
  { id: 'RQ-002', pilot: 2, ch: 1, cat: 'A', purpose: 'ورقة الشخصية المرجعية لبقية المشاهد', ratio: '3:2', use: 'PWA', review: ['religious', 'design'], alt: 'الشخصية المرجعية: رجل في الأربعينيات بثياب الإحرام من أربع زوايا', scene: 'Character reference sheet on a plain ivory studio background: one man, mid-forties, short dark beard with some grey, warm brown skin, kind calm face, medium build, shown four times at equal size with identical face and clothing: front, three-quarter, side profile, and back. He wears a plain white unstitched lower cloth from navel to mid-shin and a plain white upper cloth covering both shoulders, head bare, simple open sandals that leave the ankle bones and the top of the foot visible. Arms relaxed, neutral expression, even light, full body visible. The person is invented and resembles no real individual.' },
  { id: 'RQ-003', pilot: 3, ch: 2, cat: 'B', purpose: 'تجهيز الحقيبة قبل السفر', ratio: '4:3', use: 'PWA+PDF', review: ['design'], alt: 'حقيبة مفتوحة وحولها ثياب الإحرام ونعلان وعلبة دواء وشاحن وقارورة ماء', scene: 'Tidy overhead view of an open medium suitcase on an ivory surface. Around it, evenly spaced and each clearly recognisable: two folded plain white ihram cloths, a pair of simple open sandals, a plain waist belt with a pocket, a small weekly pill box, a phone power bank with cable, an unlabelled soap bar, a small water bottle, a closed plain dark-green passport cover with no emblem, a compact umbrella, a small drawstring bag. No people.' },
  { id: 'RQ-004', pilot: 4, ch: 6, cat: 'B', purpose: 'منظور تعليمي للكعبة والحجر والمقام', ratio: '1:1', use: 'PWA+PDF', review: ['religious', 'architectural'], refs: 'ثلاث صور مرخّصة على الأقل: واجهة الباب، وجهة الحجر، ومن أعلى', alt: 'مجسم تعليمي للكعبة يظهر الباب والحجر الأسود وحجر إسماعيل ومقام إبراهيم', scene: 'Isometric educational model of the Kaaba built strictly from the supplied reference photographs: correct proportions, door on the north-eastern face, Black Stone at the eastern corner, black covering with its band left plain without any script, the low semicircular Hijr wall opposite the north-western face with both openings, golden spout above it, Maqam Ibrahim in its glass case in front of the door side. Empty white marble floor, no people, even light, accurate geometry over beauty.' },
  { id: 'RQ-005', pilot: 5, ch: 12, cat: 'A', purpose: 'مساعدة كبير السن', ratio: '3:2', use: 'PWA+PDF', review: ['religious', 'design'], alt: 'شاب يدفع كرسيًا متحركًا يجلس عليه رجل مسن في ممر واسع', scene: `A younger male companion in modest everyday clothes gently pushes a standard wheelchair; seated in it an elderly man, about seventy-five, white beard, in plain white ihram cloths with head bare, relaxed and smiling slightly. Wide, bright, uncrowded marble walkway with soft depth, no identifiable landmark. Both men have natural hands; the companion's hands are on the push handles, the elderly man's hands rest in his lap. Respectful eye-level view.` },

  { id: 'RQ-006', ch: 1, cat: 'B', purpose: 'خط الرحلة: أربع محطات', use: 'PWA+PDF', ratio: '16:9', review: ['religious'], alt: 'أربعة رموز: ثياب إحرام، وحجر الكعبة، وتلّان، ومقص', scene: 'Four separate small still-life objects in a row with wide gaps: folded white cloths, a plain black cube with a gold band, two low rocky hills, a pair of barber scissors.' },
  { id: 'RQ-007', ch: 2, cat: 'A', purpose: 'مراجعة الأوراق في البيت', use: 'PWA', ratio: '3:2', review: ['design'], alt: 'رجل يراجع أوراق سفره على طاولة في بيته', scene: `At a home table in evening light, ${CHARACTER}, in an ordinary plain shirt, checks a blank-covered passport and a phone with a dark screen beside an open suitcase.` },
  { id: 'RQ-008', ch: 2, cat: 'B', purpose: 'علبة الدواء وبطاقة الطفل', use: 'PWA+PDF', ratio: '4:3', review: ['medical'], alt: 'علبة دواء أسبوعية وبطاقة تعريف فارغة بحبل', scene: 'A weekly pill organiser with blank lids, a folded blank prescription sheet and a blank identity card on a lanyard.' },
  { id: 'RQ-009', ch: 3, cat: 'A', purpose: 'التجمع عند الحافلة', use: 'PWA', ratio: '16:9', review: ['design'], alt: 'رجال يصعدون إلى حافلة حديثة عند الصباح', scene: `Early morning. ${CHARACTER}, in modest travel clothes, hands a suitcase to a driver beside a modern plain white coach with no markings; three other men of different nationalities wait in an orderly line.` },
  { id: 'RQ-010', ch: 3, cat: 'A', purpose: 'استراحة الطريق', use: 'PWA', ratio: '3:2', review: ['design'], alt: 'الحافلة متوقفة في استراحة على طريق صحراوي', scene: 'A plain white coach parked at a clean desert roadside rest stop at golden hour, a few men of different nationalities stretching and drinking water in the shade.' },
  { id: 'RQ-011', ch: 3, cat: 'B', purpose: 'ما يبقى معك في المقصورة', use: 'PWA+PDF', ratio: '4:3', review: ['design'], alt: 'حقيبة يد فيها جواز ودواء وثياب إحرام وماء', scene: 'A small open shoulder bag showing a plain passport cover, pill box, folded white cloths and a water bottle.' },
  { id: 'RQ-012', ch: 4, cat: 'B', purpose: 'لباس الإحرام للرجل بأجزائه', use: 'PWA+PDF', ratio: '3:4', review: ['religious'], refs: 'RQ-002', alt: 'رجل بالإزار والرداء ونعلين، والرأس مكشوف', scene: `Full-length front view of ${CHARACTER}, wearing the lower cloth and upper cloth over both shoulders, head bare, open sandals leaving the ankle bones visible. Plain ivory background, space on both sides for labels.` },
  { id: 'RQ-013', ch: 4, cat: 'B', purpose: 'طريقة لف الإزار: ثلاث خطوات', use: 'PWA+PDF', ratio: '16:9', review: ['religious'], refs: 'RQ-002', alt: 'ثلاث خطوات للف الإزار وتثبيته', scene: `Three equal separate views of ${CHARACTER}, torso modestly covered by the upper cloth: holding the lower cloth open behind him, wrapping it across the front, fastening it with a plain belt.` },
  { id: 'RQ-014', ch: 4, cat: 'B', purpose: 'لباس المرأة: الثياب وحدها', use: 'PWA+PDF', ratio: '4:3', review: ['religious'], alt: 'عباءة وغطاء رأس مطويان، ونقاب وقفازان جانبًا', scene: 'Garments only, no person: a neatly folded modest loose robe and headscarf in dark green, and set apart at the side a folded face veil and a pair of gloves.' },
  { id: 'RQ-015', ch: 4, cat: 'B', purpose: 'محظورات الإحرام: أشياء', use: 'PWA+PDF', ratio: '4:3', review: ['religious'], alt: 'عطر ومقص أظافر ومقص شعر وقميص وقبعة', scene: 'Five separate objects in a loose grid with wide gaps: unlabelled perfume bottle, nail clippers, hair scissors, a folded shirt, a cap.' },
  { id: 'RQ-016', ch: 4, cat: 'D', purpose: 'خريطة المواقيت', use: 'PWA+PDF', review: ['religious', 'architectural'], alt: 'المواقيت الخمسة حول مكة', done: 'drawing.miqat-map' },
  { id: 'RQ-017', ch: 4, cat: 'C', purpose: 'مسجد الميقات في السيل الكبير', use: 'PWA', review: ['architectural'], alt: 'مسجد ميقات قرن المنازل من الخارج' },
  { id: 'RQ-018', ch: 4, cat: 'C', purpose: 'مسجد ذي الحليفة', use: 'PWA', review: ['architectural'], alt: 'مسجد ذي الحليفة من الخارج' },
  { id: 'RQ-019', ch: 4, cat: 'A', purpose: 'الإحرام في الطائرة', use: 'PWA', ratio: '3:2', review: ['religious'], refs: 'RQ-002', alt: 'رجل بثياب الإحرام جالس قرب نافذة الطائرة', scene: `Inside a plain aircraft cabin, ${CHARACTER}, in ihram cloths, seated by the window in soft daylight, hands resting, calm.` },
  { id: 'RQ-020', ch: 5, cat: 'C', purpose: 'الوصول: المسجد الحرام من الخارج', use: 'PWA+PDF', review: ['architectural'], alt: 'المسجد الحرام من الساحة الخارجية' },
  { id: 'RQ-021', ch: 5, cat: 'B', purpose: 'تصوير باب الفندق وبطاقته', use: 'PWA', ratio: '4:3', review: ['design'], alt: 'يد تصوّر مدخل فندق بالجوال', scene: 'A man\'s hand holding a phone with a dark screen toward a plain hotel entrance with no sign, a blank key card in the other hand.' },
  { id: 'RQ-022', ch: 5, cat: 'D', purpose: 'نقطة لقاء واحدة خارج الحرم', use: 'PWA+PDF', review: ['design'], alt: 'رسم: المجموعة تتفق على باب واحد' },
  { id: 'RQ-023', ch: 6, cat: 'D', purpose: 'مسار الطواف من أعلى', use: 'PWA+PDF', review: ['religious', 'architectural'], alt: 'يبدأ من الحجر الأسود وينتهي عنده، والكعبة عن اليسار', done: 'drawing.tawaf' },
  { id: 'RQ-024', ch: 6, cat: 'D', purpose: 'الطواف من خارج الحجر', use: 'PWA+PDF', review: ['religious'], alt: 'المسار الصحيح خارج حجر إسماعيل', done: 'drawing.hijr' },
  { id: 'RQ-025', ch: 6, cat: 'B', purpose: 'الاضطباع', use: 'PWA+PDF', ratio: '3:4', review: ['religious'], refs: 'RQ-002', alt: 'وسط الرداء تحت الكتف الأيمن وطرفاه على الأيسر', scene: `Waist-up front view of ${CHARACTER}: the upper cloth passes under his right armpit leaving the right shoulder bare, both ends over his left shoulder. Viewer sees his right shoulder on the left side of the picture.` },
  { id: 'RQ-026', ch: 6, cat: 'B', purpose: 'الإشارة إلى الحجر الأسود من بعيد', use: 'PWA+PDF', ratio: '3:4', review: ['religious'], refs: 'RQ-002', alt: 'رجل يرفع يده اليمنى مشيرًا من بعيد', scene: `${CHARACTER}, in ihram with the right shoulder bare, standing and raising his right hand, palm forward, at shoulder height. Plain background, nothing else shown.` },
  { id: 'RQ-027', ch: 6, cat: 'C', purpose: 'صحن المطاف', use: 'PWA+PDF', review: ['architectural'], alt: 'المطاف من الأدوار العليا' },
  { id: 'RQ-028', ch: 6, cat: 'C', purpose: 'العلامة الخضراء المقابلة للحجر الأسود', use: 'PWA', review: ['architectural'], alt: 'الضوء الأخضر الدال على محاذاة الحجر الأسود' },
  { id: 'RQ-029', ch: 7, cat: 'B', purpose: 'ركعتان خلف المقام أو حيث تيسر', use: 'PWA+PDF', ratio: '3:2', review: ['religious', 'architectural'], refs: 'RQ-002', alt: 'رجل يصلي في مكان غير مزدحم وقد غطى كتفيه', scene: `${CHARACTER}, in ihram with both shoulders covered, standing in prayer with right hand over left on the chest, seen from the side, on plain white marble, empty space around him.` },
  { id: 'RQ-030', ch: 7, cat: 'B', purpose: 'الشرب من زمزم', use: 'PWA+PDF', ratio: '4:3', review: ['religious'], alt: 'كوب ماء وحافظة ماء بلا كتابة', scene: 'A plain tan water dispenser with no writing and a simple paper cup filled with clear water on white marble.' },
  { id: 'RQ-031', ch: 8, cat: 'D', purpose: 'مسار السعي', use: 'PWA+PDF', review: ['religious', 'architectural'], alt: 'من الصفا إلى المروة وبينهما العلمان', done: 'drawing.say' },
  { id: 'RQ-032', ch: 8, cat: 'D', purpose: 'عد الأشواط السبعة', use: 'PWA+PDF', review: ['religious'], alt: 'الذهاب شوط والرجوع شوط', done: 'drawing.say-count' },
  { id: 'RQ-033', ch: 8, cat: 'B', purpose: 'الدعاء على الصفا', use: 'PWA+PDF', ratio: '3:4', review: ['religious'], refs: 'RQ-002', alt: 'رجل يرفع يديه بالدعاء', scene: `${CHARACTER}, in ihram with both shoulders covered, standing with both palms raised open in supplication at chest height, face calm, three-quarter view, plain background.` },
  { id: 'RQ-034', ch: 8, cat: 'C', purpose: 'المسعى والأضواء الخضراء', use: 'PWA+PDF', review: ['architectural'], alt: 'المسعى من الداخل وعلامة الضوء الأخضر' },
  { id: 'RQ-035', ch: 9, cat: 'B', purpose: 'الحلق والتقصير للرجل', use: 'PWA+PDF', ratio: '4:3', review: ['religious'], refs: 'RQ-002', alt: 'حلاق يقصر شعر رجل جالس', scene: `A barber in a plain apron trims the hair of ${CHARACTER}, seated in ihram cloths, clean shop with no signs.` },
  { id: 'RQ-036', ch: 9, cat: 'B', purpose: 'قدر الأنملة: خصلة ومقص', use: 'PWA+PDF', ratio: '4:3', review: ['religious'], alt: 'أطراف خصلة شعر ومقص، والقدر المقصوص طرف إصبع', scene: 'Close view of only the tips of a gathered lock of dark hair beside small scissors and, for scale, one adult fingertip. No face and no person.' },
  { id: 'RQ-037', ch: 10, cat: 'A', purpose: 'رأس مكتبة الأدعية', use: 'PWA', ratio: '16:9', review: ['religious', 'design'], alt: 'كفّان مرفوعتان بالدعاء في ضوء هادئ', scene: 'Close, respectful view of a man\'s two open palms raised in supplication, white cloth at the wrists, soft dawn light, very shallow depth.' },
  { id: 'RQ-038', ch: 11, cat: 'B', purpose: 'حقيبة المعتمرة', use: 'PWA+PDF', ratio: '4:3', review: ['religious'], alt: 'عباءة وغطاء رأس وحذاء مريح وحقيبة صغيرة', scene: 'Objects only, no person: folded modest robe, headscarf, comfortable closed flat shoes, small zip pouch, unlabelled unscented soap.' },
  { id: 'RQ-039', ch: 12, cat: 'B', purpose: 'نقاط فحص الكرسي المتحرك', use: 'PWA+PDF', ratio: '1:1', review: ['medical'], alt: 'كرسي متحرك عليه موضع الفرامل ومسند القدم', scene: 'A standard empty wheelchair in three-quarter view with brakes, footrests and push handles clearly visible.' },
  { id: 'RQ-040', ch: 12, cat: 'A', purpose: 'استراحة على المهل', use: 'PWA', ratio: '3:2', review: ['design'], alt: 'رجل مسن يجلس ويشرب الماء ومعه رفيقه', scene: 'An elderly man with a white beard in modest clothes rests on a bench in the shade drinking water, a younger male companion beside him holding the bottle cap.' },
  { id: 'RQ-041', ch: 13, cat: 'C', purpose: 'المسجد النبوي', use: 'PWA+PDF', review: ['architectural'], alt: 'المسجد النبوي والقبة الخضراء من الساحة' },
  { id: 'RQ-042', ch: 13, cat: 'C', purpose: 'مسجد قباء', use: 'PWA', review: ['architectural'], alt: 'مسجد قباء من الخارج' },
  { id: 'RQ-043', ch: 13, cat: 'A', purpose: 'الطريق إلى المدينة', use: 'PWA', ratio: '16:9', review: ['design'], alt: 'طريق بين الجبال ونخيل عند الغروب', scene: 'A quiet road between dark volcanic hills and date palms at soft sunset, no buildings, no vehicles, no people.' },
  { id: 'RQ-044', ch: 14, cat: 'B', purpose: 'الوقاية من الحر', use: 'PWA+PDF', ratio: '4:3', review: ['medical'], alt: 'مظلة وقارورة ماء ومنشفة مبللة', scene: 'An open plain light-coloured umbrella, a water bottle, a damp folded towel and an unlabelled sachet of rehydration salts.' },
  { id: 'RQ-045', ch: 14, cat: 'A', purpose: 'ضعت عن المجموعة', use: 'PWA', ratio: '3:2', review: ['design'], alt: 'رجل واقف في مكان آمن ينظر إلى جواله', scene: `${CHARACTER}, in modest clothes, has stepped aside beside a plain pillar in a bright walkway and looks calmly at his phone; a few blurred passers-by in the distance.` },
  { id: 'RQ-046', ch: 14, cat: 'B', purpose: 'وضع من أصابه إعياء من الحر', use: 'PWA+PDF', ratio: '3:2', review: ['medical'], alt: 'رجل ممدد في الظل وقدماه مرفوعتان قليلًا ومعه مساعد', scene: 'A man in modest clothes lies on his back in the shade with his feet slightly raised on a folded bag, another man kneels beside him fanning him.' },
  { id: 'RQ-047', ch: 15, cat: 'B', purpose: 'رأس فصل الأخطاء: عطر بجوار ثياب الإحرام', use: 'PWA+PDF', ratio: '4:3', review: ['religious'], alt: 'قارورة عطر بجوار ثياب إحرام مطوية', scene: 'An unlabelled perfume bottle standing apart from two folded white ihram cloths.' },
  { id: 'RQ-048', ch: 15, cat: 'B', purpose: 'التصوير يعيق الحركة', use: 'PWA', ratio: '3:2', review: ['religious'], alt: 'رجل يوقف الناس خلفه وهو يصور بجواله', scene: 'In a bright plain marble walkway a man has stopped to hold up his phone, and two men behind him have to pause. No landmark visible.' },
  { id: 'RQ-049', ch: 16, cat: 'A', purpose: 'رأس فصل الأسئلة: معتمر يسأل المشرف', use: 'PWA', ratio: '3:2', review: ['design'], alt: 'معتمر يتحدث مع المشرف', scene: `${CHARACTER}, in modest clothes, talks with a friendly male group leader holding a closed plain folder, in a quiet hotel lobby with no signs.` },
  { id: 'RQ-050', ch: 17, cat: 'A', purpose: 'العودة إلى الأهل', use: 'PWA+PDF', ratio: '3:2', review: ['design'], alt: 'رجل عند باب بيته وبيده حقيبته', scene: `${CHARACTER}, in modest clothes, at the open door of a warmly lit home at evening with a suitcase and a small box of dates, smiling gently.` },
  { id: 'RQ-051', ch: 17, cat: 'B', purpose: 'قبل أن تغادر الغرفة', use: 'PWA+PDF', ratio: '4:3', review: ['design'], alt: 'جواز وجوال وشاحن ودواء على طاولة الفندق', scene: 'A plain passport cover, a phone with a dark screen, a charger, a pill box and blank key card lined up on a bedside table.' },
]
const ai = (a: Seed) => a.cat === 'A' || a.cat === 'B'
const cost = PRICE * (TRIES + EDITS)
export const ASSETS = S.map((a) => ({
  id: a.id, filename: `${a.id.toLowerCase()}${ai(a) || a.cat === 'C' ? '.webp' : '.svg'}`, chapter: a.ch, purpose: a.purpose, category: a.cat, pilot: a.pilot ?? null,
  prompt: a.scene ? `${a.scene} ${a.cat === 'A' ? STYLE : FLAT}` : null, negativePrompt: ai(a) ? NEGATIVE : null, model: ai(a) ? MODEL : null,
  aspectRatio: a.ratio ?? null, resolution: ai(a) ? '2k' : null, composition: a.scene ? a.scene.split('. ')[0] : null, background: a.cat === 'A' ? 'مشهد حقيقي هادئ' : a.cat === 'B' ? '#FAF7EF' : null,
  references: a.refs ?? null, estimatedCostUsd: ai(a) ? Number(cost.toFixed(2)) : 0, actualCostUsd: spent(a.id) ? Number(spent(a.id).toFixed(2)) : null, requestId: SPEND.requests.find((r) => r.file?.endsWith(PICKED[a.id]?.file ?? '?'))?.requestId ?? null, master: PICKED[a.id]?.file ?? null,
  source: a.cat === 'D' ? (a.done ?? 'يُرسم بالكود') : a.cat === 'C' ? 'يُحدد: صورة حقيقية برخصة مكتوبة' : null, licence: a.cat === 'C' ? 'مطلوبة قبل الاستخدام' : a.cat === 'D' ? 'ملك المشروع' : null,
  reviews: a.review, status: a.cat === 'D' ? (a.done ? 'drawn, awaiting approval' : 'planned') : PICKED[a.id] ? PICKED[a.id]!.state : a.cat === 'C' ? 'awaiting licensed source' : 'planned, after pilot approval',
  usage: a.use, alt: a.alt, version: 1,
}))

const cell = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|')
export function writeVisuals() {
  writeFileSync('docs/guide/visual-assets.json', JSON.stringify({ styleA: STYLE, styleB: FLAT, negativePrompt: NEGATIVE, model: MODEL, listedPriceUsd: PRICE, assets: ASSETS }, null, 1) + '\n')
  const n = (c: Category) => ASSETS.filter((a) => a.category === c).length, gen = ASSETS.filter((a) => a.model), pilots = ASSETS.filter((a) => a.pilot).sort((a, b) => a.pilot! - b.pilot!)
  const STATUS: Record<string, string> = { 'drawn, awaiting approval': 'مرسوم، ينتظر الاعتماد', planned: 'مخطط', 'generated, awaiting owner and religious approval': 'وُلّدت، تنتظر اعتماد المالك والمراجع', 'visually approved, reference only': 'معتمدة بصريًا، مرجع داخلي للشخصية', 'visually approved, awaiting religious review': 'معتمدة بصريًا، تنتظر المراجعة المختصة', 'generated, not accurate enough': 'وُلّدت، ولم تبلغ الدقة المطلوبة', 'awaiting licensed source': 'ينتظر صورة مرخّصة', 'planned, after pilot approval': 'بعد اعتماد العينات' }
  const REV: Record<string, string> = { religious: 'شرعية', architectural: 'معمارية', medical: 'طبية', design: 'تصميم' }
  writeFileSync('docs/guide/VISUAL-ASSET-MANIFEST.md', `# سجل المواد البصرية لرفيق المعتمر

يُولَّد هذا الملف من \`scripts/guide/visuals.ts\` بالأمر \`npm run guide visuals\`. لا تعدّله يدويًا. النسخة الآلية الكاملة بكل الحقول في \`visual-assets.json\`.

**اعتُمدت الهوية البصرية V1.0 (انظر VISUAL-APPROVALS.md). الدفعة الأولى تنتظر رأي المالك. لا اعتماد شرعيًا لأي صورة.** ${ASSETS.length} مادة: ${n('A')} مشهدًا تحريريًا (A)، و${n('B')} رسمًا تعليميًا (B)، و${n('C')} صور حقيقية مرخّصة (C)، و${n('D')} رسوم دقيقة بالكود (D).

## قواعد ثابتة

- الكعبة والمشاعر لا تُستعمل من الذكاء الاصطناعي إلا RQ-004، ومن صور مرجعية مرخّصة، وبعد مراجعة معمارية وشرعية.
- لا نصوص ولا أرقام ولا أسهم ولا آيات داخل الصور. الشرح يُضاف بالكود بالعربية والإنجليزية والأردية.
- الأشخاص رجال من جنسيات مختلفة، ولا يشبهون أحدًا بعينه. ما يخص المرأة يُشرح بالثياب والأدوات وحدها.
- لا تُرسل إلى واجهة التوليد صور معتمرين ولا جوازات ولا بيانات حجز.
- تُنزَّل النتيجة وتُحفظ عندنا، لأن روابط Higgsfield مؤقتة.

| المعرّف | الفصل | الغرض | النوع | المقاس | المراجعة | الاستخدام | الحالة |
|---|---|---|---|---|---|---|---|
${ASSETS.map((a) => `| ${a.id}${a.pilot ? ` (عينة ${a.pilot})` : ''} | ${a.chapter}. ${CHAPTERS.find((c) => c.n === a.chapter)!.title} | ${cell(a.purpose)} | ${a.category} | ${a.aspectRatio ?? '—'} | ${a.reviews.map((r) => REV[r]).join('، ')} | ${a.usage} | ${STATUS[a.status]} |`).join('\n')}

## العينات الخمس

${pilots.map((a) => `### عينة ${a.pilot}: ${a.purpose} (${a.id})\n\n- النموذج: \`${a.model}\`، المقاس ${a.aspectRatio}، الدقة ${a.resolution}، الجودة medium\n- المراجع: ${a.references ?? 'بلا مراجع'}\n- النص البديل: ${a.alt}\n- التكلفة المقدّرة: ${a.estimatedCostUsd!.toFixed(2)} دولار (${TRIES} محاولات وتعديل واحد)\n\n\`\`\`text\n${a.prompt}\n\nAvoid: ${a.negativePrompt}\n\`\`\`\n`).join('\n')}
النموذج المختار لا يذكر في توثيقه حقلًا للوصف السلبي، فيُلحق سطر Avoid بالوصف نفسه.
`)
  writeFileSync('docs/guide/VISUAL-PRODUCTION-COSTS.md', `# تكلفة الإنتاج البصري

الحالة: **اعتُمدت الهوية البصرية V1.0، ووُلّدت الدفعة الأولى (8 صور). المسجل حسب السعر المعلن ${spent().toFixed(2)}$ من سقف ${SPEND.capUsd}$. الخصم الفعلي يظهر في لوحة Higgsfield وحدها، ويؤكده المالك. بقية الصور تحتاج ميزانية جديدة.**

## ما تحققنا منه (16-12-2026)

| البند | النتيجة | الدليل |
|---|---|---|
| تكامل Higgsfield قبل المفتاح الجديد | لم يوجد في المستودع ولا البيئة ولا إعدادات Claude Code | بحث في الملفات والمتغيرات |
| الموصل المرتبط بالمحادثة | للقراءة فقط: لا يولّد ولا يرفع | وصف الموصل نفسه |
| رصيد حساب الموقع | 1.85 نقطة، الخطة المجانية | استدعاء فعلي للموصل |
| رصيد API | لا مسار له في الواجهة، يظهر في لوحة Higgsfield فقط | تجربة فعلية |
| المصادقة | \`Authorization: Key …\` من متغيرَي \`HF_API_KEY_ID\` و\`HF_API_KEY_SECRET\` | docs.higgsfield.ai، ونجحت |
| الإرسال والمتابعة | POST إلى مسار النموذج، ثم \`status_url\` حتى completed أو failed أو nsfw أو canceled | موثق، ونجح |
| الإلغاء | وهو في الطابور فقط | موثق، ولم يُجرَّب |
| منع التكرار | ترويسة \`Idempotency-Key\` | موثق، وتُرسل مع كل طلب |
| بقاء الملفات | سبعة أيام | موثق |
| الطلبات الفاشلة أو المرفوضة | لا تُحسب | أسئلة docs.higgsfield.ai |
| الاستخدام التجاري | مسموح، ولا تدّعي الشركة ملكية النتائج | مركز مساعدة Higgsfield، البند 4.4 |

## النماذج

| النموذج | السعر المعلن للصورة | صور مرجعية | لماذا |
|---|---|---|---|
| \`${MODEL}\` | 0.080$ للدقة 2k | حتى 10 | **المختار**: يولّد ويعدّل، ويحافظ على الشخصية بالمراجع، ودقة 2k |
| \`alibaba/qwen-image-3/edit\` | من 0.040$ | 1 إلى 3 | بديل للتعديل |
| \`higgsfield-ai/soul/v2/standard\` | من 0.003$ | لا | بديل رخيص لتجربة الوجوه في العينتين 1 و2 |
| \`recraft/v4.1/text-to-image\` | 0.035$ | لا | بديل للأشياء بلا أشخاص |

سعر النموذج المختار: ${PRICE_SEEN}. أسعار البدائل من صفحة الأسعار العامة ولم تُجرَّب.

## التقدير

| المرحلة | الحساب | التقدير |
|---|---|---|
| العينات الخمس | 5 × (${TRIES} محاولات + ${EDITS} تعديل) × ${PRICE}$ | **${(5 * cost).toFixed(2)}$** |
| بقية الصور بعد اعتماد العينات | ${gen.length - 5} × ${TRIES + EDITS} × ${PRICE}$ | ${((gen.length - 5) * cost).toFixed(2)}$ |
| المجموع | ${gen.length} صورة | ${(gen.length * cost).toFixed(2)}$ |

السقف المعتمد للعينات: **3 دولارات**، يتوقف التوليد عنده. لا شحن تلقائي، ولا إعادة محاولة آلية: طلب فاشل واحد يوقف الدفعة للمراجعة. الصور الحقيقية (C) قد تحتاج شراء ترخيص، ولم نقدّره.

## سجل الإنفاق

| التاريخ | المادة | رقم الطلب | حسب السعر المعلن | المجموع |
|---|---|---|---|---|
${SPEND.requests.map((r, i) => `| ${r.at.slice(0, 16).replace('T', ' ')} | ${r.asset} (${r.try}) | \`${r.requestId}\` | ${r.status === 'completed' ? `${r.usd.toFixed(2)}$` : `0.00$ (${r.status})`} | ${SPEND.requests.slice(0, i + 1).reduce((n, x) => n + x.usd, 0).toFixed(2)}$ |`).join('\n')}

## الصور المرجعية لعينة الكعبة

من ويكيميديا كومنز برخصة CC BY-SA 2.0، واستُعملت مرجعًا للنسب فقط: «Mosquée Masjid el Haram à la Mecque» (Tab59)، و«Last call for Hajis» (Al Jazeera English). تُذكر النسبة إن نُشرت الصورة، وتُراجع مسألة «المشاركة بالمثل» قبل النشر.

## رأينا في عينة الكعبة (RQ-004)

بعد خمس محاولات بقي الباب أخفض من موضعه، وظهر انقطاع في الشاذروان. لا نوصي باعتمادها ولا بمحاولات أخرى. البديل: صورة حقيقية مرخّصة، مع الرسم الدقيق بالكود الموجود في الدليل.
`)
  console.log(`${ASSETS.length} مادة، ${gen.length} بالتوليد، العينات ${(5 * cost).toFixed(2)}$`)
}
