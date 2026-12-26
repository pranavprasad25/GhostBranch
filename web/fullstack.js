import { inspector } from './inspector.js'
import { repository, example, commits, project, directory, route, commitLink } from './fullstack/github.js'
import { journey } from './studio/sources.js'
import { compare } from './studio/runner.js'
import { offlineReport } from './studio/report.js'
import { privateOrigin, privatePicker } from './fullstack/private.js'

const el = id => document.getElementById(id)
const write = (id, value) => { el(id).textContent = value }
const value = id => el(id).value.trim()
const names = ['base', 'head']
const revisions = new Map()
const stages = ['left-stage', 'right-stage']
const sessionEnded = new DOMException('Session ended', 'AbortError')
let repo, page, controller, report, privateClient
const node = (tag, text = '', cls = '') => {
  const item = document.createElement(tag)
  item.textContent = text
  item.className = cls
  return item
}

function status(message, state = '') {
  el('progress').className = state
  write('progress', message)
}

async function operation(fn, building = false) {
  if (controller) return
  controller = new AbortController()
  el('inputs').disabled = true
  el('stop').hidden = false
  try {
    await fn(controller.signal)
  } catch (error) {
    // Session cleanup already cleared the report, log and status.
    if (controller.signal.reason === sessionEnded) return
    const stopped = controller.signal.aborted
    controller.abort()
    if (stopped) status('Stopped. No comparison was saved.')
    else if (error.name === 'TimeoutError') status('Timed out. Check browser support, the app port, startup logs and page path.', 'error')
    else status(error.message || 'Unable to complete this operation.', 'error')
    if (building) {
      for (const id of stages) if (el(id).textContent !== 'Complete') {
        el(id).parentElement.dataset.state = 'stopped'
        write(id, stopped ? 'Stopped' : 'Incomplete')
      }
      el('log-panel').open = true
      el('results').hidden = true
    }
  } finally {
    controller = undefined
    el('inputs').disabled = false
    el('stop').hidden = true
  }
}

function clearResults() {
  report = undefined
  // A session can end in another tab while private images are on screen.
  el('inspector').close()
  el('changes').checked = false
  el('no-changes').hidden = true
  el('build').hidden = el('results').hidden = true
  for (const id of ['pixels', 'left-shot', 'right-shot']) el(id).removeAttribute('src')
  for (const id of ['evidence', 'steps-list', 'log']) el(id).replaceChildren()
  for (const id of ['verdict', 'left-sha', 'right-sha', 'caption', ...stages]) write(id, '')
  el('log-panel').open = false
  status('')
}

