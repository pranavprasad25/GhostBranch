import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { git, temporary, withRevisions } from '../dist/git.js'

test('temporary checkouts preserve dirty files and release both registrations on failure', () =>
  temporary(async dir => {
    await git(dir, 'init', '-q')
    const file = join(dir, 'file.txt')
    await writeFile(file, 'original')
    await git(dir, 'add', 'file.txt')
    await git(dir, '-c', 'user.name=Example', '-c', 'user.email=dev@example.invalid',
      '-c', 'commit.gpgSign=false', 'commit', '-qm', 'seed')
    await writeFile(file, 'local')
    const before = await git(dir, 'worktree', 'list', '--porcelain')
    await assert.rejects(withRevisions(dir, ['HEAD', 'unknown-ref'], async () => {}), /Cannot resolve/)
    await assert.rejects(withRevisions(dir, ['HEAD', 'HEAD'], async ([a, b]) => {
      assert.notEqual(a.directory, b.directory)
      assert.equal(a.commit, b.commit)
      assert.equal(await readFile(join(a.directory, 'file.txt'), 'utf8'), 'original')
      await writeFile(join(b.directory, 'build.txt'), 'generated')
      throw Error('test interrupted')
    }), /test interrupted/)
    assert.equal(await git(dir, 'worktree', 'list', '--porcelain'), before)
    assert.equal(await readFile(file, 'utf8'), 'local')
  }))
