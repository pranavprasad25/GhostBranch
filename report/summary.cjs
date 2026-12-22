const { readFileSync } = require('node:fs')
const result = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const { firstDifference, firstFailure, changed, failed } = result.summary
console.log('## GhostBranch comparison')
console.log('Steps | Changed | Failed | First difference | First failure')
console.log('--- | --- | --- | --- | ---')
console.log([result.frames.length, changed, failed, firstDifference ?? 'None', firstFailure ?? 'None'].join(' | '))
console.log('\nDownload the redacted review artifact for the step timeline.')
