// Shared by static sandbox frames and isolated full-stack app previews.
export function createDriver() {
  const privateFields = 'input[type=password],input[type=file],[autocomplete*="password" i],' +
    '[autocomplete~="one-time-code" i],[autocomplete*="cc-" i],[data-ghostbranch-private]'
  const sensitive = el => el.closest(privateFields) || el.querySelector(privateFields)
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  function unique(nodes) {
    if (nodes.length !== 1) throw Error('Expected exactly one control')
    return nodes[0]
  }
  function find(t) {
    if (typeof t === 'string') return unique(document.querySelectorAll(t))
    if (t.testId) return unique([...document.querySelectorAll('[data-testid]')].filter(x => x.dataset.testid === t.testId))
    if (t.label) {
      const labels = [...document.querySelectorAll('label')].filter(x => x.innerText.trim() === t.label)
      const named = [...document.querySelectorAll('[aria-label]')].filter(x => x.ariaLabel === t.label)
      return unique([...new Set([...labels.map(x => x.control).filter(Boolean), ...named])])
    }
    const roles = { button: 'button,input[type=button],input[type=submit]', link: 'a[href]', textbox: 'input,textarea',
      checkbox: 'input[type=checkbox]', radio: 'input[type=radio]', heading: 'h1,h2,h3,h4,h5,h6', combobox: 'select' }
    return unique([...document.querySelectorAll((roles[t.role] || '[role]') + ',[role]')].filter(el =>
      (el.getAttribute('role') === t.role || (!el.hasAttribute('role') && roles[t.role] && el.matches(roles[t.role]))) &&
      (el.getAttribute('aria-label') || el.innerText || el.value || '').trim() === t.name))
  }
  async function act(step) {
    const { action } = step
    if (action === 'goto') return
    if (action === 'wait') return sleep(step.ms)
    if (action === 'scroll') { window.scrollTo(step.x || 0, step.y); return }
    const el = find(step.target)
    if (!el || el.closest(privateFields) || el.matches(':disabled')) throw Error('Target missing, disabled or private')
    if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') throw Error('Target is hidden')
    if (action === 'visible') return
    if (action === 'expectText') {
      if (sensitive(el)) throw Error('Choose a non-private text element')
      return (el.innerText || '').trim()
    }
    if (action === 'click') el.click()
    else if (action === 'press') {
      const init = { key: step.key, bubbles: true, cancelable: true }
      el.dispatchEvent(new KeyboardEvent('keydown', init))
      el.dispatchEvent(new KeyboardEvent('keyup', init))
    } else if (action === 'select' || action === 'fill') {
      if (!el.matches('input,select,textarea')) throw Error('Choose an input control')
      el.value = step.value
      if (el.value !== step.value) throw Error('Control rejected the value')
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  // Render a DOM reconstruction for visual comparison, not a native screenshot.
  // Never return scripts, markup or arbitrary URLs to the host.
  async function capture(mask) {
    const clone = document.documentElement.cloneNode(true)
    // Same-origin stylesheets may be linked by a real Node server.
    const sheets = document.querySelectorAll('link[rel~=stylesheet]')
    clone.querySelectorAll('link[rel~=stylesheet]').forEach((link, i) => {
      const rules = sheets[i].sheet?.cssRules
      if (!rules) return
      const style = document.createElement('style')
      style.textContent = Array.from(rules, rule => rule.cssText).join('\n')
      link.replaceWith(style)
    })
    clone.querySelectorAll('script,noscript,meta,link,iframe,object,embed').forEach(el => el.remove())
    const controls = document.querySelectorAll('input,textarea,select')
    clone.querySelectorAll('input,textarea,select').forEach((el, i) => {
      const original = controls[i]
      if (!original || original.closest(privateFields)) return
      if (el.matches('textarea')) el.textContent = original.value
      else if (el.matches('select')) [...el.options].forEach((o, j) => o.toggleAttribute('selected', original.options[j].selected))
      else {
        el.setAttribute('value', original.value)
        el.toggleAttribute('checked', original.checked)
      }
    })
    for (const el of clone.querySelectorAll([privateFields, ...mask].join(','))) {
      el.style.setProperty('visibility', 'hidden', 'important')
    }
    const width = innerWidth, height = innerHeight
    const markup = new XMLSerializer().serializeToString(clone)
    if (markup.length > 3_000_000) return
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="${-scrollX}" y="${-scrollY}" width="${width + scrollX}" height="${height + scrollY}">${markup}</foreignObject></svg>`
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, width, height).data
  }

  return { privateFields, sensitive, sleep, act, capture }
}
