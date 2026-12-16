/**
 * i18n guard (ADR-011): every word a pilgrim or visitor sees goes through the dictionaries in src/i18n/dict.
 * This scans the pilgrim/visitor files for Arabic text in string literals, template literals and JSX text
 * (comments are ignored) outside src/i18n/dict and the allow-list below.
 *
 * Which files: everything under src/app/(site), the extra files listed in ROOTS, and every component they import
 * (followed through @/components and relative imports; src/lib and src/i18n are not followed).
 *
 * Modes:
 *  - files under a STRICT prefix FAIL on any finding (the shell is strict from the start);
 *  - every other file is REPORTED (console list + count) and does not fail.
 * When a surface is translated, add its prefix to STRICT. When the whole surface is done, STRICT becomes ['src/'].
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, test } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/

/** Extra entry points outside src/app/(site) that pilgrims/visitors see. */
export const ROOTS = ['src/app/global-not-found.tsx', 'src/app/manifest.ts']

/** Prefixes (repo-relative) that must have no Arabic literals at all. Translation agents append their surfaces. */
export const STRICT: string[] = [
  'src/app/(site)/layout.tsx',
  'src/app/(site)/error.tsx',
  'src/app/(site)/not-found.tsx',
  'src/app/global-not-found.tsx',
  'src/components/pilgrim/',
  'src/components/TabBar.tsx',
  'src/components/Pwa.tsx',
  'src/components/SiteFooter.tsx',
  'src/components/SiteHeader.tsx',
  'src/components/LangSwitcher.tsx',
  'src/components/StatusPages.tsx',
  'src/components/RootDocument.tsx',
  // Portal (agent A): every /portal screen except «تُهت؟», and the components only they use.
  'src/app/(site)/portal/layout.tsx',
  'src/app/(site)/portal/page.tsx',
  'src/app/(site)/portal/wallet/',
  'src/app/(site)/portal/help/',
  'src/app/(site)/portal/trip/',
  'src/app/(site)/portal/papers/',
  'src/app/(site)/portal/receipts/',
  'src/app/(site)/portal/refunds/',
  'src/app/(site)/portal/complete/',
  'src/app/(site)/portal/do/',
  'src/app/(site)/portal/documents/',
  'src/components/PortalWallet.tsx',
  'src/components/WalletClient.tsx',
  'src/components/TripDayCard.tsx',
  'src/components/QuoteCard.tsx',
  'src/components/InviteCard.tsx',
  'src/components/PushOptIn.tsx',
  'src/components/CompleteDetails.tsx',
  'src/components/Countdown.tsx',
  'src/components/CopyButton.tsx',
  'src/components/PrintButton.tsx',
  'src/components/register/DocumentUploads.tsx',
  'src/components/papers/PaperPage.tsx',
  // Guide (agent B): hub, umrah companion, duas reader, checklist, prayer times, «رحلتي».
  'src/app/(site)/guide/',
  'src/components/guide/',
  'src/components/GuideHub.tsx',
  'src/components/GuideTrip.tsx',
  'src/components/GuideChecklist.tsx',
  'src/components/GuideText.tsx',
  'src/components/UmrahCompanion.tsx',
  'src/components/DuaReader.tsx',
  'src/components/PrayerTimes.tsx',
  // Public site (agent C): home, register, login, pay, invite, terms, verify, manifest, «تُهت؟».
  'src/app/(site)/page.tsx',
  'src/app/(site)/register/',
  'src/app/(site)/login/',
  'src/app/(site)/pay/',
  'src/app/(site)/i/',
  'src/app/(site)/terms/',
  'src/app/(site)/v/',
  'src/app/(site)/portal/lost/',
  'src/app/manifest.ts',
  'src/components/HomeClient.tsx',
  'src/components/ComingSoon.tsx',
  'src/components/Rich.tsx',
  'src/components/LostLocate.tsx',
  'src/components/pay/',
  'src/components/register/',
]

/**
 * Arabic that is meant to stay (spec «Stay Arabic»). `file` is a repo-relative path or prefix; `match`, when given,
 * limits the exception to literals matching it. Keep a reason on every entry.
 */
