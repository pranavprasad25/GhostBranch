const $ = id => document.getElementById(id)
const notes = [
  'Both checkouts start at ₹1,000. The screenshots match.',
  'The Apply button changed color. The checkout still works.',
  'Both browsers enter SAVE20 in the coupon field.',
  'Both receive a 20% discount from the same fixture. The candidate leaves the total unchanged.',
  'The baseline shows ₹800. The candidate still charges ₹1,000.'
]
const explanations = [
  'The original checkout reads the discount percentage from the coupon response.',
  'Only the button color changed. The total still passes the text check.',
  'The API returns percent, but this revision reads discount. The missing field falls back to zero.'
]
const { frames, commits, patch } = await fetch('sample/replay.json').then(r => r.json())
const end = frames.length - 1
let index = end
let timer
const stepButtons = frames.map(({ title }, i) => {
  const step = document.createElement('button')
  step.title = (i + 1) + '. ' + title
  step.setAttribute('aria-label', step.title)
  step.onclick = () => { show(i); pause() }
  $('steps').append(step)
  return step
})
function show(i) {
  index = i
  const frame = frames[i]
  const [left, right, difference] = frame.images
  for (const [name, path] of Object.entries({ left, right, diff: difference })) {
    $(name).src = 'sample/' + path
  }
  const final = i === end
  $('left').alt = 'Baseline, ' + frame.title + (final ? ', ₹800' : '')
  $('right').alt = 'Candidate, ' + frame.title + (final ? ', ₹1,000' : '')
  $('prev').disabled = i === 0
  $('next').disabled = final
  $('step-title').textContent = frame.title
  $('position').textContent = '0' + (i + 1) + ' / 05'
  $('metric').textContent = frame.percent.toFixed(2) + '% pixel difference'
  $('note').textContent = notes[i]
  for (const [side, outcome] of [['baseline', frame.outcomes[0]], ['candidate',frame.outcomes[1]]]) {
    const status = $(side + '-status')
    status.classList.toggle('bad', outcome === 'failed')
    status.textContent = outcome === 'failed' ? 'Failed' : 'Passed'
  }
  stepButtons.forEach((btn, j) => {
    btn.classList.toggle('done', j < i)
    btn.setAttribute('aria-current', String(i === j))
  })
}
function pause() {
  clearInterval(timer)
  timer = undefined
  $('play').classList.remove('playing')
  $('play').setAttribute('aria-label', index === end ? 'Replay steps' : 'Play steps')
}
function play() {
  if (index === end) show(0)
  $('play').classList.add('playing')
  $('play').setAttribute('aria-label', 'Pause replay')
  timer = setInterval(() => {
    show(index + 1)
    if (index === end) pause()
  }, 2000)
}
$('play').onclick = () => timer ? pause() : play()
$('try').onclick = () => {
  pause()
  modes[0].click()
  show(0)
  play()
}
$('prev').onclick = () => { show(index - 1); pause() }
$('next').onclick = () => { show(index + 1); pause() }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
const modes = document.querySelectorAll('[data-mode]')
modes.forEach(button => button.onclick = () => {
  for (const item of modes) item.setAttribute('aria-pressed', String(item === button))
  $('screens').dataset.view = button.dataset.mode
})
$('slider').oninput = () => $('screens').style.setProperty('--percent', $('slider').value + '%')
const theater = $('theater')
const panel = document.querySelector('.window')
$('expand').onclick = () => {
  if (theater.open) return theater.close()
  $('demo').style.height = panel.offsetHeight + 'px'
  theater.append(panel)
  $('expand').title = 'Close expanded demo'
  $('expand').setAttribute('aria-label', $('expand').title)
  theater.showModal()
}
theater.onclose = () => {
  $('demo').append(panel)
  $('demo').style.height = ''
  $('expand').title = 'Expand demo'
  $('expand').setAttribute('aria-label', $('expand').title)
  $('expand').focus({ preventScroll: true })
}
panel.addEventListener('keydown', event => {
  if (event.target === $('slider')) return
  if (event.key === 'ArrowLeft') $('prev').click()
  if (event.key === 'ArrowRight') $('next').click()
})
function selectCommit(i) {
  const commit = commits[i]
  const failed = commit.verdict === 'fail'
  for (const [j, btn] of commitButtons.entries()) btn.setAttribute('aria-pressed', String(i === j))
  $('hash').textContent = commit.sha
  $('total').textContent = commit.actual
  $('attempts').textContent = commit.attempts
  $('verdict').textContent = ['Passing baseline', 'Last passing commit', 'First failure · verified'][i]
  $('verdict').classList.toggle('bad', failed)
  $('explain').textContent = explanations[i]
  const lines = [
    ['// Original checkout calculation', patch.split('\n').find(line => line.startsWith('- ')).slice(1).trim()],
    ['- #apply { background: #08775e }', '+ #apply { background: #6741cf }'],
    patch.split('\n').filter(line => /^[+-] /.test(line))
  ][i]
  $('patch').replaceChildren(...lines.map(line => {
    const span = document.createElement('span')
    span.textContent = line
    span.className = line.startsWith('+') ? 'plus' : line.startsWith('-') ? 'minus' : ''
    return span
  }))
}
const commitButtons = commits.map(({ title, sha, verdict }, i) => {
  const btn = document.createElement('button')
  const name = document.createElement('strong')
  const code = document.createElement('code')
  name.textContent = title
  code.textContent = sha + ' · ' + verdict
  const template = $(verdict === 'fail' ? 'failed' : 'passed')
  btn.append(template.content.cloneNode(true), name, code)
  btn.onclick = () => selectCommit(i)
  $('commits').append(btn)
  return btn
})
selectCommit(2)
show(end)
