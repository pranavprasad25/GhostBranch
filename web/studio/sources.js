// Browser runs read only explicitly selected HTML snapshots. No credentials,
// private tokens, server-side proxies or automatic resource downloads.
const maxPage = 1_000_000
const maxVersions = 12

function checked(html) {
  if (!html || html.length > maxPage || !/<[a-z]/i.test(html)) throw Error('Choose an HTML page under 1 MB.')
  return html
}

export async function localVersions(base, middle, head) {
  if (!base.length || !head.length) throw Error('Choose a baseline and a candidate HTML file.')
  const extra = [...middle].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  if (extra.length + 2 > maxVersions) throw Error('Choose at most 10 intermediate files.')
  return Promise.all([[...base], ...extra.map(f => [f]), [...head]].map(async files => {
    const pages = files.filter(f => /\.html?$/i.test(f.name))
    if (pages.length !== 1 || pages[0].size > maxPage) throw Error('Choose one HTML page up to 1 MB per side.')
    const page = pages[0]
    if (new Set(files.map(f => f.name)).size !== files.length) throw Error('Choose files with distinct names per side.')
    return { name: page.name, html: checked(await page.text()), async asset(path) {
      const file = files.find(f => f.name === path.split('/').at(-1))
      if (!file || file.size > maxPage) throw Error('Include the referenced CSS and JavaScript files, up to 1 MB each.')
      return file.text()
    } }
  }))
}

// Only load explicitly selected files or relative paths at the same immutable
// public commit. Never fetch a URL supplied by an embedded document.
export async function resources(version, paths, signal) {
  if (!Array.isArray(paths) || paths.length > 8) throw Error('Use up to eight linked CSS or classic JS files.')
  const assets = []
  for (const raw of paths) {
    if (typeof raw !== 'string' || raw.length > 300) throw Error('Invalid asset path.')
    const path = raw.split(/[?#]/)[0].replace(/^\.\//, '')
    if (!/^\/?(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(js|css)$/i.test(path) || !version.asset) {
      throw Error('Use relative JS and CSS paths. Remote URLs, parent paths and modules are unsupported.')
    }
    const code = await version.asset(path, signal)
    if (assets.reduce((n, s) => n + s.length, code.length) > 2000000) throw Error('Use less than 2 MB of linked code per version.')
    assets.push(code)
  }
  return assets
}

export async function request(url, signal, limit, binary = false) {
  const res = await fetch(url, { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
  if ([403, 429].includes(res.status)) throw Error('GitHub rate limit or access denied. Try local files or retry later.')
  if (!res.ok || !res.body) throw Error('GitHub could not load that public repository, revision or file. Check the path and names.')
  return responseBody(res, limit, binary)
}

export async function responseBody(res, limit, binary = false) {
  if (!res.headers.has('content-encoding') && +res.headers.get('content-length') > limit) throw Error('GitHub response too large. Narrow the range or choose smaller files.')
  const reader = res.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) throw Error('GitHub response exceeds the size limit.')
      chunks.push(value)
    }
    const body = new Blob(chunks)
    return binary ? new Uint8Array(await body.arrayBuffer()) : await body.text()
  } finally { await reader.cancel() }
}

function sha(value) {
  if (!/^[0-9a-f]{40}$/.test(value)) throw Error('GitHub did not return a complete commit ID.')
  return value
}

// Follow explicit first-parent links. A merge can include many commits from
// another branch, and date ordering alone cannot establish a linear history.
export function ancestry(good, bad, commits) {
  const byId = new Map(commits.map(c => [c.sha, c]))
  const chain = [bad]
  while (chain[0] !== good) {
    const parent = byId.get(chain[0])?.parents?.[0]?.sha
    if (!parent || chain.includes(parent)) throw Error('Choose a baseline on the first-parent history of the candidate.')
    if (chain.length === maxVersions) throw Error('Choose a shorter range of up to 12 versions, or compare just the endpoints.')
    chain.unshift(sha(parent))
  }
  return chain
}

export async function githubVersions({ repo, path, from, to, history }, signal, progress) {
  repo = repo.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/, '')
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || repo.split('/')[1].startsWith('.')) throw Error('Enter a public GitHub repository as owner/name.')
  const valid = part => /^[\w.-]+$/.test(part) && !part.startsWith('.')
  if (!path.split('/').every(valid) || !/\.html?$/i.test(path)) throw Error('Enter a repository-relative HTML file path.')
  if (![from, to].every(ref => ref.length <= 150 && ref.split('/').every(valid))) throw Error('Use branch names, tags or commit IDs.')
  const api = async route => JSON.parse(await request('https://api.github.com/repos/' + repo + route, signal, 4_000_000))
  async function resolve(ref) {
    if (/^[a-f0-9]{40}$/.test(ref)) return ref
    const result = await api('/commits/' + encodeURIComponent(ref) + '?per_page=1')
    return sha(result.sha)
  }
  progress('Resolving public GitHub revisions…')
  const base = await resolve(from)
  const head = await resolve(to)
  let ids = [base, head]
  if (history && base !== head) {
    const range = await api('/compare/' + base + '...' + head + '?per_page=40')
    ids = ancestry(base, head, range.commits)
  }
  const versions = []
  for (const id of ids) {
    progress(`Reading ${id.slice(0, 7)} · ${versions.length + 1} of ${ids.length}`)
    const root = 'https://raw.githubusercontent.com/' + repo + '/' + id + '/'
    const dir = path.slice(0, path.lastIndexOf('/') + 1)
    const text = await request(root + path, signal, maxPage)
    versions.push({ name: id.slice(0, 8), commit: id, html: checked(text), asset(relative, abort) {
      const asset = relative.startsWith('/') ? relative.slice(1) : dir + relative
      return request(root + asset, abort, maxPage)
    } })
  }
  return versions
}

