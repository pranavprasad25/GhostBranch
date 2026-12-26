const byId = id => document.getElementById(id)
const task = byId('task')
const settings = byId('settings')
const copy = document.querySelector('[data-copy]')
const fields = new Map()
const guides = {
  record: 'Use test data. Alt+click a visible result to add a text check. F8 finishes recording.',
  mirror: 'Use disposable local apps. F6 pauses, F7 replays previous actions including writes, and F8 ends the session.',
  compare: 'The first version is the baseline. Compare committed static files or two running apps. Build and Compose modes execute code from both revisions.',
  hunt: 'Select the number of an expectText step. Both commits must be on the same first-parent chain. Review every commit before running a build.',
  demo: 'The demo creates a disposable Git repository and a checkout with a seeded coupon bug.',
  bench: 'Use a stable flow that passes on both sides. One warm-up is excluded. Heap measurements require Chromium.',
  import: 'Use synthetic, pre-sanitized inputs only. HAR query strings and response bodies are retained. Review the file before confirming permission.'
}
const value = id => fields.get(id)?.value
const isOn = id => fields.get(id)?.checked
const destinations = new Map([
  ['record', 'docs.html#record'], ['mirror', 'docs.html#mirror'], ['compare', 'docs.html#compare'],
  ['hunt', 'docs.html#hunt'], ['demo', 'docs.html#start'], ['bench', 'docs.html#bench'],
  ['import', 'docs.html#imports']
])

