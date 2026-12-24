import { preview, compare, boundary } from './studio/runner.js'
import { offlineReport } from './studio/report.js'
import { githubVersions, localVersions, journey, validStep } from './studio/sources.js'

const $ = id => document.getElementById(id)
const write = (id, value) => { $(id).textContent = value }
const tabs = [...document.querySelectorAll('[data-source]')]
const left = $('left-app'), right = $('right-app')
const probe = document.querySelector('.probe')
const defaultFlow = () => journey({ name: 'Browser journey', steps: [{ action: 'goto', path: '/', title: 'Open page' }] })
let source, versions = [], flow = defaultFlow(), frames = [], pair = [], verification = []
let mode = 'idle', selected = -1, picking = false, activeProbe, operation
let mirrorQueue = Promise.resolve()
const idle = () => mode === 'idle'

function say(message = '', problem = false) {
  $('progress').classList.toggle('error', problem)
  write('progress', message)
}
function element(tag, value, className) {
  const el = document.createElement(tag)
  el.textContent = value
  if (className) el.className = className
  return el
}
function save(data, name) {
  const file = data instanceof Blob ? data : new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(file)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
function controls() {
  const recording = mode === 'record'
  for (const tab of tabs) tab.disabled = !idle()
  $('custom').disabled = !idle()
  $('run').hidden = $('record').hidden = !idle()
  $('stop').hidden = idle() || mode === 'load'
  write('stop', recording ? 'Finish recording' : 'Stop')
  $('pick').hidden = !recording
  $('pick').setAttribute('aria-pressed', String(picking))
  $('instruction').hidden = !recording
  write('instruction', picking
    ? 'Click a short text result in the baseline to save its current value as a check.'
    : 'Use the baseline. Clicks, scrolling and form entries are mirrored. Choose “Pick text check” to capture an expected result. Use test data only.')
  $('save-flow').hidden = $('import-flow').parentElement.hidden = !idle()
  $('html').hidden = $('export').hidden = !idle() || frames.length !== flow.steps.length
  $('trace').hidden = $('export').hidden || !frames.some(f => f.status === 'Regression')
  left.inert = !recording
  right.inert = true
}
function close() {
  pair.forEach(p => p.close())
  pair = []
  activeProbe?.close()
  activeProbe = undefined
}
function clear() {
  frames = []
  verification = []
  selected = -1
  $('history-result').hidden = true
  $('timeline').replaceChildren()
  for (const id of ['left-shot', 'right-shot', 'pixel-image']) $(id).removeAttribute('src')
  for (const id of ['expected', 'observed-left', 'observed-right', 'evidence-title', 'conclusion', 'why']) write(id, '')
  $('evidence-title').parentElement.hidden = true
  $('left-shot').hidden = $('right-shot').hidden = true
  left.hidden = right.hidden = false
  $('toggle-diff').hidden = true
  pixels(false)
  renderSteps()
}
function pixels(enabled) {
  document.querySelector('.sides').hidden = enabled
  document.querySelector('.pixel').hidden = !enabled
  $('toggle-diff').querySelector('span').textContent = enabled ? 'Show both' : 'Pixel diff'
}
function describe(step) {
  if (step.title) return step.title
  const t = step.target
  const name = typeof t === 'string' ? t : t?.label || t?.testId || t?.name
  return ({ goto: 'Open page', expectText: 'Check text', click: 'Click', press: 'Press Enter',
    fill: 'Fill', select: 'Select', scroll: 'Scroll', visible: 'Check visibility', wait: 'Wait' })[step.action] +
    (name ? ' · ' + name : '')
}
function renderSteps() {
  write('journey-title', flow.steps.length + (flow.steps.length === 1 ? ' step' : ' steps'))
  $('steps-list').replaceChildren(...flow.steps.map((step, i) => {
    const row = document.createElement('button')
    row.className = 'row'
    const result = frames[i]
    row.disabled = !result || !idle()
    row.dataset.state = result?.status === 'Match' ? 'match' :
      ['Regression','Error','Page error','Baseline failed'].includes(result?.status) ? 'error' : ''
    row.setAttribute('aria-current', String(i === selected))
    const metric = result?.images ? result.percent.toFixed(2) + '% changed' : ''
    row.append(element('code', String(i + 1).padStart(2, '0')), element('span', describe(step)),
      element('small', metric), element('span', result?.status || (mode === 'record' ? 'Recorded' : 'Ready'), 'result-label'))
    row.onclick = () => show(i)
    return row
  }))
}
function show(i) {
  const frame = frames[i]
  selected = i
  pixels(false)
  const images = frame.images
  left.hidden = right.hidden = Boolean(images)
  $('left-shot').hidden = $('right-shot').hidden = $('toggle-diff').hidden = !images
  if (images) {
    $('left-shot').src = images[0]
    $('right-shot').src = images[1]
    $('pixel-image').src = images[2]
  }
  const step = flow.steps[i]
  const check = step.action === 'expectText'
  write('caption', `Step ${i + 1} · ${frame.status} · ${images ? frame.percent.toFixed(2) + '% pixel difference' : 'Image unavailable. Previews show the final state.'}`)
  $('evidence-title').parentElement.hidden = false
  write('evidence-title', describe(step))
  write('expected', check ? (step.value || '(empty)') : 'Action succeeds')
  const outcome = side => check && side.actual !== undefined ? side.actual || '(empty)' : side.status
  write('observed-left', outcome(frame.baseline))
  write('observed-right', outcome(frame.candidate))
  const details = side => side.calls.length + ' requests, ' + side.errors + ' page errors'
  write('requests', 'Baseline · ' + details(frame.baseline) + '   /   Candidate · ' + details(frame.candidate))
  for (const [j, row] of Array.from($('steps-list').children).entries()) row.setAttribute('aria-current', String(i === j))
}

async function fresh() {
  close()
  pair = [preview(left, versions[0], flow, capture), preview(right, versions.at(-1), flow)]
  await Promise.all(pair.map(p => p.ready))
}
async function work(next, fn) {
  if (!idle()) return
  mode = next
  const controller = new AbortController()
  operation = controller
  controls()
  try {
    await fn(controller.signal)
  } catch (error) {
    if (controller.signal.aborted) say('Stopped. No verdict was issued.')
    else say(error.message || 'Unable to complete this comparison.', true)
    if (mode === 'load') $('session').hidden = true
    mode = 'idle'
    close()
  } finally {
    if (mode !== 'record') mode = 'idle'
    controls()
    renderSteps()
  }
}

async function load() {
  await work('load', async signal => {
    close()
    clear()
    $('session').hidden = true
    say('Preparing previews…')
    if (source === 'demo') {
      const fetchJSON = file => fetch(file, { signal }).then(r => r.json())
      versions = await fetchJSON('studio/sample.json')
      flow = journey(await fetchJSON('sample/checkout.flow.json'))
    } else {
      if (!$('trusted').checked) throw Error('Review your pages and confirm that you trust them first.')
      flow = defaultFlow()
      if (source === 'files') {
        versions = await localVersions($('base-file').files, $('middle-files').files, $('head-file').files)
      } else {
        versions = await githubVersions({
          repo: $('repo').value, path: $('path').value, from: $('from').value, to: $('to').value, history: $('with-history').checked
        }, AbortSignal.any([signal, AbortSignal.timeout(45000)]), say)
      }
    }
    write('baseline-name', versions[0].name)
    write('candidate-name', versions.at(-1).name)
    write('caption', 'Live previews · ' + flow.viewport.width + ' × ' + flow.viewport.height)
    $('session').hidden = false
    await fresh()
    say(source === 'demo' ? '' : versions.length + ' versions loaded. Record a journey, import a flow or compare the opening view.')
  })
}
function choose(next) {
  close()
  source = next
  versions = []
  flow = defaultFlow()
  clear()
  $('session').hidden = true
  for (const t of tabs) {
    t.setAttribute('aria-pressed', String(t.dataset.source === source))
    $(t.dataset.source + '-config').hidden = t.dataset.source !== source
  }
  $('custom').hidden = source === 'demo'
  $('trusted').checked = false
  write('source-note', source === 'files'
    ? 'Choose the HTML and any linked CSS or JS together on each side. Up to 1 MB per file. Optional intermediate HTML files must be self-contained and are ordered by filename.'
    : 'GitHub receives the repository, refs and paths of the HTML and linked CSS or JS. No account or token required.')
  say()
  if (next === 'demo') load()
}

async function run() {
  await work('run', async signal => {
    clear()
    say('Starting fresh previews…')
    await fresh()
    for (const [i, step] of flow.steps.entries()) {
      signal.throwIfAborted()
      write('caption', `Running step ${i + 1} / ${flow.steps.length} · ${describe(step)}`)
      const [a, b] = await Promise.all(pair.map(p => p.act(step)))
      frames.push(compare(a, b, flow.viewport))
      renderSteps()
    }
    const regression = frames.findIndex(f => f.status === 'Regression')
    const issue = frames.findIndex(f => ['Page error', 'Error', 'Baseline failed'].includes(f.status))
    const changed = frames.findIndex(f => f.status === 'Changed')
    if (regression >= 0) say(`Text regression at step ${regression + 1}. Inspect the results or trace the first failure.`, true)
    else if (issue >= 0) say(`Check step ${issue + 1}. The run had an error or a failing baseline.`, true)
    else if (changed >= 0) say(`First difference at step ${changed + 1}. No text check failed.`)
    else say(frames.every(f => f.images) ? 'All steps match.' : 'All actions passed. Some visual comparisons were unavailable.')
    show([regression, issue, changed].find(n => n >= 0) ?? frames.length - 1)
  })
}

async function begin() {
  await work('preparing', async () => {
    clear()
    say('Preparing a new recording…')
    await fresh()
    await pair[0].record(true)
    flow = { ...flow, name: 'Recorded journey', steps: [defaultFlow().steps[0]] }
    picking = false
    mode = 'record'
    mirrorQueue = Promise.resolve()
    say()
    write('caption', 'Recording · 1 step')
  })
}
function capture(step) {
  if (mode !== 'record' || !validStep(step)) return
  const last = flow.steps.at(-1)
  if (last.action === step.action && (step.action === 'scroll' ||
      (step.action === 'fill' && JSON.stringify(last.target) === JSON.stringify(step.target)))) {
    flow.steps.pop()
  }
  if (flow.steps.length >= 30) { say('Recording limit reached. Finish the recording to replay it.', true); return }
  flow.steps.push(step)
  if (step.action === 'expectText') { picking = false; controls() }
  write('caption', 'Recording · ' + flow.steps.length + ' steps · ' + describe(step))
  renderSteps()
  const follower = pair[1]
  mirrorQueue = mirrorQueue.then(async () => {
    if (mode !== 'record' || pair[1] !== follower) return
    const result = await follower.act(step, false, 0)
    if (mode === 'record' && result.status !== 'passed') say('Candidate ' + result.status + '. Finish and replay to inspect the result.', true)
  }).catch(() => {})
}
async function stop() {
  if (mode !== 'record') {
    operation?.abort()
    close()
    return
  }
  mode = 'idle'
  close()
  await run()
}

async function probeOnce(version, index, signal) {
  signal.throwIfAborted()
  const view = preview(probe, version, flow)
  activeProbe = view
  try {
    await view.ready
    let result
    for (const step of flow.steps.slice(0, index + 1)) {
      signal.throwIfAborted()
      result = await view.act(step, false)
      if (result.errors || result.status === 'error' || result.status === 'blocked') return { status: 'error' }
    }
    return { status: result.status, actual: result.actual }
  } finally {
    view.close()
    activeProbe = undefined
  }
}
async function trace() {
  await work('trace', async signal => {
    const index = frames.findIndex(f => f.status === 'Regression')
    if (index < 0) throw Error('A failing text check is required.')
    verification = []
    $('history-result').hidden = false
    $('timeline').replaceChildren()
    write('why', 'Replaying through step ' + (index + 1) + ' twice per revision, in fresh previews.')
    write('conclusion', 'Checking revisions…')
    $('history-result').scrollIntoView({ block: 'nearest' })
    try {
      for (const [i, version] of versions.entries()) {
        write('conclusion', 'Checking ' + (i + 1) + ' of ' + versions.length)
        const a = await probeOnce(version, index, signal)
        const b = await probeOnce(version, index, signal)
        const stable = a.status === b.status && a.actual === b.actual
        const status = stable ? a.status : 'unstable'
        verification.push({ name: version.name, commit: version.commit, status, actual: stable ? a.actual : undefined })
        const item = document.createElement('li')
        item.append(element('b', version.name), element('code', stable ? a.actual || '' : ''), element('code', status, status === 'passed' ? 'ok' : 'warn'))
        $('timeline').append(item)
      }
      const first = boundary(verification)
      const complete = first > 0 && verification.at(-1).actual === frames[index].candidate.actual
      const range = source === 'github' && !$('with-history').checked
      write('conclusion', !complete ? 'Inconclusive' : range ? 'Candidate failure confirmed' : 'First failing version · ' + versions[first].name)
      write('why', !complete ? 'Could not verify one stable transition from a passing version to a failing one.' :
        range ? 'Only the endpoints were tested. Load with history to identify a commit.' :
          'Step ' + (index + 1) + ' passed twice on ' + versions[first - 1].name + ' and failed twice on ' + versions[first].name + '. This result covers only the supplied versions.')
    } catch (error) {
      write('conclusion', 'Inconclusive')
      write('why', 'Verification did not complete.')
      throw error
    }
  })
}

for (const tab of tabs) tab.onclick = () => choose(tab.dataset.source)
$('custom').oninput = e => {
  if (e.target !== $('trusted')) $('trusted').checked = false
  if (idle()) { close(); clear(); $('session').hidden = true; say() }
}
$('load').onclick = load
$('run').onclick = run
$('record').onclick = begin
$('stop').onclick = stop
$('trace').onclick = trace
$('toggle-diff').onclick = () => pixels(document.querySelector('.pixel').hidden)
$('pick').onclick = async () => {
  picking = !picking
  controls()
  try { await pair[0].record(true, picking) } catch { if (mode === 'record') say('Recording stopped responding.', true) }
}
$('save-flow').onclick = () => save(flow, 'journey.local.json')
$('html').onclick = () => save(offlineReport(versions, frames, flow, verification, $('conclusion').textContent), 'ghostbranch-report.html')
$('export').onclick = () => save({
  format: 'ghostbranch-studio-1',
  versions: versions.map(({ name, commit }) => ({ name, commit })),
  steps: frames.map(({ images, ...evidence }, i) => ({ step: i + 1, action: flow.steps[i].action, ...evidence })),
  verification
}, 'comparison.local.json')
$('import-flow').onchange = async e => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    if (file.size > 500000) throw Error('Use a flow under 500 KB.')
    const next = journey(JSON.parse(await file.text()))
    if (!idle()) return
    flow = next
    await run()
  } catch (error) {
    say(error instanceof SyntaxError ? 'Invalid flow JSON.' : error.message, true)
  }
}
choose('demo')
