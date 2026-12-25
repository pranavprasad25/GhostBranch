import { responseBody } from '../studio/sources.js'
import { repository } from './github.js'

export const privateOrigin = 'https://ghostbranch-studio-pranav.vercel.app'
const el = id => document.getElementById(id)
const note = text => { el('account-note').textContent = text }
const timeout = signal => AbortSignal.any([signal, AbortSignal.timeout(25000)])
const options = { cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' }

async function result(response, size) {
  if (response.status === 403 || response.status === 429) throw Error('GitHub rate limit or access denied. Check repository access or try again later.')
  if (response.status === 404) throw Error('Check repository access and read permission for Contents.')
  if (response.status === 409) throw Error('This repository has no commits yet.')
  if (response.status === 413) throw Error('This repository exceeds the browser size limit.')
  if (!response.ok || !response.body) throw Error('GitHub is unavailable. Please try again.')
  if (size !== undefined) return responseBody(response, size, true)
  return JSON.parse(await responseBody(response, 6000000))
}

export async function privatePicker({ operation, reset, select, cancel }) {
  el('public-source').hidden = el('private-link').hidden = true
  el('account').hidden = el('public-link').hidden = el('private-warning').hidden = false
  const picker = el('private-repo')
  const entries = new Map()
  const channel = new BroadcastChannel('ghostbranch-session')
  let page, timer, expiresAt
  function clear() {
    clearTimeout(timer)
    expiresAt = undefined
    entries.clear()
    picker.replaceChildren()
    el('identity').textContent = ''
    el('manage').removeAttribute('href')
    el('connected').hidden = el('sign-out').hidden = true
    reset()
  }
  function signedOut(message, configured = true) {
    clear()
    el('login').hidden = !configured
    note(message || 'Sign in and grant read-only access to selected repositories. GitHub requests and source files pass through the GhostBranch sign-in service on Vercel.')
  }
  function endSession(message = 'Session expired. Sign in again.') {
    cancel()
    signedOut(message)
  }
  async function gateway(action, params, signal, size) {
    const response = await fetch('/api/github', {
      ...options, method: 'POST', credentials: 'same-origin', signal, keepalive: action === 'logout',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...params })
    })
    signal.throwIfAborted()
    if (response.status === 401) {
      channel.postMessage('expired')
      endSession()
      signal.throwIfAborted()
    }
    return result(response, size)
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
    const list = await gateway('repos', { page: page + 1 }, timeout(signal))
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
      'Grant the GitHub App access to selected repositories, then refresh. Your organization may need to approve it.')
  }
  el('refresh-repos').onclick = () => operation(signal => load(signal))
  el('more-repos').onclick = () => operation(signal => load(signal, true))
  picker.onchange = () => {
    reset()
    const selected = entries.get(picker.value)
    if (!selected) return
    const { id, name } = selected
    const read = (action, params, signal, size) => gateway(action, { ...params, id }, signal, size)
    operation(signal => select(name, read, signal))
  }
  el('sign-out').onclick = () => operation(async () => {
    channel.postMessage('logout')
    clear()
    // Allow cookie removal to finish even if the page closes.
    el('stop').hidden = true
    note('Signing out…')
    try { await gateway('logout', {}, AbortSignal.timeout(25000)) }
    catch { throw Error('Page cleared. Could not confirm GitHub sign-out. Revoke access in your GitHub settings.') }
    finally { signedOut() }
  })
  channel.onmessage = ({ data }) => {
    if (data === 'logout') endSession('Signed out in another tab.')
    if (data === 'expired') endSession()
  }
  // Background tabs can sleep past the cookie deadline.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && expiresAt && Date.now() >= expiresAt) endSession()
  })
  window.addEventListener('pagehide', () => { channel.close(); cancel(); clear() })
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload() })
  await operation(async signal => {
    const session = await gateway('session', {}, timeout(signal))
    signal.throwIfAborted()
    if (!session.configured) return signedOut('GitHub sign-in is unavailable. Please try again later.', false)
    if (!session.login) {
      signedOut()
      if (location.hash === '#auth-error') note('Sign-in expired or was cancelled. Please try again.')
      return
    }
    expiresAt = session.expiresAt
    const remaining = expiresAt - Date.now()
    if (!Number.isSafeInteger(expiresAt) || remaining <= 0) return endSession()
    timer = setTimeout(endSession, Math.min(remaining, 3600000))
    if (!/^[a-z0-9-]+$/.test(session.slug)) throw Error('Invalid app configuration.')
    el('manage').href = 'https://github.com/apps/' + encodeURIComponent(session.slug) + '/installations/new'
    el('manage').hidden = false
    el('identity').textContent = '@' + session.login
    el('login').hidden = true
    el('connected').hidden = el('sign-out').hidden = false
    await load(signal)
  })
}
