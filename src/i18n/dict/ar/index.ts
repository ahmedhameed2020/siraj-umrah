/** The Arabic dictionary: the source of truth for every key (ADR-011). One file per namespace. */
import { common } from './common'
import { guide } from './guide'
import { lost } from './lost'
import { portal } from './portal'
import { push } from './push'
import { shell } from './shell'
import { site } from './site'

export const ar = { common, shell, portal, guide, site, lost, push }
