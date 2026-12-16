import type { GuideRecord } from '../types'
import { CARE } from './care'
import { CORRECTIONS } from './corrections'
import { DUAS } from './duas'
import { FAQ } from './faq'
import { JOURNEY } from './journey'
import { MISTAKES } from './mistakes'
import { RITES } from './rites'
export const RECORDS: GuideRecord[] = [...JOURNEY, ...RITES, ...DUAS, ...CARE, ...MISTAKES, ...FAQ, ...CORRECTIONS]
