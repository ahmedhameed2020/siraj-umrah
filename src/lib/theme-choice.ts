/**
 * «نهاري» or «ليلي» whatever the phone is set to, for the guide's screens. The colours live in one place, the stylesheet's
 * `prefers-color-scheme` blocks (tokens.css); choosing turns those blocks on or off instead of keeping a second copy of them.
 */
export const THEME_KEY = 'siraj-guide-theme'
export type Theme = 'auto' | 'light' | 'dark'
export const themeOf = (v: unknown): Theme => (v === 'light' || v === 'dark' ? v : 'auto')
/** What a media condition becomes under a choice: a dark block always applies in «ليلي», and never in «نهاري». */
export function mediaFor(original: string, theme: Theme): string {
  const m = /prefers-color-scheme:\s*(dark|light)/.exec(original)
  if (!m || theme === 'auto') return original
  return m[1] === theme ? 'all' : 'not all'
}
const was = new WeakMap<CSSMediaRule, string>()
function walk(rules: CSSRuleList, theme: Theme) {
  for (const r of Array.from(rules)) {
    if (r instanceof CSSMediaRule) {
      const first = was.get(r) ?? r.media.mediaText
      if (/prefers-color-scheme/.test(first)) { was.set(r, first); r.media.mediaText = mediaFor(first, theme) }
    }
    if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules, theme)
  }
}
export function applyTheme(theme: Theme) {
  for (const s of Array.from(document.styleSheets)) { try { walk(s.cssRules, theme) } catch { /* another site's sheet */ } }
}
export const savedTheme = (): Theme => { try { return themeOf(localStorage.getItem(THEME_KEY)) } catch { return 'auto' } }
