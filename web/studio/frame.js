// Runs only inside the opaque, script-only sandbox. No parent DOM access.
(() => {
  if (window.parent === window || window.origin !== 'null') return
  const privateFields = 'input[type=password],input[type=file],[autocomplete*="password" i],' +
    '[autocomplete~="one-time-code" i],[autocomplete*="cc-" i],[data-ghostbranch-private]'
  const sensitive = el => el.closest(privateFields) || el.querySelector(privateFields)
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  let port, recording = false, picking = false, failed = false
  let fixtures = [], errors = 0, calls = []
  const route = path => new URL(path, 'https://example.invalid/')
  const fault = () => { errors++ }
  window.addEventListener('error', fault, true)
  window.addEventListener('unhandledrejection', fault)

  // Serve only the flow's synthetic fetch responses. CSP also blocks real
  // HTTP, WebSocket, embedded document and external asset requests.
  window.fetch = async (input, init) => {
    const url = route(input instanceof Request ? input.url : input)
    const method = (init?.method || input?.method || 'GET').toUpperCase()
    const fixture = fixtures.find(f => url.origin === 'https://example.invalid'
      && f.path === url.pathname + url.search && (f.method || 'GET') === method)
    if (calls.length < 30) calls.push(method + ' ' + (fixture ? (fixture.status ?? 200) : 'blocked'))
    if (!fixture) { fault(); throw Error('No offline fixture for this request') }
    const status = fixture.status ?? 200
    return new Response([204, 205, 304].includes(status) ? null : JSON.stringify(fixture.json),
      { status, headers: { 'Content-Type': 'application/json' } })
  }

  let doc, dependencies
  function inspect(html) {
    doc = new DOMParser().parseFromString(html, 'text/html')
    if (doc.querySelector('script[type=module],iframe,frame,object,embed')) throw Error('Unsupported document')
    dependencies = [...doc.querySelectorAll('script[src],link[rel~=stylesheet]')]
    return dependencies.map(el => {
      const css = el.localName === 'link'
      const path = el.getAttribute(css ? 'href' : 'src')
      if (!(css ? /\.css([?#]|$)/i : /\.js([?#]|$)/i).test(path)) throw Error('Unsupported script or style')
      return path
    })
  }
  function mount(assets) {
    for (const [i, el] of dependencies.entries()) {
      if (el.localName === 'link') {
        const style = doc.createElement('style')
        style.textContent = assets[i]
        el.replaceWith(style)
      } else {
        el.removeAttribute('src')
        el.textContent = assets[i]
      }
    }
    doc.querySelectorAll('base,meta[http-equiv],link').forEach(el => el.remove())
    // Keep the original policy in the head. Only the isolated preview runs
    // the reviewed page's scripts, after the channel has been established.
    for (const attr of ['class','lang','dir','style']) {
      if (doc.documentElement.hasAttribute(attr)) document.documentElement.setAttribute(attr, doc.documentElement.getAttribute(attr))
    }
    const scripts = [...doc.scripts]
    document.head.append(...doc.head.children)
    document.body.replaceWith(doc.body)
    for (const old of scripts) {
      if (old.type && !['text/javascript','application/javascript'].includes(old.type)) continue
      const script = document.createElement('script')
      script.textContent = old.textContent
      old.replaceWith(script)
    }
    document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }))
    window.dispatchEvent(new Event('load'))
  }

  function target(el) {
    if (el.dataset.testid) return { testId: el.dataset.testid }
    if (el.id) return '#' + CSS.escape(el.id)
    if (el === document.documentElement) return 'html'
    const parts = []
    for (let item = el; item && item !== document.body; item = item.parentElement) {
      const peers = [...item.parentElement.children].filter(x => x.localName === item.localName)
      parts.unshift(item.localName + (peers.length > 1 ? ':nth-of-type(' + (peers.indexOf(item) + 1) + ')' : ''))
    }
    return ['body', ...parts].join(' > ')
  }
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
  function record(action, el, props = {}) {
    port.postMessage({ event: { action, target: target(el), ...props } })
  }
  window.addEventListener('click', e => {
    if (!recording || !e.isTrusted || !(e.target instanceof Element)) return
    const el = e.target
    if (picking) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!(el instanceof HTMLElement) || el.matches('input,textarea,select') || sensitive(el)) return
      const value = el.innerText.trim()
      if (!value || value.length > 500) return
      picking = false
      record('expectText', el, { value })
      return
    }
    const control = el.closest('button,a,input,select,textarea,label,[role=button]') || el
    if (control.matches('label,select,option,textarea,input:not([type=checkbox],[type=radio],[type=button],[type=submit])')
        || control.closest(privateFields)) return
    record('click', control)
  }, true)
  document.addEventListener('input', e => {
    const el = e.target
    if (recording && e.isTrusted && el.matches('input:not([type=checkbox],[type=radio]),textarea') &&
        !el.closest(privateFields)) record('fill', el, { value: el.value })
  }, true)
  document.addEventListener('change', e => {
    const el = e.target
    if (recording && e.isTrusted && el.matches('select') && !el.closest(privateFields)) record('select', el, { value: el.value })
  }, true)
  let lastScrollInput = -Infinity
  for (const kind of ['wheel', 'touchmove']) {
    window.addEventListener(kind, e => {
      if (recording && e.isTrusted) lastScrollInput = performance.now()
    }, { passive: true })
  }
  window.addEventListener('scroll', () => {
    if (!recording || performance.now() - lastScrollInput > 500) return
    const position = n => Math.max(0, Math.round(n))
    port.postMessage({ event: { action: 'scroll', x: position(scrollX), y: position(scrollY) } })
  })
  document.addEventListener('keydown', e => {
    if (recording && e.isTrusted && e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.target.closest(privateFields)) {
      record('press', e.target, { key: 'Enter' })
    }
  }, true)
  // A web run is one document. Navigation to another page ends the preview.
  function submit(form, submitter) {
    if (form?.checkValidity()) form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter }))
  }
  window.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return
    if (e.target.closest('a[href]')) e.preventDefault()
    const button = e.target.closest('button,input[type=submit]')
    if (button?.form && button.type === 'submit' && !e.defaultPrevented) {
      e.preventDefault()
      submit(button.form, button)
    }
  })
  window.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.form && !e.defaultPrevented) {
      e.preventDefault()
      submit(e.target.form)
    }
  })
  window.addEventListener('submit', e => e.preventDefault())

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

  async function handle(msg) {
    if (msg.inspect) return { paths: inspect(msg.html) }
    if (msg.init) {
      fixtures = msg.fixtures
      mount(msg.assets)
      await sleep(msg.settle)
      return { ready: true }
    }
    if ('record' in msg) {
      recording = msg.record
      picking = msg.pick
      return {}
    }
    let status = 'passed', actual
    if (failed) return { status: 'blocked' }
    try {
      actual = await act(msg.step)
      await sleep(msg.settle)
      if (msg.step.action === 'expectText' && actual !== msg.step.value) status = 'failed'
    } catch {
      status = 'error'
      failed = true
    }
    const pixels = msg.visual ? await capture(msg.mask).catch(() => undefined) : undefined
    const result = { status, actual: actual?.slice(0, 500), errors, calls, pixels }
    calls = []
    errors = 0
    return result
  }

  window.addEventListener('message', event => {
    if (port || event.source !== window.parent || event.origin !== new URL(location.href).origin || !event.ports[0]) return
    port = event.ports[0]
    port.onmessage = async ({ data }) => {
      try {
        const result = await handle(data)
        port.postMessage({ id: data.id, result }, result.pixels ? [result.pixels.buffer] : [])
      } catch {
        port.postMessage({ id: data.id, failure: true })
      }
    }
    port.postMessage({ ready: true })
  })
})()
