import type { Finding } from './hunt.js'
import { z } from 'zod'
import { parseJson } from './files.js'

// Describe edits without sending source lines, identifiers, literal values,
// commit IDs, paths or browser text to another process.
function describeEdits(patch: string) {
  const properties = new Map<string, number>()
  const edits = []
  for (const line of patch.split('\n')) {
    if (!/^[+-]/.test(line) || /^(---|\+\+\+) /.test(line)) continue
    const code = line.slice(1)
    const kinds = []
    if (/\b(if|else|switch|case)\b|[?!]|&&|\|\|/.test(code)) kinds.push('condition')
    if (/\b(fetch|XMLHttpRequest|axios)\b/.test(code)) kinds.push('request')
    if (/\b(await|async|setTimeout|then)\b/.test(code)) kinds.push('timing')
    if (/\b(textContent|innerText|innerHTML|value|render)\b/.test(code)) kinds.push('render')
    if (/[+*/%-]/.test(code)) kinds.push('arithmetic or punctuation')
    if (/['"`]/.test(code)) kinds.push('literal')
    const propertyIds = []
    for (const match of code.matchAll(/\.[A-Za-z_$][\w$]*/g)) {
      const name = match[0]
      if (!properties.has(name)) properties.set(name, properties.size + 1)
      propertyIds.push(properties.get(name))
      if (propertyIds.length >= 16) break
    }
    edits.push({ edit: line[0] === '+' ? 'added' : 'removed', kinds, propertyIds })
    if (edits.length >= 40) break
  }
  return edits
}

async function readReply(res: Response) {
  if (!res.body) throw Error('Missing model response')
  const reader = res.body.getReader()
  const chunks: Buffer[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 512 * 1024) throw Error('Model response exceeded 512 KiB')
      chunks.push(Buffer.from(value))
    }
  } finally {
    await reader.cancel()
  }
  return parseJson(Buffer.concat(chunks).toString('utf8'))
}

const localModel = z.object({
  details: z.record(z.string(), z.unknown()),
  remote_host: z.literal('').optional(), remote_model: z.literal('').optional()
})
const answer = z.object({
  response: z.string().trim().min(1).max(4000).regex(/^[^\p{Cc}\p{Cf}<>]+$/u)
})

export async function explain(finding: Finding, model: string, signal: AbortSignal, request = fetch) {
  if (finding.status !== 'verified' || finding.redacted || !finding.culprit || !finding.patch) {
    throw Error('A verified unredacted patch is required')
  }
  if (!/^[\w./:-]+$/.test(model) || /cloud/i.test(model)) throw Error('Choose an installed local model')
  const api = 'http://127.0.0.1:11434/api/'
  async function post(path: string, payload: unknown) {
    const res = await request(api + path, { method: 'POST', redirect: 'error',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]) })
    if (!res.ok) throw Error('Local Ollama returned HTTP ' + res.status)
    return readReply(res)
  }
  const modelInfo = await post('show', { model })
  if (!localModel.safeParse(modelInfo).success) throw Error('Expected local weights')
  const response = await post('generate', {
    model, stream: false, options: { temperature: 0, num_predict: 240 },
    system: 'Explain a possible cause of a text regression. Edits are heuristic summaries in patch order. Equal property IDs denote the same property. Cite an edit and give a verification step. State uncertainty. Use one plain text paragraph under 100 words without markup.',
    prompt: JSON.stringify({ step: finding.step, browser: finding.engine,
      checks: finding.timeline.filter(r => [finding.parent, finding.culprit].includes(r.commit))
        .map(({ verdict, attempts }) => ({ verdict, attempts })),
      edits: describeEdits(finding.patch) })
  })
  const parsed = answer.safeParse(response)
  if (!parsed.success) throw Error('Expected a short plain text explanation')
  return parsed.data.response
}