const actions = ['click', 'fill', 'select', 'visible', 'press', 'expectText', 'wait', 'scroll']
const text = (v, n = 500) => typeof v === 'string' && v.length <= n
const integer = (v, a, b) => Number.isInteger(v) && v >= a && v <= b
const targetOK = t => (text(t) && t.length) || (t && typeof t === 'object' &&
  (text(t.testId) || text(t.label) || (text(t.role) && text(t.name))))

export function validStep(s) {
  if (!s || !actions.includes(s.action) || (s.title != null && !text(s.title))) return false
  if (s.action === 'wait') return integer(s.ms, 1, 5000)
  if (s.action === 'scroll') return integer(s.x ?? 0, 0, 100000) && integer(s.y, 0, 100000)
  if (!targetOK(s.target)) return false
  if (s.action === 'press') return s.key === 'Enter'
  if (s.action === 'expectText') return text(s.value)
  return !['select', 'fill'].includes(s.action) || text(s.value, 1000)
}

function validFixtures(fixtures) {
  if (!Array.isArray(fixtures) || fixtures.length > 50) return false
  const seen = new Set()
  for (const fixture of fixtures) {
    if (!fixture || !Object.hasOwn(fixture, 'json')) return false
    const { path, method = 'GET', status = 200 } = fixture
    if (!text(path, 2000) || !/^\/(?!\/)[^\\\s#]*$/.test(path) ||
        !['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(method) || !integer(status, 200, 599)) return false
    const url = new URL(path, 'https://example.invalid')
    const key = method + ' ' + path
    if (url.pathname + url.search !== path || seen.has(key)) return false
    seen.add(key)
  }
  return true
}

export function journey(data) {
  if (!data || typeof data !== 'object') throw Error('Choose a journey JSON object.')
  const { steps, fixtures = [], mask = [], viewport = { width: 960, height: 640 }, settleMs = 140 } = data
  if (!Array.isArray(steps) || !steps.length || steps.length > 30 || steps[0]?.action !== 'goto' ||
      steps[0].path !== '/' || !steps.slice(1).every(validStep) || data.controls || data.inspect) {
    throw Error('Start with goto / and use up to 30 supported steps. See the browser guide for the supported flow format.')
  }
  if (!integer(viewport?.width, 320, 1440) || !integer(viewport?.height, 240, 1000) ||
      !integer(settleMs, 0, 2000)) throw Error('Use a viewport from 320 × 240 to 1440 × 1000 and a settle time of 0–2000 ms.')
  if (!validFixtures(fixtures)) throw Error('Use up to 50 unique JSON fixtures with a valid method, local path and status from 200 to 599.')
  if (!Array.isArray(mask) || mask.length > 40 || mask.some(m => !text(m) || !m.trim())) throw Error('Use up to 40 non-empty CSS masks.')
  return { name: text(data.name, 200) ? data.name : 'Browser journey', viewport, steps, settleMs, fixtures, mask }
}