function updateSelection() {
  clearResults()
  el('trust').checked = false
  for (const name of names) {
    const sha = value(name)
    const link = el(name + '-link')
    link.textContent = sha.slice(0, 8) + ' ↗'
    const destination = revisions.get(sha)?.url
    if (destination) link.href = destination
    else link.removeAttribute('href')
  }
  write('hint', [value('directory'), value('api')].filter(Boolean).join(' · '))
}
function filterCommits() {
  const query = value('commit-filter').toLowerCase()
  const selected = names.map(value)
  const matches = [...revisions].filter(([sha, item]) => sha.includes(query) || item.label.toLowerCase().includes(query))
  const visible = new Set([...selected, ...matches.map(([sha]) => sha)])
  for (const [i, name] of names.entries()) {
    const select = el(name)
    const options = []
    for (const [sha, item] of revisions) {
      if (visible.has(sha)) options.push(new Option(item.label, sha))
    }
    select.replaceChildren(...options)
    if (selected[i]) select.value = selected[i]
  }
  write('commit-count', query ? matches.length + ' of ' + revisions.size + ' match · selections kept' : revisions.size + ' loaded')
}
function fill(items, append = false) {
  if (!append) revisions.clear()
  for (const { sha, date, title } of items) {
    revisions.set(sha, { url: commitLink(repo, sha), label: [sha.slice(0, 8), date, title].filter(Boolean).join(' · ') })
  }
  filterCommits()
  el('commit-search').hidden = revisions.size < 3
  el('selected').hidden = false
  el('older').hidden = items.length < 30
  if (append) {
    status(items.length ? '' : 'All commits on this branch are loaded.')
    return
  }
  el('base').selectedIndex = Math.min(revisions.size - 1, 1)
  updateSelection()
  if (el('base').options.length < 2) status('This repository needs at least two commits.', 'error')
}
function reset() {
  clearResults()
  repo = privateClient = undefined
  revisions.clear()
  el('commit-filter').value = ''
  write('commit-count', '')
  el('selected').hidden = true
  for (const name of names) {
    el(name).replaceChildren()
    const link = el(name + '-link')
    link.removeAttribute('href')
    link.textContent = ''
  }
  write('hint', '')
  for (const id of ['api', 'directory', 'journey', 'port']) el(id).value = ''
  el('command').value = 'auto'
  el('settle').value = '1500'
  el('path').value = '/'
  el('settings').open = false
  el('trust').checked = false
}
el('repository').oninput = reset
el('example').onclick = () => {
  reset()
  repo = example.repo
  el('repository').value = 'https://github.com/' + repo
  el('directory').value = example.dir
  el('api').value = example.api
  fill(example.commits)
  status('Compare the checkout before and after shipping was added.')
}
async function select(name, access, signal) {
  repo = name
  privateClient = access
  page = 1
  status('Reading the default branch…', 'busy')
  const items = await commits(repo, page, AbortSignal.any([signal, AbortSignal.timeout(25000)]), privateClient)
  signal.throwIfAborted()
  fill(items)
}
el('find').onsubmit = event => {
  event.preventDefault()
  operation(async signal => {
    reset()
    await select(repository(value('repository')), undefined, signal)
  })
}
el('older').onclick = () => operation(async signal => {
  status('Loading older commits…', 'busy')
  const next = await commits(repo, page + 1, AbortSignal.any([signal, AbortSignal.timeout(25000)]), privateClient)
  signal.throwIfAborted()
  page++
  fill(next, true)
})
el('swap').onclick = () => {
  const a = value('base')
  el('base').value = value('head')
  el('head').value = a
  updateSelection()
}
el('selected').oninput = e => {
  if (e.target === el('commit-filter')) return filterCommits()
  if (e.target === el('trust')) return
  updateSelection()
  if (names.includes(e.target.id) && value('commit-filter')) filterCommits()
}
el('stop').onclick = () => controller?.abort()

async function settings() {
  if (!names.every(name => revisions.has(value(name)))) throw Error('Select two commits from this repository.')
  if (value('base') === value('head')) throw Error('Choose two different commits.')
  if (!el('trust').checked) throw Error('Review both versions and confirm that you trust them first.')
  const file = el('journey').files[0]
  if (file?.size > 500000) throw Error('Choose a journey up to 500 KB.')
  const flow = file ? journey(JSON.parse(await file.text())) :
    journey({ name: 'Full-stack comparison', steps: [{ action: 'goto', path: '/', title: 'Open app' }] })
  if (flow.fixtures.length) throw Error('Use a flow without fixtures so the app can call its backend.')
  const settle = el('settle').valueAsNumber
  if (!Number.isInteger(settle) || settle < 0 || settle > 10000) throw Error('Use a settle time between 0 and 10,000 ms.')
  flow.settleMs = settle
  const port = value('port') ? el('port').valueAsNumber : 0
  if (value('port') && (!Number.isInteger(port) || port < 1 || port > 65535)) throw Error('Choose a port between 1 and 65535.')
  return { dir: directory(value('directory')), api: route(value('api'), true), path: route(value('path')),
    mode: value('command'), port, flow }
}

function log(chunk) {
  const box = el('log')
  const clean = String(chunk).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '')
  box.textContent = (box.textContent + clean).slice(-20000)
  box.scrollTop = box.scrollHeight
}

