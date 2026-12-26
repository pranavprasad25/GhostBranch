import { constants } from 'node:fs'
import { open, writeFile } from 'node:fs/promises'

const limit = 16 * 1024 * 1024

// Node's JSON syntax errors can include a sample of the original input.
export function parseJson(text: string): unknown {
  try { return JSON.parse(text) }
  catch { throw Error('Invalid JSON. Check the input format.') }
}

export async function readJson(file: string): Promise<unknown> {
  // Nonblocking open avoids waiting for a FIFO writer on POSIX. Inspect the
  // exact handle we read from, even if the path is replaced concurrently.
  const input = await open(file, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0))
  try {
    const info = await input.stat()
    if (!info.isFile()) throw Error('Expected a regular JSON file')
    const { size } = info
    if (size > limit) throw Error('JSON inputs must be at most 16 MiB')
    const bytes = Buffer.alloc(size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await input.read(bytes, offset, bytes.length - offset)
      if (bytesRead === 0) break
      offset += bytesRead
    }
    if (offset !== size) throw Error('JSON file changed during read')
    // Decode strictly so malformed bytes cannot silently change a checkpoint.
    // TextDecoder also consumes the optional UTF-8 BOM from Windows editors.
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)) }
    catch { throw Error('Invalid UTF-8 in JSON input') }
    return parseJson(text)
  } finally {
    await input.close()
  }
}

export function writePrivate(file: string, contents: string | Buffer) {
  return writeFile(file, contents, { flag: 'wx', mode: 0o600 })
}
