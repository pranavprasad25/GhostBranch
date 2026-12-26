const menu = document.querySelector('#menu')
function nav(open) {
  menu.setAttribute('aria-expanded', String(open))
  document.querySelector('#nav').classList.toggle('open', open)
}
menu.onclick = () => {
  const open = menu.getAttribute('aria-expanded') !== 'true'
  nav(open)
  if (open) document.querySelector('#nav a').focus({ preventScroll: true })
}
document.addEventListener('click', e => { if (!menu.contains(e.target)) nav(false) })
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { nav(false); menu.focus() }
})
document.querySelector('.top').addEventListener('focusout', e => {
  if (!e.currentTarget.contains(e.relatedTarget)) nav(false)
})
// Static hosts serve the same page at a directory URL and its index file.
const pagePath = path => path.replace(/\/index\.html$/, '/')
function activePage() {
  const currentPath = pagePath(location.pathname)
  for (const link of document.querySelectorAll('#nav a')) {
    if (pagePath(link.pathname) === currentPath && (!link.hash || link.hash === location.hash)) {
      link.setAttribute('aria-current', link.hash ? 'location' : 'page')
    } else link.removeAttribute('aria-current')
  }
}
activePage()
window.addEventListener('hashchange', activePage)

// Docs and Playground use the fragment to select the current view.
if (document.body.matches('.docs, .playground')) {
  document.querySelector('.skip').onclick = event => {
    event.preventDefault()
    document.querySelector('main').focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
}

const quick = document.querySelector('#quick')
const query = document.querySelector('#query')
const links = [...quick.querySelectorAll('a')]
const opener = document.querySelector('#quick-open')
if (navigator.platform.includes('Mac')) opener.querySelector('kbd').textContent = '⌘ K'
function filter() {
  const words = query.value.trim().toLowerCase().split(/\s+/)
  let count = 0
  for (const link of links) {
    const label = (link.textContent + ' ' + link.dataset.tags).toLowerCase()
    link.hidden = !words.every(word => label.includes(word))
    if (!link.hidden) count++
  }
  document.querySelector('#no-results').hidden = count > 0
  document.querySelector('#found').textContent = count + (count === 1 ? ' result' : ' results')
  document.querySelector('#destinations').scrollTop = 0
}
opener.onclick = () => {
  nav(false)
  query.value = ''
  filter()
  quick.showModal()
  query.focus()
}
query.oninput = filter
document.querySelector('#quick-close').onclick = () => quick.close()
quick.onclick = e => {
  if (e.target === quick || e.target.closest('a')) quick.close()
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    if (document.querySelector('dialog[open]') && !quick.open) return
    e.preventDefault()
    if (quick.open) quick.close()
    else opener.click()
  }
})
quick.onkeydown = e => {
  const shown = links.filter(a => !a.hidden)
  if (e.key === 'Enter' && e.target === query) shown[0]?.click()
  if (!shown.length || !['ArrowUp','ArrowDown'].includes(e.key)) return
  e.preventDefault()
  const i = shown.indexOf(e.target)
  const next = e.key === 'ArrowDown' ? i + 1 : (i === -1 ? shown.length : i) - 1
  shown[(next + shown.length) % shown.length].focus()
}

export function copyButtons() {
  document.querySelectorAll('[data-copy]').forEach(button => {
    const original = button.lastChild.textContent
    let timer
    button.onclick = async () => {
      const pre = button.closest('.terminal').querySelector('pre')
      try {
        await navigator.clipboard.writeText(pre.textContent)
        button.lastChild.textContent = ' Copied'
      } catch {
        const range = document.createRange()
        range.selectNodeContents(pre)
        const selection = getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        button.lastChild.textContent = ' Text selected'
      }
      clearTimeout(timer)
      timer = setTimeout(() => { button.lastChild.textContent = original }, 2200)
    }
  })
}
copyButtons()