el('compare').onclick = () => operation(async signal => {
  clearResults()
  const options = await settings()
  const versions = names.map(name => ({ commit: value(name), name: value(name).slice(0, 8) }))
  const cache = new Map()
  const { execute } = await import('./fullstack/runtime.js')
  signal.throwIfAborted()
  el('build').hidden = false
  stages.forEach(id => {
    write(id, 'Queued')
    el(id).parentElement.dataset.state = 'queued'
  })
  const runs = []
  for (const [i, version] of versions.entries()) {
    const stage = text => {
      if (signal.aborted) return
      write(stages[i], text)
      el(stages[i]).parentElement.dataset.state = text === 'Complete' ? 'done' : 'active'
      if (!text.endsWith('files')) log('\n' + version.name + '  ' + text + '\n')
    }
    status('Running ' + (i ? 'candidate' : 'baseline') + ' · ' + version.name + '. A cold build can take several minutes.', 'busy')
    stage('Reading Git tree')
    const source = await project(repo, version.commit, options.dir, AbortSignal.any([signal, AbortSignal.timeout(90000)]), stage, cache, privateClient)
    runs.push(await execute(source, options, signal, stage, log))
    stage('Complete')
  }
  const frames = runs[0].map((side, i) => {
    const frame = compare(side, runs[1][i], options.flow.viewport)
    const a = frame.baseline, b = frame.candidate
    if (['Match','Actions passed','Changed'].includes(frame.status)) {
      if ([a, b].some(s => s.pageStatus >= 400 || s.response?.status >= 400)) frame.status = 'HTTP error'
      else if (a.text !== b.text || a.pageStatus !== b.pageStatus ||
               JSON.stringify(a.response) !== JSON.stringify(b.response)) frame.status = 'Changed'
    }
    return frame
  })
  report = { repo, versions, options, frames }
  status('Both runs finished. The app servers have stopped.')
  el('results').hidden = false
  const issue = frames.findIndex(f => !['Match','Changed','Actions passed'].includes(f.status))
  const changed = frames.findIndex(f => f.status === 'Changed')
  write('verdict', issue >= 0 ? 'Check step ' + (issue + 1) : changed >= 0 ? 'Differences found' :
    frames.every(f => f.images) ? 'All steps match' : 'Checks match · images incomplete')
  write('left-sha', versions[0].name)
  write('right-sha', versions[1].name)
  el('steps-list').replaceChildren(...frames.map((frame, i) => {
    const row = node('button', '', 'row')
    const step = options.flow.steps[i]
    row.append(node('code', String(i + 1).padStart(2, '0')), node('span', step.title || step.action),
      node('small', frame.images ? frame.percent.toFixed(2) + '% changed' : 'No image'), node('span', frame.status, 'result-label'))
    row.dataset.state = frame.status === 'Match' ? 'match' : ['Changed','Actions passed'].includes(frame.status) ? '' : 'error'
    row.onclick = () => {
      show(i)
      if (frame.images) el('visual').scrollIntoView({ block: 'nearest' })
    }
    return row
  }))
  show(issue >= 0 ? issue : changed >= 0 ? changed : frames.length - 1)
  el('verdict').focus()
  el('results').scrollIntoView({ block: 'start' })
}, true)

