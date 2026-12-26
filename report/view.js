'use strict'
const el = id => document.getElementById(id)
const result = JSON.parse(el('run').textContent)
const { frames, sites, summary } = result
const node = (tag, text, cls = '') => {
  const item = document.createElement(tag)
  item.textContent = text
  item.className = cls
  return item
}
let selected = (summary.firstRegression ?? summary.firstFailure ?? summary.firstDifference ?? 1) - 1
let mode = 'split'
const modes = [...document.querySelectorAll('[data-mode]')]
document.title = result.name + ' · GhostBranch'
el('name').textContent = result.name
el('time').textContent = new Date(result.created).toLocaleString()
el('count').textContent = frames.length + ' steps'
el('meta').textContent = `${result.engine}  /  ${result.viewport.width} × ${result.viewport.height}  /  Tolerance ${result.tolerance}%`

function jump(id, label, index) {
  const btn = el(id)
  btn.disabled = !index
  btn.textContent = label + (index ? ' · ' + index : ' · None')
  btn.onclick = () => choose(index - 1)
}
jump('jump-diff', 'First difference', summary.firstDifference)
jump('jump-fail', 'First failure', summary.firstFailure)

function blocked(frame) {
  return frame.sides.some(s => s.status === 'blocked')
}
const steps = frames.map((frame, i) => {
  const b = node('button', '')
  const caption = node('span', frame.title)
  const verdict = frame.failed ? 'Failed' : blocked(frame) ? 'Blocked' :
    frame.differences.length ? 'Changed' : 'Match'
  caption.append(node('small', verdict, frame.failed ? 'bad' : frame.differences.length ? 'change' : ''))
  b.append(node('span', i + 1, 'num'), caption)
  b.onclick = () => choose(i)
  el('steps').append(b)
  return b
})

function picture(file, caption) {
  if (!file) return node('p', 'No image retained', 'empty')
  const img = el(file).content.querySelector('img').cloneNode()
  img.alt = caption
  return img
}

function figure(caption, content) {
  const box = document.createElement('figure')
  box.append(node('figcaption', caption), content)
  return box
}

function renderShots() {
  const frame = frames[selected]
  const [a, b] = frame.sides
  const shots = el('shots')
  if (!frame.diff) mode = 'split'
  for (const button of modes) {
    button.disabled = button.dataset.mode !== 'split' && !frame.diff
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
  }
  el('control').hidden = mode !== 'wipe'
  shots.className = mode === 'split' ? 'pair' : ''
  if (mode === 'wipe') {
    const stack = node('div', '', 'stack')
    const top = picture(a.image, 'Baseline')
    top.className = 'top'
    stack.append(picture(b.image, 'Candidate'), top)
    shots.replaceChildren(figure('Baseline ←  /  → Candidate', stack))
  } else if (mode === 'diff') {
    shots.replaceChildren(figure('Changed pixels in pink', picture(frame.diff, 'Difference')))
  } else {
    shots.replaceChildren(figure('Baseline', picture(a.image, 'Baseline')),
      figure('Candidate', picture(b.image, 'Candidate')))
  }
}

function evidence(side, i) {
  const site = sites[i]
  const card = node('article', '')
  const row = node('div', '', 'row')
  row.append(node('h3', (i ? 'Candidate' : 'Baseline') + ' · ' + site.ref),
    node('span', side.status, 'tag ' + (side.status === 'passed' ? 'ok' : side.status === 'blocked' ? '' : 'bad')))
  card.append(row)
  if (site.commit) card.append(node('code', site.commit.slice(0, 10)))
  if (side.path) card.append(node('code', side.path))
  if (side.actual !== undefined) card.append(node('p', side.actual || '(empty text)', 'actual'))
  if (side.message) card.append(node('p', side.message, 'bad'))
  if (side.status === 'blocked') card.append(node('p', 'Earlier action failed on this side.'))
  const details = node('details', '')
  details.open = side.errors.length > 0 || frames[selected].differences.includes('requests')
  details.append(node('summary', `${side.requests.length} HTTP events · ${side.errors.length} errors`))
  for (const text of side.errors) details.append(node('code', text, 'bad'))
  for (const text of side.requests) details.append(node('code', text))
  if (side.errors.length || side.requests.length) card.append(details)
  return card
}

function nearbyChange(direction) {
  for (let i = selected + direction; i >= 0 && i < frames.length; i += direction) {
    if (frames[i].failed || frames[i].differences.length) return i
  }
  return -1
}

function choose(index, reveal = true) {
  if (index < 0 || index >= frames.length) return
  selected = index
  const frame = frames[index]
  for (const b of steps) b.removeAttribute('aria-current')
  steps[index].setAttribute('aria-current', 'step')
  if (reveal) steps[index].scrollIntoView({ block: 'nearest', inline: 'nearest' })
  el('current').textContent = 'Step ' + (index + 1) + ' of ' + frames.length
  el('title').textContent = frame.title
  el('prev').disabled = index === 0
  el('next').disabled = index === frames.length - 1
  el('prev-change').disabled = nearbyChange(-1) < 0
  el('next-change').disabled = nearbyChange(1) < 0
  const investigation = frame.action === 'expectText' && frame.sides[0].status === 'passed' &&
    frame.sides[1].status === 'failed' && sites.every(site => site.commit)
  el('hunt').hidden = !investigation
  if (investigation) el('command').textContent = 'ghostbranch hunt ' + sites.map(s => s.commit).join(' ') +
    ' --step ' + frame.index + ' --browser ' + result.engine + ' --flow YOUR_FLOW.json'
  if (investigation && result.demo) el('command').textContent = 'node dist/cli.js demo --step ' + frame.index
  const tags = frame.differences.map(d => node('span', d, 'tag change'))
  if (frame.domLine) tags.push(node('span', 'First changed element ' + frame.domLine, 'tag'))
  if (frame.ariaLine) tags.push(node('span', 'First changed ARIA line ' + frame.ariaLine, 'tag'))
  if (frame.failed) {
    const [a, b] = frame.sides
    const label = a.status === 'passed' ? 'Candidate failed' : b.status === 'passed' ? 'Baseline failed' : 'Step failed'
    tags.unshift(node('span', label, 'tag bad'))
  }
  if (blocked(frame)) tags.push(node('span', 'Replay blocked', 'tag'))
  if (!tags.length) tags.push(node('span', 'Match', 'tag ok'))
  el('status').replaceChildren(...tags)
  const v = frame.visual
  el('pixels').textContent = v ? `${v.pixels.toLocaleString()} px changed · ${v.percent.toFixed(3)}%` : ''
  el('evidence').replaceChildren(...frame.sides.map(evidence))
  renderShots()
}

for (const b of modes) b.onclick = () => { mode = b.dataset.mode; renderShots() }
el('slider').oninput = event => {
  const width = event.target.value + '%'
  el('shots').style.setProperty('--split', width)
  el('ratio').textContent = width
}
el('prev').onclick = () => choose(selected - 1)
el('next').onclick = () => choose(selected + 1)
el('prev-change').onclick = () => choose(nearbyChange(-1))
el('next-change').onclick = () => choose(nearbyChange(1))
document.addEventListener('keydown', event => {
  if (event.target === el('slider') || event.ctrlKey || event.metaKey || event.altKey) return
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  event.preventDefault()
  const direction = event.key === 'ArrowRight' ? 1 : -1
  choose(event.shiftKey ? nearbyChange(direction) : selected + direction)
})
choose(selected, false)
