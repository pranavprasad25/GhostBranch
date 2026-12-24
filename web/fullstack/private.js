import { responseBody } from '../studio/sources.js'
import { repository } from './github.js'

export const privateOrigin = 'https://ghostbranch-studio-pranav.vercel.app'
const el = id => document.getElementById(id)
const note = text => { el('account-note').textContent = text }
const timeout = signal => AbortSignal.any([signal, AbortSignal.timeout(25000)])
const options = { cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' }

async function result(response, size) {
  if (response.status === 401) throw Error('GitHub access expired or was denied. Sign in again.')
  if (response.status === 403 || response.status === 429) throw Error('GitHub rate limit or access denied. Check repository access or try again later.')
  if (response.status === 404) throw Error('Check repository access and read permission for Contents.')
  if (response.status === 409) throw Error('This repository has no commits yet.')
  if (response.status === 413) throw Error('This repository exceeds the browser size limit.')
  if (!response.ok || !response.body) throw Error('GitHub is unavailable. Please try again.')
  if (size !== undefined) return responseBody(response, size, true)
  return JSON.parse(await responseBody(response, 6000000))
}

async function gateway(action, params, signal, size) {
  const response = await fetch('/api/github', {
    ...options, method: 'POST', credentials: 'same-origin', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...params })
  })
  return result(response, size)
}

// Temporary access for installations without a configured GitHub App. The
// fine-grained token never goes to the gateway, runtime, storage or URL.
function direct(key) {
  if (!/^github_pat_[A-Za-z0-9_]{20,220}$/.test(key)) throw Error('Use a fine-grained GitHub token with read-only Contents access.')
  return async (action, { id, page, object }, signal, size) => {
    let path
    if (action === 'repos') path = '/user/repos?visibility=private&sort=updated&per_page=100&page=' + page
    else if (action === 'user') path = '/user'
    else {
      if (!Number.isSafeInteger(id)) throw Error('Select a repository.')
      const root = '/repositories/' + id
      if (action === 'commits') path = root + '/commits?per_page=30&page=' + page
      else if (action === 'tree') path = root + '/git/trees/' + object + '?recursive=1'
      else if (action === 'blob') path = root + '/git/blobs/' + object
      else throw Error('Unsupported GitHub operation.')
    }
    const response = await fetch('https://api.github.com' + path, {
      ...options, credentials: 'omit', signal,
      headers: { Authorization: 'Bearer ' + key,
        Accept: action === 'blob' ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }
    })
    return result(response, size)
  }
}

export async function privatePicker({ operation, reset, select, cancel }) {
  el('public-source').hidden = el('private-link').hidden = true
  el('account').hidden = el('public-link').hidden = el('private-warning').hidden = false
  const picker = el('private-repo')
  const entries = new Map()
  let client, page, timer, usingApp
  function clear() {
    clearTimeout(timer)
    client = undefined
    entries.clear()
    picker.replaceChildren()
    el('access-key').value = ''
    el('identity').textContent = ''
    el('connected').hidden = el('sign-out').hidden = true
    reset()
  }
  function signedOut() {
    clear()
    el('login').hidden = !usingApp
    el('token-access').hidden = usingApp
    note(usingApp ? 'Sign in and grant read-only access to selected repositories. GitHub requests and source files pass through the GhostBranch sign-in service on Vercel.' :
      'GitHub App sign-in is awaiting registration. You can use temporary access below.')
  }
  async function load(signal, more = false) {
    reset()
    if (!more) {
      page = 0
      entries.clear()
      picker.replaceChildren(new Option('Select a repository…', ''))
      el('more-repos').hidden = true
    }
    picker.value = ''
    const list = await client('repos', { page: page + 1 }, timeout(signal))
    signal.throwIfAborted()
    for (const row of list) {
      if (!Number.isSafeInteger(row.id) || entries.has(String(row.id)) || row.private === false) continue
      let name
      try { name = repository(row.full_name) } catch { continue }
      entries.set(String(row.id), { id: row.id, name })
      picker.add(new Option(name, String(row.id)))
    }
    page++
    el('more-repos').hidden = list.length < 100
    note(entries.size ? 'Select a repository to load commits from its default branch.' :
      usingApp ? 'Grant the GitHub App access to selected repositories, then refresh. Your organization may need to approve it.' :
        'No private repositories found. Check your token’s repository access and organization approval.')
  }
  function connected(login, access) {
    client = access
    el('identity').textContent = '@' + login
    el('token-access').hidden = el('login').hidden = true
    el('sign-out').textContent = usingApp ? 'Sign out' : 'Disconnect'
    el('connected').hidden = el('sign-out').hidden = false
    timer = setTimeout(() => { cancel(); signedOut(); note('Session expired. Reconnect to continue.') }, 3600000)
  }
  el('token-access').onsubmit = event => {
    event.preventDefault()
    operation(async signal => {
      const key = el('access-key').value.trim()
      el('access-key').value = ''
      const access = direct(key)
      const user = await access('user', {}, timeout(signal))
      signal.throwIfAborted()
      connected(user.login, access)
      await load(signal)
    })
  }
  el('refresh-repos').onclick = () => operation(signal => load(signal))
  el('more-repos').onclick = () => operation(signal => load(signal, true))
  picker.onchange = () => {
    reset()
    const selected = entries.get(picker.value)
    if (!selected) return
    const { id, name } = selected
    const read = (action, params, signal, size) => client(action, { ...params, id }, signal, size)
    operation(signal => select(name, read, signal))
  }
  el('sign-out').onclick = () => operation(async signal => {
    signedOut()
    if (usingApp) {
      try { await gateway('logout', {}, timeout(signal)) }
      catch { throw Error('Page cleared. Could not confirm GitHub sign-out. Revoke access in your GitHub settings.') }
    }
  })
  window.addEventListener('pagehide', () => { cancel(); clear() })
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload() })
  await operation(async signal => {
    const session = await gateway('session', {}, timeout(signal))
    signal.throwIfAborted()
    usingApp = session.configured
    if (!usingApp || !session.login) {
      signedOut()
      if (location.hash === '#auth-error') note('Sign-in expired or was cancelled. Please try again.')
      return
    }
    if (!/^[a-z0-9-]+$/.test(session.slug)) throw Error('Invalid app configuration.')
    el('manage').href = 'https://github.com/apps/' + encodeURIComponent(session.slug) + '/installations/new'
    el('manage').hidden = false
    connected(session.login, gateway)
    await load(signal)
  })
}