const inspect = inspector(() => ['left-shot', 'right-shot', 'pixels'].map(el))
el('inspect').onclick = () => inspect(document.querySelector('.pixel').hidden ? 'wipe' : 'diff')
function diff(on) {
  document.querySelector('.sides').hidden = on
  document.querySelector('.pixel').hidden = !on
  el('toggle-diff').querySelector('span').textContent = on ? 'Show both' : 'Pixel diff'
}
el('toggle-diff').onclick = () => diff(document.querySelector('.pixel').hidden)
// Mark the changed block, retaining the original text for copying and export.
function compareText(value, other) {
  const pre = node('pre')
  if (!value || value === other) {
    pre.textContent = value || '(empty)'
    return pre
  }
  const lines = value.split('\n')
  const peer = other.split('\n')
  let start = 0, end = 0
  while (start < lines.length && lines[start] === peer[start]) start++
  while (start + end < Math.min(lines.length, peer.length) && lines.at(-1 - end) === peer.at(-1 - end)) end++
  const before = lines.slice(0, start).join('\n')
  const change = lines.slice(start, lines.length - end).join('\n')
  const after = lines.slice(lines.length - end).join('\n')
  if (start + end === lines.length) pre.textContent = value
  else pre.append(before + (start ? '\n' : ''), node('mark', change), (end ? '\n' : '') + after)
  return pre
}
function filterEvidence() {
  for (const row of el('evidence').children) row.hidden = el('changes').checked && row.classList.contains('matching')
  el('no-changes').hidden = Boolean(el('evidence').querySelector('section:not([hidden])'))
}
el('changes').onchange = filterEvidence
function show(i) {
  const { frames, options } = report
  const frame = frames[i]
  const step = options.flow.steps[i]
  diff(false)
  el('visual').hidden = !frame.images
  if (frame.images) {
    for (const [j, id] of ['left-shot', 'right-shot', 'pixels'].entries()) el(id).src = frame.images[j]
    write('caption', 'Step ' + (i + 1) + ' · ' + frame.percent.toFixed(2) + '% pixel difference')
  }
  for (const [j, row] of [...el('steps-list').children].entries()) row.setAttribute('aria-current', String(i === j))
  el('evidence').replaceChildren()
  function evidence(title, describe) {
    const section = node('section')
    const line = node('div', '', 'line')
    const grid = node('div', '', 'outputs')
    const values = [frame.baseline, frame.candidate].map(describe)
    const match = values[0] === values[1]
    section.classList.toggle('matching', match)
    line.append(node('h3', title), node('small', match ? 'Same' : 'Changed', match ? '' : 'different'))
    values.forEach((v, j) => {
      const block = node('article', j ? 'Candidate' : 'Baseline')
      block.append(compareText(v, values[1 - j]))
      grid.append(block)
    })
    section.append(line, grid)
    el('evidence').append(section)
  }
  if (step.action === 'expectText') evidence('Expected “' + step.value + '”', s => s.status + ' · ' + (s.actual ?? '—'))
  if (frame.baseline.response || frame.candidate.response) {
    evidence('GET ' + options.api, s => s.response ? 'HTTP ' + s.response.status + '\n' + s.response.body : 'No response')
  }
  evidence('Page and requests', s => ['HTTP ' + (s.pageStatus || 'unknown') + ' · ' + s.errors + ' page errors · ' + s.status, ...s.calls].join('\n'))
  evidence('Rendered text', s => s.text)
  filterEvidence()
}

function save(blob, file) {
  const link = node('a')
  link.download = file
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
el('offline').onclick = () => save(offlineReport(report.versions, report.frames, report.options.flow, [], '', report.repo), 'ghostbranch-fullstack.html')
el('json').onclick = () => {
  const { versions, repo, frames, options: { dir, api, path } } = report
  const steps = frames.map(({ images, ...step }) => step)
  save(new Blob([JSON.stringify({ format: 'ghostbranch-fullstack-1', repo, dir, path, api, versions, steps }, null, 2)],
    { type: 'application/json' }), 'fullstack.local.json')
}

async function initialize() {
  if (!crossOriginIsolated) {
    if (!navigator.serviceWorker || location.search === '?isolate') throw Error('Browser isolation is unavailable. Open this page directly in desktop Chrome or Edge with service workers enabled.')
    await navigator.serviceWorker.register('./isolate.js', { scope: './' })
    await navigator.serviceWorker.ready
    location.replace('?isolate')
    return
  }
  if (location.search === '?isolate') history.replaceState(null, '', location.pathname)
  if (location.origin === privateOrigin || document.body.hasAttribute('data-private-studio')) {
    await privatePicker({ operation, reset, select, cancel: () => controller?.abort(sessionEnded) })
    return
  }
  status('')
  el('inputs').disabled = false
}
initialize().catch(error => status(error.message, 'error'))
