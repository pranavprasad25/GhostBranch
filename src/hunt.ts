import { randomBytes } from 'node:crypto'
import { writePrivate } from './files.js'
import { join } from 'node:path'
import { explain } from './ollama.js'
import { git } from './git.js'
import { criterion, investigate, type GitSource } from './investigate.js'
import { exportTest } from './export.js'
import type { Flow } from './flow.js'
import type { Search } from './search.js'
import type { Engine } from './playback.js'

export type Finding = Search & {
  engine: Engine
  step: number
  title: string
  expected?: string
  patch?: string
  hypothesis?: string
  redacted: boolean
}

function escape(content: string) {
  return content.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function report(f: Finding) {
  const nonce = randomBytes(18).toString('base64')
  const patch = f.patch?.split('\n').map(line => {
    const cls = line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : ''
    return '<span class="' + cls + '">' + escape(line) + '</span>'
  }).join('\n')
  const bad = f.timeline.find(row => row.commit === f.culprit)
  const metrics = f.expected !== undefined && bad?.actual !== undefined ?
    `<section><div>Expected<strong>${escape(f.expected)}</strong></div>
    <div>Observed<strong>${escape(bad.actual)}</strong></div>
    <div>Browser runs<strong>${f.timeline.reduce((sum, row) => sum + row.attempts, 0)}</strong></div></section>` : ''
  const list = f.timeline.map(row => `<li class="${row.verdict}">
    <b>${row.verdict}</b> <code>${row.commit.slice(0, 12)}</code>
    <div>${escape(row.detail)}<small>Probe ${row.order} · ${row.attempts} attempts</small></div>
  </li>`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'nonce-${nonce}';base-uri 'none';form-action 'none'">
  <title>GhostBranch · Investigation</title>
  <style nonce="${nonce}">
  *{box-sizing:border-box}body{margin:0;background:#f6f6fb;color:#22253e;font:16px/1.55 system-ui}
  main{max-width:1060px;margin:auto;padding:30px 5%;overflow-wrap:anywhere}
  header{color:#5843c4;font-weight:700}h1{font-size:clamp(24px,4vw,36px);letter-spacing:-1px;line-height:1.2}
  h2{font-size:19px;margin-top:30px}ol,pre,aside{background:white;padding:18px;border:1px solid #dadbea;border-radius:12px}
  li{display:flex;align-items:center;gap:15px;flex-wrap:wrap;padding:12px 4px}li+li{border-top:1px solid #edeef4}
  li b{min-width:75px;text-transform:uppercase;font-size:12px}small{display:block;color:#636782}
  .fail b{color:#a62049}.pass b{color:#08755c}pre{white-space:pre-wrap;font-size:13px}aside{white-space:pre-wrap}
  section{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin:24px 0}
  section div{border:1px solid #d8d3f3;border-radius:12px;background:white;color:#5b617b;padding:16px 22px;font-size:14px}
  strong{display:block;font-size:22px;color:#292b44}section div:nth-child(2) strong{color:#a62049}
  li b{letter-spacing:1px}li code{background:#f1effb;color:#493493;border-radius:6px;padding:3px 7px}
  .removed{color:#972442;background:#fff0f5}.added{color:#086749;background:#e6f8ef}
  pre{font-size:13px;line-height:1.65}aside{border-left:5px solid #7963d5}
  </style></head><body><main><header>GhostBranch / Investigation · ${f.engine} · Step ${f.step}</header>
  <h1>${f.culprit ? 'First failing revision · ' + f.culprit.slice(0, 12) : 'Inconclusive'}</h1>
  <p>${escape(f.title)}</p><p>${escape(f.reason)}</p>${metrics}
  ${f.parent ? '<p>Verified passing parent <code>' + f.parent + '</code></p>' : ''}
  ${f.candidates.length ? '<p>Possible revisions · ' + f.candidates.map(c => c.slice(0, 12)).join(', ') + '</p>' : ''}
  <h2>Observed first-parent history</h2><ol>${list}</ol>
  ${f.hypothesis ? '<h2>Model hypothesis · unverified</h2><aside>' + escape(f.hypothesis) + '</aside>' : ''}
  ${f.patch ? '<h2>Change from the verified parent</h2><pre>' + patch + '</pre>' : ''}
  ${f.redacted ? '<p>Source and test data omitted by redaction.</p>' :
    '<h2>Reproduce on each version</h2><pre>node regression.mjs http://localhost:3000</pre>'}
  </main></body></html>`
}

export async function hunt(source: GitSource, flow: Flow, signal: AbortSignal, engine: Engine,
  options: { step: number, limit: number, dir: string, redacted: boolean, model?: string }) {
  const { step, limit, dir, redacted } = options
  const selected = criterion(flow, step)
  const search = await investigate(source, selected, signal, engine, limit)
  const finding: Finding = { ...search, step, engine, redacted,
    title: redacted ? 'Redacted checkpoint' : selected.steps.at(-1)?.title ?? flow.name }
  if (!redacted) {
    const check = selected.steps.at(-1)
    if (check?.action === 'expectText') finding.expected = check.value.slice(0, 500)
    await exportTest(join(dir, 'regression.mjs'), selected, engine)
    if (finding.parent && finding.culprit) {
      const patch = await git(source.repo, 'diff', '--no-ext-diff', '--no-textconv',
        finding.parent, finding.culprit, '--')
      finding.patch = patch.length > 80000 ? patch.slice(0, 80000) + '\n[truncated]' : patch
    }
  } else {
    for (const row of finding.timeline) {
      delete row.signature
      delete row.actual
    }
  }
  if (options.model && finding.patch && !redacted) {
    try {
      finding.hypothesis = await explain(finding, options.model, signal)
    } catch (error) {
      signal.throwIfAborted()
      console.warn('Optional explanation unavailable:', error instanceof Error ? error.message : error)
    }
  }
  await writePrivate(join(dir, 'hunt.json'), JSON.stringify(finding, null, 2) + '\n')
  await writePrivate(join(dir, 'report.html'), report(finding))
  console.log(finding.status, finding.culprit ?? finding.reason)
  console.log('Report:', join(dir, 'report.html'))
  return finding
}
