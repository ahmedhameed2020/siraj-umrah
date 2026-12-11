'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

/**
 * Keeps the contract preview beside the form in step with what is typed: a moment after the fields change,
 * the page is asked again with the typed details in the address (?d=), and the server draws the real contract.
 * Nothing is saved until «حفظ بيانات العقد».
 */
export function ContractLive({ formId }: { formId: string }) {
  const router = useRouter()
  const path = usePathname()
  const last = useRef<string | null>(null)
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null
    if (!form) return
    const read = () => {
      const o: Record<string, string> = {}
      new FormData(form).forEach((v, k) => { if (typeof v === 'string' && k !== 'tripId') o[k] = v })
      return JSON.stringify(o)
    }
    last.current = read()
    // Polling catches every kind of field (date pickers set their value without an input event).
    const timer = setInterval(() => {
      const now = read()
      if (now === last.current) return
      last.current = now
      const q = new URLSearchParams(window.location.search)
      q.set('tab', 'contract')
      q.set('d', now)
      q.delete('done'); q.delete('error')
      router.replace(`${path}?${q.toString()}`, { scroll: false })
    }, 700)
    return () => clearInterval(timer)
  }, [formId, path, router])
  return null
}
