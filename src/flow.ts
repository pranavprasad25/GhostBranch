import { readJson } from './files.js'
import { z } from 'zod'

const name = z.string().trim().min(1).max(200)
const selector = z.string().trim().min(1).max(4096)
const path = z.string().regex(/^\/(?!\/)[^\\\s]*$/, 'Expected a local path starting with a single slash')
const target = z.union([
  selector,
  z.strictObject({ testId: name }),
  z.strictObject({ label: name }),
  z.strictObject({
    role: z.enum(['button', 'checkbox', 'combobox', 'heading', 'link', 'menuitem', 'option',
      'radio', 'searchbox', 'switch', 'tab', 'textbox']),
    name
  }),
])
const base = { title: name.optional() }
const targeted = { ...base, target }
const step = z.discriminatedUnion('action', [
  z.strictObject({ ...base, action: z.literal('goto'), path }),
  z.strictObject({ ...targeted, action: z.literal('click') }),
  z.strictObject({ ...targeted, action: z.literal('fill'), value: z.string().max(10000) }),
  z.strictObject({ ...targeted, action: z.literal('select'), value: z.string() }),
  z.strictObject({ ...targeted, action: z.literal('press'), key: name }),
  z.strictObject({ ...targeted, action: z.literal('visible') }),
  z.strictObject({ ...targeted, action: z.literal('expectText'), value: z.string() }),
  z.strictObject({ ...base, action: z.literal('scroll'), y: z.int().min(0), x: z.int().min(0).default(0) }),
  z.strictObject({ ...base, action: z.literal('wait'), ms: z.int().min(1).max(5000) })
])

const fixture = z.strictObject({
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']).default('GET'),
  path,
  status: z.int().min(200).max(599).default(200),
  json: z.json()
})
const schema = z.strictObject({
  name,
  inspect: z.strictObject({
    jsonFields: z.array(z.string().regex(/^[\w-]+(?:\.[\w-]+)*$/)).min(1).max(50).optional(),
    dom: z.boolean().optional(),
    accessibility: z.boolean().optional()
  }).optional(),
  controls: z.strictObject({
    time: z.iso.datetime().optional(),
    seed: z.int().min(0).max(4294967295).optional(),
    storage: z.record(z.string(), z.string()).optional()
  }).optional(),
  viewport: z.strictObject({
    width: z.int().min(320).max(2560),
    height: z.int().min(240).max(1600)
  }).default({ width: 1200, height: 760 }),
  timeoutMs: z.int().min(100).max(30000).default(4000),
  settleMs: z.int().min(0).max(2000).default(120),
  mask: z.array(selector).max(40).default([]),
  fixtures: z.array(fixture).max(100).default([]),
  steps: z.array(step).min(1).max(100)
}).superRefine(({ steps, fixtures }, ctx) => {
  if (steps[0]?.action !== 'goto') {
    ctx.addIssue({ code: 'custom', message: 'Start with a goto step', path: ['steps', 0] })
  }
  const seen = new Set<string>()
  fixtures.forEach((item, i) => {
    // Browser requests never include fragments and normalize dot segments,
    // non-ASCII characters and empty queries before fixture matching.
    const base = 'https://fixture.invalid'
    if (URL.canParse(item.path, base)) {
      const url = new URL(item.path, base)
      if (item.path !== url.pathname + url.search) {
        ctx.addIssue({ code: 'custom', message: 'Use a serialized fixture path and query without a fragment', path: ['fixtures', i] })
      }
    }
    const key = item.method + ' ' + item.path
    if (seen.has(key)) ctx.addIssue({ code: 'custom', message: 'Duplicate fixture', path: ['fixtures', i] })
    seen.add(key)
  })
})

export type Flow = z.infer<typeof schema>
export type Step = z.infer<typeof step>
export type Target = z.infer<typeof target>

export function parseFlow(input: unknown): Flow {
  const result = schema.safeParse(input)
  if (!result.success) {
    const issue = result.error.issues[0]!
    const [section, index] = issue.path
    const where = (section === 'steps' || section === 'fixtures') && typeof index === 'number'
      ? ` in ${section}[${index}]` : ''
    // Avoid echoing unrecognized property names or raw values in CI logs.
    const reason = issue.code === 'custom' ? issue.message : issue.code
    throw Error('Invalid flow' + where + ' (' + reason + ')')
  }
  return result.data
}

export async function readFlow(file: string): Promise<Flow> {
  return parseFlow(await readJson(file))
}
