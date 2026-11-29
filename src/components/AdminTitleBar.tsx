'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

/** The page title, shown small in a bar at the top once the large title has scrolled away. */
export function AdminTitleBar() {
  const path = usePathname()
  const [title, setTitle] = useState('')
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const heading = document.querySelector<HTMLElement>('.adm-main h1')
    setTitle(heading?.textContent ?? '')
    setShown(false)
    if (!heading) return
    const watcher = new IntersectionObserver(([entry]) => setShown(!entry.isIntersecting), { rootMargin: '-52px 0px 0px 0px' })
    watcher.observe(heading)
    return () => watcher.disconnect()
  }, [path])

  if (!title) return null
  return <div className={`adm-bar${shown ? ' on' : ''}`} aria-hidden="true"><span>{title}</span></div>
}
