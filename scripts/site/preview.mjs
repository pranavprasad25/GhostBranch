import { serve } from '../../dist/server.js'

const server = await serve('.ghostbranch/site')
console.log('Preview GhostBranch at ' + server.origin + '/')
console.log('Press Ctrl+C to stop the server.')
process.once('SIGINT', () => server.close())
