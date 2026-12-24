const search = document.querySelector('#lookup')
const toggle = document.querySelector('#topics')
const links = Array.from(document.querySelectorAll('#chapters a'))
const articles = Array.from(document.querySelectorAll('.manual article'))
function topics(open) {
  toggle.setAttribute('aria-expanded', String(open))
}
function filter() {
  const query = search.value.toLowerCase().trim()
  links.forEach((a, i) => { a.hidden = !articles[i].textContent.toLowerCase().includes(query) })
  document.querySelector('#empty').hidden = links.some(a => !a.hidden)
}
function update(scroll) {
  const active = document.getElementById(location.hash.slice(1))
  const current = articles.includes(active) ? active : articles[0]
  document.title = current.querySelector('h1').textContent + ' — GhostBranch Docs'
  articles.forEach((item, i) => {
    item.hidden = item !== current
    if (!item.hidden) links[i].setAttribute('aria-current', 'page')
    else links[i].removeAttribute('aria-current')
  })
  search.value = ''
  filter()
  topics(false)
  if (scroll) {
    window.scrollTo({ top: 0, behavior: 'instant' })
    current.focus({ preventScroll: true })
  }
}
search.oninput = () => { filter(); topics(true) }
search.onfocus = () => topics(true)
search.onkeydown = e => {
  if (e.key === 'Enter') links.find(a => !a.hidden)?.click()
  if (e.key === 'Escape') { search.value = ''; filter(); topics(false); search.blur() }
}
toggle.onclick = () => topics(toggle.getAttribute('aria-expanded') !== 'true')
for (const link of links) link.onclick = () => {
  if (location.hash === link.hash) update(true)
}
window.addEventListener('hashchange', () => update(true))
update(false)
