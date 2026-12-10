import type { DeepShape } from '../t'
import type { ar } from './ar'

/**
 * The shape every language must have, derived from Arabic: same keys, strings stay strings, plural objects become
 * `Plural` (en/ur give only the categories they use, at least `other`). en/ur files declare `satisfies Dict[...]`,
 * so a missing or extra key fails tsc in the file that has it.
 */
export type Dict = DeepShape<typeof ar>
