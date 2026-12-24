import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const html = await readFile('dist/index.html')
const price = 1000

createServer((request, response) => {
  if (request.url === '/api/cart') {
    const discount = 200
    const shipping = 75
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ price, discount, shipping, total: price - discount + shipping }))
  } else if (request.url === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(html)
  } else response.writeHead(404).end()
}).listen(Number(process.env.PORT || 3000), '127.0.0.1')
