// This function runs in the app's preview origin. Never pass credentials,
// tokens or parent-page DOM references into this script.
export function instrument(host, createDriver) {
  if (parent === window) return
  const { act, capture, sleep, privateFields } = createDriver()
  let errors = 0, blocked = false
  addEventListener('error', () => errors++)
  addEventListener('unhandledrejection', () => errors++)
  const { port1, port2 } = new MessageChannel()
  function visibleText(mask) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    const ignore = [privateFields, ...mask, 'script,style,textarea,select'].join(',')
    let output = ''
    while (walker.nextNode()) {
      const node = walker.currentNode
      const value = node.textContent.trim()
      if (!value || !node.parentElement || node.parentElement.closest(ignore)) continue
      range.selectNodeContents(node)
      if (!range.getClientRects().length || getComputedStyle(node.parentElement).visibility === 'hidden') continue
      output += value + '\n'
      if (output.length > 32000) throw Error('Page text too long')
    }
    return output.trim()
  }
  async function inspectAPI(path) {
    const response = await fetch(path, { method: 'GET', credentials: 'omit', redirect: 'error', mode: 'same-origin' })
    const reader = response.body?.getReader()
    const decoder = new TextDecoder()
    let body = ''
    while (reader) {
      const { value, done } = await reader.read()
      if (done) break
      body += decoder.decode(value, { stream: true })
      if (body.length > 32000) {
        await reader.cancel()
        throw Error('Response too long')
      }
    }
    body += decoder.decode()
    if (response.headers.get('content-type')?.includes('json')) body = JSON.stringify(JSON.parse(body), null, 2)
    return { status: response.status, body }
  }
  port1.onmessage = async ({ data }) => {
    try {
      const { step, settleMs, mask, api } = data
      let actual, status = blocked ? 'blocked' : 'passed'
      if (!blocked) {
        try {
          actual = await act(step)
          if (step.action === 'expectText' && actual !== step.value) status = 'failed'
        } catch {
          status = 'error'
          blocked = true
        }
        await sleep(settleMs)
      }
      const text = visibleText(mask)
      const pageStatus = performance.getEntriesByType('navigation')[0]?.responseStatus
      const calls = performance.getEntriesByType('resource').filter(r => ['fetch','xmlhttprequest'].includes(r.initiatorType))
        .slice(-30).map(r => {
          const url = new URL(r.name, location.href)
          return (r.responseStatus || '?') + ' ' + (url.origin === location.origin ? url.pathname.slice(0, 200) : '(external)')
        })
      performance.clearResourceTimings()
      const pixels = await capture(mask).catch(() => undefined)
      const response = api ? await inspectAPI(api) : undefined
      port1.postMessage({ status, actual: actual?.slice(0, 500), text, pageStatus, errors, calls, response, pixels },
        pixels ? [pixels.buffer] : [])
      errors = 0
    } catch {
      port1.postMessage({ failure: true })
    }
  }
  const ready = () => window.parent.postMessage('ghostbranch-preview', host, [port2])
  if (document.readyState === 'complete') ready()
  else addEventListener('load', ready, { once: true })
}
