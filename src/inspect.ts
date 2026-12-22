import { createHash } from 'node:crypto'
import type { Page } from 'playwright'
import type { Flow } from './flow.js'

export function fingerprint(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

// Only the first structural delta is displayed. Accessible names can contain
// personal data, so keep their fingerprints instead of exporting the text.
export async function inspect(page: Page, options: Flow['inspect']) {
  const result: { dom?: string[], accessibility?: string[] } = {}
  if (options?.dom) {
    result.dom = await page.evaluate(() => {
      const entries: string[] = []
      const visit = (e: Element, depth: number) => {
        if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(e.tagName)) return
        entries.push(depth + ' ' + e.localName + (e.hasAttribute('disabled') ? ' disabled' : ''))
        for (const child of e.children) visit(child, depth + 1)
      }
      if (document.body) visit(document.body, 0)
      return entries
    })
  }
  if (options?.accessibility) {
    const tree = await page.locator('body').ariaSnapshot()
    result.accessibility = tree.split('\n').map(line => fingerprint(line))
  }
  return result
}

export function firstDelta(a?: string[], b?: string[]) {
  if (!a || !b) return undefined
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return i + 1
  }
  return undefined
}
