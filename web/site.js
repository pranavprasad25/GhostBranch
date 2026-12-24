const menu = document.querySelector('#menu')
function nav(open) {
  menu.setAttribute('aria-expanded', String(open))
  document.querySelector('#nav').classList.toggle('open', open)
}
menu.onclick = () => nav(menu.getAttribute('aria-expanded') !== 'true')
document.addEventListener('click', e => { if (!menu.contains(e.target)) nav(false) })
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { nav(false); menu.focus() }
})
document.querySelectorAll('#nav a').forEach(a => {
  if (a.pathname === location.pathname && !a.hash) a.setAttribute('aria-current', 'page')
})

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
