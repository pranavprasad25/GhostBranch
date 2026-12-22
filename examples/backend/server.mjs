import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'

const db = new DatabaseSync('/var/lib/demo/shop.db')
db.exec('CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY)')
createServer((req, res) => {
  if (req.url !== '/') return res.writeHead(404).end()
  if (req.method === 'GET') db.exec('INSERT INTO visits DEFAULT VALUES')
  const count = db.prepare('SELECT count(*) AS n FROM visits').get().n
  res.writeHead(200, { 'content-type': 'text/html' })
  res.end('<h1>Visit ' + count + '</h1>')
}).listen(3000, '0.0.0.0')
