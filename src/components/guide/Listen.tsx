'use client'

import { useRef, useState } from 'react'
import type { AudioTrack } from '@/content/guide/types'
import { useT } from '@/i18n/client'
import { Icon } from './ui'

const SPEEDS = [1, 1.25, 0.75] as const
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** One approved recording (audio.ts). The card around it is its transcript: the recording reads that text and no other. */
export function Listen({ track }: { track: AudioTrack }) {
  const { t } = useT()
  const el = useRef<HTMLAudioElement>(null)
  const [on, setOn] = useState(false)
  const [at, setAt] = useState(0)
  const [speed, setSpeed] = useState(0)
  const next = () => { const i = (speed + 1) % SPEEDS.length; setSpeed(i); if (el.current) el.current.playbackRate = SPEEDS[i]! }
  const toggle = () => {
    const a = el.current; if (!a) return
    if (!a.paused) return a.pause()
    // One voice at a time.
    document.querySelectorAll('audio').forEach((x) => x !== a && x.pause())
    a.playbackRate = SPEEDS[speed]!; a.play().catch(() => setOn(false))
  }
  return (
    <div className="ga-listen" role="group" aria-label={track.title}>
      <audio ref={el} src={track.src} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0) }} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
      <button type="button" className="ga-ib" onClick={toggle} aria-label={t(on ? 'guide.app.audio.pause' : 'guide.app.audio.play')}><Icon name={on ? 'pause' : 'play'} fill={!on} /></button>
      <input type="range" min={0} max={track.seconds} step={1} value={Math.min(at, track.seconds)} aria-label={t('guide.app.audio.seek')} aria-valuetext={clock(at)} onChange={(e) => { const v = Number(e.target.value); setAt(v); if (el.current) el.current.currentTime = v }} />
      <bdi dir="ltr">{clock(at || track.seconds)}</bdi>
      <button type="button" onClick={next} aria-label={t('guide.app.audio.speed')}><bdi dir="ltr">{SPEEDS[speed]}×</bdi></button>
    </div>
  )
}
