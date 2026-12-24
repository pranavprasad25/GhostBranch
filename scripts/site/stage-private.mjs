// Stage only built website assets and the server function for Vercel.
// Never deploy the checkout, local test artifacts or credentials.
import { cp, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const dir = '.ghostbranch/auth-deploy'
await mkdir(join(dir, 'api'), { recursive: true })
await cp('.ghostbranch/site', join(dir, 'public'), { recursive: true })
await cp('api/github.js', join(dir, 'api/github.js'))
await writeFile(join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
const headers = values => Object.entries(values).map(([key, value]) => ({ key, value }))
await writeFile(join(dir, 'vercel.json'), JSON.stringify({
  headers: [
    { source: '/(.*)', headers: headers({
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    }) },
    { source: '/fullstack/(.*)', headers: headers({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless'
    }) }
  ]
}))
await writeFile(join(dir, '.vercelignore'), '.env*\n*.log\n')
