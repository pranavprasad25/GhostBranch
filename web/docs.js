const search = document.querySelector('#lookup')
const toggle = document.querySelector('#topics')
const links = Array.from(document.querySelectorAll('#chapters a'))
const articles = Array.from(document.querySelectorAll('.manual article'))
const outline = document.querySelector('#outline')
const text = articles.map(article => {
  const body = article.cloneNode(true)
  body.querySelector('.chapter-nav').remove()
  return body.textContent.replace(/\s+/g, ' ')
})
const sections = new Map()
for (const article of articles) {
  const headings = Array.from(article.querySelectorAll('h2,h3'))
  for (const heading of headings) {
    const slug = heading.textContent.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    heading.id = article.id + '/' + slug
    heading.tabIndex = -1
  }
  sections.set(article, headings)
}
function topics(open) {
  toggle.setAttribute('aria-expanded', String(open))
}
function filter() {
  const query = search.value.toLowerCase().trim()
  document.querySelector('#chapters').classList.toggle('filtering', Boolean(query))
  links.forEach((a, i) => {
    a.querySelector('small')?.remove()
    const body = text[i]
    const index = body.toLowerCase().indexOf(query)
    a.hidden = index < 0
    if (!a.hidden && query && !a.textContent.toLowerCase().includes(query)) {
      const snippet = document.createElement('small')
      const match = document.createElement('mark')
      match.textContent = body.slice(index, index + query.length)
      snippet.append('…' + body.slice(Math.max(0, index - 22), index), match,
        body.slice(index + query.length, index + query.length + 40) + '…')
      a.append(snippet)
    }
  })
  document.querySelector('#empty').hidden = links.some(a => !a.hidden)
}
function update(scroll) {
  const id = location.hash.slice(1)
  const active = document.getElementById(id.split('/')[0])
  const current = articles.includes(active) ? active : articles[0]
  const headings = sections.get(current)
  const target = headings.find(h => h.id === id)
  document.title = current.querySelector('h1').textContent + ' — GhostBranch Docs'
  articles.forEach((item, i) => {
    item.hidden = item !== current
    if (!item.hidden) links[i].setAttribute('aria-current', 'page')
    else links[i].removeAttribute('aria-current')
  })
  const label = document.createElement('strong')
  label.textContent = 'On this page'
  outline.replaceChildren(label, ...headings.map(heading => {
    const link = document.createElement('a')
    link.href = '#' + heading.id
    link.textContent = heading.textContent
    if (heading === target) link.setAttribute('aria-current', 'location')
    return link
  }))
  outline.hidden = !headings.length
  search.value = ''
  filter()
  topics(false)
  const toc = document.querySelector('#chapters')
  const selected = links[articles.indexOf(current)]
  if (selected.offsetTop < toc.scrollTop || selected.offsetTop + selected.offsetHeight > toc.scrollTop + toc.clientHeight) {
    toc.scrollTop = selected.offsetTop - toc.clientHeight / 2
  }
  if (target) target.scrollIntoView({ behavior: 'instant' })
  else if (scroll) window.scrollTo({ top: 0, behavior: 'instant' })
  if (scroll) (target || current).focus({ preventScroll: true })
}
search.oninput = () => { filter(); topics(true) }
search.onfocus = () => topics(true)
search.onkeydown = e => {
  if (e.isComposing) return
  if (e.key === 'Enter') links.find(a => !a.hidden)?.click()
  if (e.key === 'Escape') { search.value = ''; filter(); topics(false); search.blur() }
}
function navigateResults(e) {
  if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.key === 'Escape' && links.includes(e.target)) {
    e.preventDefault()
    search.focus()
    search.select()
    return
  }
  if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
  const results = links.filter(link => !link.hidden)
  if (!results.length) return
  e.preventDefault()
  topics(true)
  const index = results.indexOf(e.target)
  const next = e.key === 'ArrowDown' ? index + 1 : (index < 0 ? results.length : index) - 1
  results[(next + results.length) % results.length].focus()
}
search.addEventListener('keydown', navigateResults)
document.querySelector('#chapters').addEventListener('keydown', navigateResults)
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.altKey || e.metaKey || e.target === search || document.querySelector('dialog[open]')) return
  e.preventDefault()
  search.focus()
})
toggle.onclick = () => topics(toggle.getAttribute('aria-expanded') !== 'true')
for (const link of links) link.onclick = () => {
  if (location.hash === link.hash) update(true)
}
window.addEventListener('hashchange', () => update(true))
update(false)
