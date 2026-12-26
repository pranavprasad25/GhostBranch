// Use the already decoded screenshots. No extra requests or persistent copies.
export function inspector(sources) {
  const dialog = document.getElementById('inspector')
  const get = selector => dialog.querySelector(selector)
  const viewport = get('#viewport')
  const surface = get('#surface')
  const reveal = get('#reveal input')
  const layers = [...surface.querySelectorAll('canvas')]
  const modes = [...dialog.querySelectorAll('[data-image]')]
  const scales = [0, 0.25, 0.5, 1, 2, 4, 8]
  let level, drag
  function mode(name) {
    for (const button of modes) button.setAttribute('aria-pressed', String(name === button.dataset.image))
    surface.dataset.view = name
    get('#reveal').hidden = name !== 'wipe'
    get('#inspect-tip').textContent = name === 'diff' ? 'Pink pixels changed' : ''
  }
  function wipe() {
    surface.style.setProperty('--reveal', reveal.value + '%')
  }
  function zoom(next) {
    const { width, height } = layers[0]
    const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth
    const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / viewport.scrollHeight
    const fit = Math.min(2, viewport.clientWidth / width, viewport.clientHeight / height)
    if (!level && next) next = scales.findIndex(scale => scale > fit)
    if (next < level && scales[next] <= fit) next = 0
    level = next
    const scale = scales[level] || fit
    surface.style.width = Math.max(1, Math.floor(width * scale)) + 'px'
    surface.style.height = Math.max(1, Math.floor(height * scale)) + 'px'
    surface.classList.toggle('zoomed', level > 0)
    viewport.scrollLeft = centerX * viewport.scrollWidth - viewport.clientWidth / 2
    viewport.scrollTop = centerY * viewport.scrollHeight - viewport.clientHeight / 2
    get('#fit').textContent = level ? scale * 100 + '%' : 'Fit'
    get('#larger').disabled = level === scales.length - 1
    get('#smaller').disabled = level === 0
  }
  const resize = new ResizeObserver(() => { if (dialog.open && !level) zoom(0) })
  reveal.oninput = wipe
  modes.forEach(button => button.onclick = () => mode(button.dataset.image))
  get('#fit').onclick = () => zoom(0)
  get('#larger').onclick = () => zoom(level + 1)
  get('#smaller').onclick = () => zoom(level - 1)
  get('#dismiss').onclick = () => dialog.close()
  dialog.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const button = { '+': '#larger', '=': '#larger', '-': '#smaller', '0': '#fit' }[event.key]
    if (!button) return
    event.preventDefault()
    get(button).click()
  })

  surface.onpointerdown = e => {
    if (e.button !== 0 || (!level && surface.dataset.view !== 'wipe')) return
    surface.setPointerCapture(e.pointerId)
    drag = { x: e.clientX + viewport.scrollLeft, y: e.clientY + viewport.scrollTop }
    surface.onpointermove(e)
  }
  surface.onpointermove = e => {
    if (!drag || !surface.hasPointerCapture(e.pointerId)) return
    if (level) {
      viewport.scrollLeft = drag.x - e.clientX
      viewport.scrollTop = drag.y - e.clientY
    } else {
      const box = surface.getBoundingClientRect()
      reveal.value = (e.clientX - box.left) * 100 / box.width
      wipe()
    }
  }
  surface.onlostpointercapture = () => { drag = null }
  dialog.onclose = () => {
    if (dialog.open) return
    resize.disconnect()
    get('#resolution').textContent = ''
    for (const canvas of layers) canvas.width = canvas.height = 0
  }
  return async initial => {
    const inputs = sources()
    try {
      await Promise.all(inputs.map(el => el.decode?.()))
    } catch { return } // The user changed steps during decode.
    // A reset or sign-out can remove an image while decode is pending.
    if (inputs.some(el => !(el.naturalWidth ?? el.width) || !(el.naturalHeight ?? el.height))) return
    inputs.forEach((input, i) => {
      const canvas = layers[i]
      canvas.width = input.naturalWidth || input.width
      canvas.height = input.naturalHeight || input.height
      canvas.getContext('2d').drawImage(input, 0, 0)
    })
    get('#resolution').textContent = layers[0].width + ' × ' + layers[0].height
    reveal.value = '50'
    wipe()
    mode(initial)
    dialog.showModal()
    zoom(0)
    resize.observe(viewport)
  }
}
