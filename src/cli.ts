#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const { values } = parseArgs({ options: { version: { type: 'boolean', short: 'v' } } })
console.log(values.version ? version : 'GhostBranch • Local browser comparisons')
