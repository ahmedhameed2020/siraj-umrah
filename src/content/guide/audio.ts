import type { AudioTrack } from './types'
/**
 * The spoken companion. Empty until recordings exist and are approved: a track is published only with a licence, its own
 * approval, and while the text it reads is still the approved one (textHash). See docs/guide/audio.md.
 */
export const AUDIO: AudioTrack[] = []
