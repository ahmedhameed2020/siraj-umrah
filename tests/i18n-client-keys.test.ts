/**
 * Client words reach the browser (ADR-011): a client component's `t('ns.key')` only resolves when an `I18nProvider`
 * above it hands that namespace down. A missing slice does not fail tsc (the key exists in the dictionary); the page
 * just shows the raw key, as «site.register.scan.scan» did on the pilgrim's «complete your details» card (Dec 2026).
 *
 * For every page/layout/error file under src/app this walks the imports (components and app files) and tracks which
 * namespaces the providers on the way hand down:
 *   - the layouts above the page (and a layout itself), and the components they import directly (RootDocument → common + shell);
 *   - any file on the way that renders `<I18nProvider … pickMessages(locale, ['x'])>` or `registerMessages(…)`
 *     adds those namespaces for everything it imports.
 * Every `'use client'` file that calls `useT()` must only use keys inside the namespaces handed down to it.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(ROOT, 'src/app')

const read = (f: string) => readFileSync(f, 'utf8')
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []
  })
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(ROOT, 'src', spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null
  if (!base) return null
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(c) && statSync(c).isFile()) return c
  }
  return null
}

/** Components and app files a file imports (libraries and dictionaries hold no client `t` calls of their own). */
function imports(file: string): string[] {
  const out: string[] = []
  for (const m of noComments(read(file)).matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/g)) {
    const target = resolveImport(file, m[1])
    if (!target) continue
    const rel = relative(ROOT, target).split(sep).join('/')
    if (rel.startsWith('src/components/') || rel.startsWith('src/app/')) out.push(target)
  }
  return out
}

/** Namespaces (or dotted prefixes) an `<I18nProvider>` in this file hands down; empty when it renders none. */
export function provided(file: string): string[] {
  const src = noComments(read(file))
  if (!src.includes('<I18nProvider')) return []
  const out: string[] = []
  for (const m of src.matchAll(/pickMessages\([^,]+,\s*\[([^\]]*)\]/g)) {
    for (const n of m[1].matchAll(/['"]([\w.]+)['"]/g)) out.push(n[1])
  }
  if (/registerMessages\(/.test(src)) out.push('site.register', 'site.validation')
  return out
}

/** The static part of every key a client component passes to `t(…)`; a template key keeps its prefix up to `${`. */
export function clientKeys(file: string): string[] {
  const src = noComments(read(file))
  if (!/^\s*['"]use client['"]/.test(src) || !/\buseT\(\)/.test(src)) return []
  const keys = new Set<string>()
  for (const m of src.matchAll(/\bt\(\s*(?:'([\w.]+)'|"([\w.]+)"|`([\w.]*)(?:\$\{|`))/g)) {
    const k = m[1] ?? m[2] ?? m[3]
    if (k && k.includes('.')) keys.add(k)
  }
  return [...keys]
}

const covers = (ns: Set<string>, key: string) => [...ns].some((p) => key === p || key.startsWith(`${p}.`))

/** Layouts above an app file, outermost first. */
function layoutsAbove(file: string): string[] {
  const out: string[] = []
  let dir = dirname(file)
  while (dir.startsWith(APP)) {
    for (const ext of ['tsx', 'ts']) {
      const l = join(dir, `layout.${ext}`)
      if (existsSync(l) && l !== file) out.unshift(l)
    }
    if (dir === APP) break
    dir = dirname(dir)
  }
  return out
}

export interface Gap { entry: string; file: string; key: string; has: string[] }

/** Client keys that no provider above them hands down, per route entry. */
export function gaps(): Gap[] {
  const entries = walk(APP).filter((f) => /[/\\](page|layout|error|not-found|loading|global-not-found)\.tsx$/.test(f))
  const out: Gap[] = []
  const reported = new Set<string>()
  for (const entry of entries) {
    const base = new Set<string>()
    // A layout (or global-not-found) renders its siblings inside the document it imports, so those count too.
    const wrappers = /[/\\](layout|global-not-found)\.tsx$/.test(entry) ? [...layoutsAbove(entry), entry] : layoutsAbove(entry)
    for (const l of wrappers) {
      for (const n of provided(l)) base.add(n)
      for (const i of imports(l)) for (const n of provided(i)) base.add(n)
    }
    const seen = new Set<string>()
    const visit = (file: string, ns: Set<string>) => {
      const sig = `${file}|${[...ns].sort().join(',')}`
      if (seen.has(sig)) return
      seen.add(sig)
      for (const key of clientKeys(file)) {
        if (covers(ns, key)) continue
        const rel = relative(ROOT, file).split(sep).join('/')
        const id = `${relative(ROOT, entry)}|${rel}|${key}`
        if (reported.has(id)) continue
        reported.add(id)
        out.push({ entry: relative(ROOT, entry).split(sep).join('/'), file: rel, key, has: [...ns].sort() })
      }
      const own = provided(file)
      const next = own.length ? new Set([...ns, ...own]) : ns
      for (const i of imports(file)) visit(i, next)
    }
    visit(entry, base)
  }
  return out
}

describe('client i18n keys reach the browser', () => {
  test('the walk sees the providers it depends on', () => {
    expect(provided(join(ROOT, 'src/components/RootDocument.tsx'))).toEqual(['common', 'shell'])
    expect(provided(join(ROOT, 'src/app/(site)/portal/layout.tsx'))).toEqual(['portal'])
    expect(clientKeys(join(ROOT, 'src/components/register/PassportScan.tsx'))).toContain('site.register.scan.scan')
  })

  test('every client t() key is inside a namespace its providers hand down', () => {
    expect(gaps().map((g) => `${g.entry} → ${g.file}: «${g.key}» (has: ${g.has.join(', ')})`)).toEqual([])
  })
})