function field(id, title, initial, options) {
  const label = document.createElement('label')
  label.textContent = title
  const el = document.createElement(options ? 'select' : 'input')
  if (options) {
    for (const [key, name] of Object.entries(options)) el.add(new Option(name, key))
  } else if (typeof initial === 'boolean') {
    el.type = 'checkbox'
    label.className = 'box'
    el.checked = initial
  } else {
    el.spellcheck = false
    el.autocomplete = 'off'
    el.maxLength = 200
  }
  el.id = id === 'tolerance' ? 'command-tolerance' : id
  fields.set(id, el)
  if (typeof initial !== 'boolean') el.value = initial
  label.append(el)
  settings.append(label)
  return el
}
function number(id, title, n, min, max) {
  const el = field(id, title, String(n))
  el.type = 'number'
  el.min = min
  el.max = max
  el.required = true
  if (id === 'tolerance') el.step = 'any'
}
function configure(mode) {
  // Only a mode change within the same task may reuse settings. Never
  // carry approval across file formats or confuse URLs with Git revisions.
  const previous = mode ? new Map(fields) : new Map()
  const job = task.value
  const history = job === 'hunt'
  const report = ['demo', 'compare', 'bench', 'hunt'].includes(job)
  fields.clear()
  settings.replaceChildren()
  byId('hint').textContent = guides[job]
  byId('guide').href = destinations.get(job) ?? 'docs.html'
  if (job === 'demo') {
    field('example', 'Demo', mode ?? 'replay', { replay: 'Compare checkouts', search: 'Investigate step 5' })
  } else if (job === 'import') {
    field('kind', 'Format', mode ?? 'har', { har: 'Reviewed HAR', session: 'Sanitized session' })
    const har = value('kind') === 'har'
    field('file', 'Input file', har ? 'reviewed.har' : 'events.json')
    field('mapping', har ? 'Approved origin' : 'Sample mapping file', har ? 'https://app.example' : 'samples.json')
    field('flow', 'New flow file', 'imported.local.json')
    field('consent', 'I reviewed the input and have permission to use it.', false)
  } else {
    if (report) {
      const sources = { static: 'Committed static site', build: 'Trusted npm build' }
      if (!history) sources.urls = 'Running local servers'
      if (job === 'compare') sources.compose = 'Docker Compose'
      field('source', 'Source', mode ?? 'static', sources)
    }
    const source = value('source')
    if (!source || source === 'urls') {
      field('a', job === 'record' ? 'Recording URL' : 'Baseline origin', 'http://localhost:3000')
      if (job !== 'record') field('b', 'Candidate origin', 'http://localhost:3001')
    } else {
      field('a', history ? 'Passing revision' : 'Baseline revision', history ? 'v1.0.0' : 'HEAD')
      field('b', history ? 'Failing revision' : 'Candidate revision', 'HEAD')
      field('repo', 'Git repository', history ? '../my-app' : '.')
      if (source === 'compose') {
        field('compose', 'Compose file', 'examples/backend/compose.yaml')
        number('port', 'Container port', 3000, 1, 65535)
      } else {
        field('root', 'Site directory', source === 'build' ? 'dist' : history ? 'public' : 'examples/checkout')
        field('spa', 'Fall back to index.html for HTML routes', false)
      }
    }
    const example = source === 'static' && !history
    if (job !== 'mirror') field('flow', job === 'record' ? 'New flow file' : 'Flow file',
      source === 'compose' ? 'examples/backend.flow.json' : example ? 'examples/checkout.flow.json' : 'journey.local.json')
    if (history) number('step', 'Text checkpoint number', 5, 1, 100)
    if (job === 'bench') number('bench', 'Measured runs', 5, 2, 30)
  }
  if (report) {
    const hunting = history || value('example') === 'search'
    field('browser', 'Browser', 'chromium', { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' })
    if (hunting) {
      number('limit', 'Maximum revisions', 100, 1, 10000)
      field('ollama', 'Local Ollama model (optional)', '')
    } else if (job !== 'bench') {
      number('tolerance', 'Allowed pixel difference (%)', 0, 0, 100)
      field('fail-on', 'Fail on', job === 'demo' ? 'none' : 'checks', { checks: 'Failed checks', any: 'Any difference', none: 'Never' })
    }
    field('out', 'New output directory (optional)', '')
    if (job !== 'bench') field('redact', 'Redact report', false)
  }
  const shared = ['browser', 'out', 'redact', 'limit', 'step', 'bench', 'tolerance', 'fail-on', 'ollama', 'spa']
  if (previous.has('repo') && fields.has('repo')) shared.push('repo', 'a', 'b')
  for (const id of shared) {
    const old = previous.get(id)
    const next = fields.get(id)
    if (!next || !old) continue
    if (next.type === 'checkbox') next.checked = old.checked
    else next.value = old.value
  }
  update()
}

function origin(input, local, path) {
  try {
    const u = new URL(input)
    return ['http:', 'https:'].includes(u.protocol) && (!local || ['localhost','127.0.0.1','[::1]'].includes(u.hostname))
      && !u.username && !u.password && (path || u.href === u.origin + '/')
  } catch { return false }
}

function command() {
  const job = task.value
  const args = ['node', 'dist/cli.js', job === 'bench' ? 'compare' : job]
  for (const [id, el] of fields) {
    if (el.disabled || el.type === 'checkbox') continue
    if (el.type === 'number') {
      if (!el.validity.valid) throw Error('Enter a valid number between ' + el.min + ' and ' + el.max + '.')
    } else if (!el.value && ['out', 'ollama'].includes(id)) continue
    else if (!/^[A-Za-z0-9./_][A-Za-z0-9._~:/-]*$/.test(el.value)) {
      throw Error('Use simple paths and names without spaces or shell characters.')
    }
  }
  if (job === 'import') {
    if (!isOn('consent')) throw Error('Confirm permission to generate an import command.')
    if (value('kind') === 'har' && !origin(value('mapping'), false, false)) throw Error('Use an HTTP origin without a path.')
    args.push(value('kind'), value('file'), value('mapping'), '--consent')
  } else if (job !== 'demo') {
    const local = ['record', 'mirror'].includes(job) || value('source') === 'urls'
    if (local && (!origin(value('a'), true, job === 'record') || (value('b') && !origin(value('b'), true, false)))) {
      throw Error('Use a local HTTP origin such as http://localhost:3000.')
    }
    args.push(value('a'))
    if (value('b')) args.push(value('b'))
    if (job === 'hunt' && value('a') === value('b')) throw Error('Choose different passing and failing commits.')
  }
  if (value('source') === 'build') args.push('--build')
  if (value('example') === 'search') args.push('--step', '5')
  for (const key of ['repo','root','compose','port','flow','step','limit','browser','bench','fail-on','tolerance','out','ollama']) {
    if (value(key) && !fields.get(key).disabled) args.push('--' + key, value(key))
  }
  if (isOn('spa')) args.push('--spa')
  if (isOn('redact')) args.push('--redact')
  return args.join(' ')
}

function update() {
  if (fields.has('ollama')) fields.get('ollama').disabled = isOn('redact')
  try {
    byId('command-code').textContent = command()
    byId('validation').textContent = ''
    copy.disabled = false
  } catch (error) {
    byId('command-code').textContent = 'Waiting for valid settings'
    byId('validation').textContent = error.message
    copy.disabled = true
  }
}
task.onchange = () => configure()
settings.oninput = e => {
  if (['source', 'kind', 'example'].includes(e.target.id)) {
    configure(e.target.value)
    fields.get(e.target.id).focus({ preventScroll: true })
  } else update()
}
configure()
