import { request } from '../studio/sources.js'

export const example = {
  repo: 'pranavprasad25/GhostBranch', dir: 'examples/fullstack', api: '/api/cart',
  commits: [
    { sha: 'a895913325ee85cb7cf0f3c06d380b94ccbbdcb6', title: 'Include shipping in the API and checkout total' },
    { sha: '5d4b2fbf73aa8c1b5af3f3663756df71d74834f5', title: 'Add a Node storefront with a cart API' }
  ]
}

export function repository(input) {
  const repo = input.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/, '')
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /^\.+$/.test(repo.split('/')[1])) throw Error('Paste a public github.com/owner/repository link.')
  return repo
}
function revision(sha) {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw Error('Select a GitHub commit.')
  return sha
}

export function commitLink(repo, sha) {
  const path = [...repository(repo).split('/'), 'commit', revision(sha)]
  return new URL(path.map(encodeURIComponent).join('/'), 'https://github.com/').href
}
const api = async (repo, path, signal) => JSON.parse(await request('https://api.github.com/repos/' + repository(repo) + path, signal, 6000000))

export async function commits(repo, page, signal, client) {
  const items = client ? await client('commits', { page }, signal) :
    await api(repo, '/commits?per_page=30&page=' + page, signal)
  if (!items.length && page === 1) throw Error('This repository has no commits yet.')
  return items.map(item => ({
    sha: revision(item.sha), title: item.commit.message.split('\n')[0].slice(0, 100), date: item.commit.author?.date?.slice(0, 10)
  }))
}

function safe(path) {
  return path.split('/').every(part => part && !['.', '..', '__proto__', 'prototype', 'constructor'].includes(part)
    && !/[\\:\x00-\x1f]/.test(part))
}

export function directory(value) {
  const path = value.trim().replace(/^\.\/|\/$/g, '')
  if (!path || path === '.') return ''
  if (!safe(path)) throw Error('Use a project folder relative to the repository root.')
  return path
}

export function route(path, optional = false) {
  if (!path && optional) return ''
  if (!/^\/(?!\/)[^\\\s?#]{0,300}$/.test(path) || path.split('/').includes('..')) {
    throw Error('Use a local path beginning with / and omit queries and fragments.')
  }
  return path
}

export function filesIn(tree, dir) {
  if (tree.truncated) throw Error('This repository is too large for a browser comparison.')
  const prefix = dir ? directory(dir) + '/' : ''
  const files = []
  let total = 0
  for (const item of tree.tree) {
    if (!item.path.startsWith(prefix) || item.type === 'tree') continue
    const path = item.path.slice(prefix.length)
    if (/(^|\/)(node_modules|\.git|\.github|\.env[^/]*|\.npmrc|\.yarnrc|\.ssh|coverage|\.next)(\/|$)/i.test(path)) continue
    if (!safe(path) || !['100644', '100755'].includes(item.mode) || item.type !== 'blob') {
      throw Error('Choose a project folder without symlinks, submodules or unsupported paths.')
    }
    if (!Number.isSafeInteger(item.size) || item.size < 0 || item.size > 4000000 || (total += item.size) > 16000000 || files.length >= 400) {
      throw Error('Choose a smaller app folder. Each version supports 400 files, 4 MB per file and 16 MB total.')
    }
    files.push({ path, size: item.size, sha: revision(item.sha) })
  }
  if (!files.some(item => item.path === 'package.json')) throw Error('No package.json found. Choose the app folder in Build settings.')
  return files
}

export async function project(repo, sha, dir, signal, progress, cache, client) {
  const listing = client ? await client('tree', { object: revision(sha) }, signal) :
    await api(repo, '/git/trees/' + revision(sha) + '?recursive=1', signal)
  const files = filesIn(listing, dir)
  const tree = Object.create(null)
  let completed = 0
  const queue = [...files]
  async function download(file) {
    if (client) return client('blob', { object: file.sha }, signal, file.size)
    const raw = [repository(repo), sha, dir, file.path].filter(Boolean).join('/').split('/').map(encodeURIComponent).join('/')
    return request('https://raw.githubusercontent.com/' + raw, signal, file.size, true)
  }
  async function read(file) {
    // Reserve the blob before yielding so parallel workers share the request.
    if (!cache.has(file.sha)) cache.set(file.sha, download(file))
    try {
      const contents = await cache.get(file.sha)
      if (contents.length !== file.size) throw Error('A file did not match the selected Git tree. Git LFS is unsupported.')
      return contents
    } catch (error) {
      cache.delete(file.sha)
      throw error
    }
  }
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      signal.throwIfAborted()
      const file = queue.shift()
      const contents = await read(file)
      signal.throwIfAborted()
      let folder = tree
      const parts = file.path.split('/')
      const name = parts.pop()
      for (const part of parts) folder = (folder[part] ??= { directory: Object.create(null) }).directory
      // WebContainer may transfer the underlying buffers on mount.
      folder[name] = { file: { contents: contents.slice() } }
      progress(++completed + ' / ' + files.length + ' files')
    }
  }))
  const manifest = JSON.parse(new TextDecoder().decode(tree['package.json'].file.contents))
  return { tree, manifest }
}

export function commands({ tree, manifest }, mode) {
  const scripts = manifest.scripts || {}
  const start = mode === 'auto' ? scripts.start ? 'start' : scripts.dev ? 'dev' : 'start' : mode
  if (!['start', 'dev'].includes(start) || (!scripts[start] && !(start === 'start' && tree['server.js']))) {
    throw Error('The selected package needs an npm start or dev script, or a server.js entry.')
  }
  const steps = []
  if (['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].some(k => Object.keys(manifest[k] || {}).length)) {
    steps.push([tree['package-lock.json'] ? 'ci' : 'install', '--no-audit', '--no-fund'])
  }
  if (scripts.build) steps.push(['run', 'build'])
  return { steps, launch: start === 'start' ? ['start'] : ['run', 'dev'] }
}
