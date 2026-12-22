import { setTimeout as delay } from 'node:timers/promises'
import { chromium, type Browser, type Page } from 'playwright'
import type { Flow, Step, Target } from './flow.js'

export async function withBrowser<T>(
  signal: AbortSignal, headed: boolean, use: (browser: Browser) => Promise<T>
) {
  signal.throwIfAborted()
  const browser = await chromium.launch({
    headless: !headed, executablePath: process.env.GHOSTBRANCH_CHROMIUM,
    handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false
  })
  const close = () => { void browser.close().catch(() => {}) }
  signal.addEventListener('abort', close, { once: true })
  try {
    signal.throwIfAborted()
    return await use(browser)
  } finally {
    signal.removeEventListener('abort', close)
    await browser.close()
  }
}

export async function newPage(browser: Browser, flow: Pick<Flow, 'viewport' | 'timeoutMs'>) {
  const context = await browser.newContext({
    viewport: flow.viewport, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce',
    colorScheme: 'light', serviceWorkers: 'block', acceptDownloads: false
  })
  context.setDefaultTimeout(flow.timeoutMs)
  return context.newPage()
}

function locate(page: Page, target: Target) {
  if (typeof target === 'string') return page.locator('css=' + target)
  if ('testId' in target) return page.getByTestId(target.testId)
  if ('label' in target) return page.getByLabel(target.label, { exact: true })
  return page.getByRole(target.role, { name: target.name, exact: true })
}

export function title(step: Step) {
  if (step.title) return step.title
  if (step.action === 'goto') return 'Open ' + step.path.split(/[?#]/)[0]
  if (step.action === 'wait') return 'Wait ' + step.ms + ' ms'
  if (step.action === 'scroll') return 'Scroll to ' + step.y + ' px'
  const target = step.target
  const name = typeof target === 'string' ? target : 'testId' in target ? target.testId :
    'label' in target ? target.label : target.name
  const action = step.action === 'expectText' ? 'Check text' :
    step.action === 'press' ? 'Press ' + step.key : step.action
  return action[0]!.toUpperCase() + action.slice(1) + ' · ' + name
}

export type Outcome = {
  status: 'passed' | 'failed' | 'error' | 'blocked'
  actual?: string
  message?: string
}

export async function act(page: Page, origin: string, step: Step, timeout: number): Promise<Outcome> {
  try {
    switch (step.action) {
      case 'goto': {
        const url = new URL(step.path, origin)
        if (url.origin !== origin) throw Error('Navigation outside the test origin')
        const res = await page.goto(url.href, { waitUntil: 'domcontentloaded' })
        if (res && !res.ok()) throw Error('Navigation returned HTTP ' + res.status())
        break
      }
      case 'scroll':
        await page.evaluate(({ x, y }) => window.scrollTo({ left: x, top: y, behavior: 'instant' }), step)
        break
      case 'wait': await delay(step.ms); break
      case 'click': await locate(page, step.target).click(); break
      case 'fill': await locate(page, step.target).fill(step.value); break
      case 'select': await locate(page, step.target).selectOption({ value: step.value }); break
      case 'press': await locate(page, step.target).press(step.key); break
      case 'visible': await locate(page, step.target).waitFor({ state: 'visible' }); break
      case 'expectText': {
        const el = locate(page, step.target)
        const end = Date.now() + timeout
        await el.waitFor({ state: 'visible' })
        let actual: string
        do {
          actual = (await el.innerText({ timeout: Math.max(1, end - Date.now()) })).trim()
          if (actual === step.value) return { status: 'passed', actual }
          await delay(50)
        } while (Date.now() < end)
        return { status: 'failed', actual, message: 'Expected ' + JSON.stringify(step.value) }
      }
    }
    return { status: 'passed' }
  } catch (error) {
    // Playwright call logs can include typed values and transient port numbers.
    const message = error instanceof Error ? error.message.split('\n')[0]! : 'Action failed'
    return { status: 'error', message: step.action === 'fill' ? 'Could not fill field' :
      message.replaceAll(origin, '').slice(0, 300) }
  }
}

export async function screenshot(page: Page, flow: Flow) {
  return page.screenshot({
    animations: 'disabled', caret: 'hide', scale: 'css', timeout: Math.max(5000, flow.timeoutMs),
    mask: flow.mask.map(selector => page.locator('css=' + selector)), maskColor: '#94a3b8'
  })
}
