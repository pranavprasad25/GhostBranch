import { parseJson, readJson, writePrivate } from './files.js'
import { z } from 'zod'
import { parseFlow } from './flow.js'

// Import only JSON GETs from one reviewed origin. No HAR headers, cookies,
// request data, timing or browser state are retained in the resulting journey.
const entry = z.object({
  request: z.object({ method: z.literal('GET'), url: z.url() }),
  response: z.object({ status: z.int(), content: z.object({
    mimeType: z.string().regex(/^application\/(?:[\w.+-]*\+)?json\s*(?:;|$)/i),
    text: z.string().max(1_000_000), encoding: z.literal('base64').optional()
  }) })
})
export function reviewedHar(raw: unknown, base: string) {
  const approved = URL.canParse(base) ? new URL(base) : undefined
  if (!approved || !/^https?:$/.test(approved.protocol) || approved.href !== approved.origin + '/') {
    throw Error('Approve an HTTP origin without credentials, path, query or fragment')
  }
  const entries = z.object({ log: z.object({ entries: z.array(entry).min(1).max(100) }) }).parse(raw).log.entries
  return entries.map(({ request, response }) => {
    const u = new URL(request.url)
    if (u.origin !== approved.origin || u.username || u.password || !/^https?:$/.test(u.protocol)) {
      throw Error('Every HAR entry must match the approved HTTP origin')
    }
    const { text, encoding } = response.content
    const json = parseJson(encoding ? Buffer.from(text, 'base64').toString('utf8') : text)
    return { method: 'GET', path: u.pathname + u.search, status: response.status, json }
  })
}

const id = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/i)
const schema = z.strictObject({
  consent: z.literal(true),
  sanitized: z.literal(true),
  version: z.literal(1),
  events: z.array(z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('goto'), route: id }),
    z.strictObject({ action: z.literal('click'), testId: id }),
    z.strictObject({ action: z.literal('fill'), testId: id, sample: id })
  ])).max(100)
})
export function importSession(raw: unknown, mapping: unknown) {
  const session = schema.parse(raw)
  const data = z.strictObject({ routes: z.record(id, z.string()), samples: z.record(id, z.string()) }).parse(mapping)
  const steps = session.events.map(event => {
    if (event.action === 'goto') return { action: event.action, path: data.routes[event.route] }
    const target = { testId: event.testId }
    return event.action === 'fill' ? { action: event.action, target, value: data.samples[event.sample] } :
      { action: event.action, target }
  })
  return parseFlow({ name: 'Imported test journey', steps })
}

export async function importFile(kind: string, input: string, mapping: string, output: string, consent: boolean) {
  if (!consent) throw Error('Review the input and confirm authorization with --consent')
  const raw = await readJson(input)
  try {
    const flow = kind === 'session' ? importSession(raw, await readJson(mapping)) :
      parseFlow({ name: 'Reviewed API fixtures', steps: [{ action: 'goto', path: '/' }], fixtures: reviewedHar(raw, mapping) })
    await writePrivate(output, JSON.stringify(flow, null, 2) + '\n')
  } catch (error) {
    if (error instanceof z.ZodError) throw Error('Invalid import. Check the schema and required fields.')
    throw error
  }
}