export const I18N_GUARD_ALLOW: { file: string; match?: RegExp; reason: string }[] = [
  { file: 'src/data/', reason: 'Quran and dua data: the Arabic text itself (translit + meaning go beside it in dict/guide)' },
  { file: 'src/components/GuideText.tsx', match: /^[﴿﴾]$/, reason: 'the ornate brackets around a Quran excerpt belong to its Arabic typography, in every language' },
  { file: 'src/components/guide/RecordCard.tsx', match: /^[﴿﴾]$/, reason: 'the same ornate brackets, in «رفيق المعتمر»' },
  { file: 'src/components/papers/Paper.tsx', reason: 'official papers stay Arabic (only the page chrome is translated)' },
  { file: 'src/components/papers/Papers.tsx', reason: 'official papers stay Arabic (only the page chrome is translated)' },
  { file: 'src/components/papers/ContractPaper.tsx', reason: 'the contract is an official Arabic paper (only the page chrome is translated)' },
  { file: 'src/components/ReceiptCard.tsx', reason: 'the payment receipt («سند قبض») is an official Arabic paper' },
  { file: 'src/components/GuardCard.tsx', reason: 'the guard card is read by Arabic-speaking guards; already trilingual' },
  { file: 'src/components/StagingGuard.tsx', reason: 'the staging-only band, read by the Arabic-speaking testers' },
  { file: 'src/components/inbox/words.ts', reason: 'staff vocabulary; pilgrim pages import only waPhone() from it' },
]

const allowed = (file: string, text: string) => I18N_GUARD_ALLOW.some((a) => file.startsWith(a.file) && (!a.match || a.match.test(text)))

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

/** The pilgrim/visitor files: (site) + ROOTS, and the components and app files they import. */
export function pilgrimFiles(): string[] {
  const seen = new Set<string>()
  const queue = [...walk(join(ROOT, 'src/app/(site)')), ...ROOTS.map((r) => join(ROOT, r))]
  while (queue.length) {
    const file = queue.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    source.forEachChild((node) => {
      const spec = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : null
      if (!spec) return
      const target = resolveImport(file, spec)
      if (!target) return
      const rel = relative(ROOT, target)
      // Follow into components and app files; libraries and the dictionaries are not UI.
      if (rel.startsWith('src/components/') || rel.startsWith('src/app/')) queue.push(target)
      else if (rel.startsWith('src/data/')) seen.add(target)
    })
  }
  return [...seen].map((f) => relative(ROOT, f)).filter((f) => /\.tsx?$/.test(f)).sort()
}

export interface Finding { file: string; line: number; text: string }

/** Arabic text in string literals, template parts and JSX text of one file (comments are not looked at). */
export function arabicLiterals(file: string): Finding[] {
  const full = join(ROOT, file)
  const source = ts.createSourceFile(full, readFileSync(full, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: Finding[] = []
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return
    let text: string | null = null
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) text = node.text
    else if (ts.isJsxText(node)) text = node.text
    if (text !== null && ARABIC.test(text) && !allowed(file, text)) {
      out.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: text.trim().replace(/\s+/g, ' ').slice(0, 70) })
    }
    node.forEachChild(visit)
  }
  visit(source)
  return out
}

describe('i18n guard', () => {
  const files = pilgrimFiles().filter((f) => !I18N_GUARD_ALLOW.some((a) => f.startsWith(a.file) && !a.match))
  const findings = files.flatMap(arabicLiterals)
  const strict = (f: Finding) => STRICT.some((p) => f.file.startsWith(p))

  test('finds the pilgrim/visitor files', () => {
    expect(files).toContain('src/app/(site)/portal/help/page.tsx')
    expect(files).toContain('src/components/pilgrim/AppBar.tsx')
    expect(files.some((f) => f.includes('(staff)') || f.includes('Admin'))).toBe(false)
  })

  test('strict surfaces have no hard-coded Arabic', () => {
    expect(findings.filter(strict).map((f) => `${f.file}:${f.line} «${f.text}»`)).toEqual([])
  })

  test('report: Arabic literals still to move into the dictionaries', () => {
    const rest = findings.filter((f) => !strict(f))
    const byFile = new Map<string, Finding[]>()
    for (const f of rest) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f])
    const lines = [...byFile].map(([file, list]) => `  ${String(list.length).padStart(4)}  ${file}`)
    console.info(`[i18n-guard] ${rest.length} Arabic literal(s) in ${byFile.size} file(s) still to translate (report only):\n${lines.join('\n')}`)
    if (process.env.I18N_GUARD_VERBOSE) console.info(rest.map((f) => `${f.file}:${f.line} «${f.text}»`).join('\n'))
    expect(rest.length).toBeGreaterThanOrEqual(0)
  })
})
