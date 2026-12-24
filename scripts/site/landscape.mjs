import { PNG } from 'pngjs'

// Draw the night sky once at build time, on a deliberately low resolution grid.
// The same seed keeps the ridge lines and stars stable across deployments.
export function landscape() {
  const width = 576, height = 284
  const sky = new PNG({ width, height })
  let seed = 13922
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const clamp = n => Math.min(1, Math.max(0, n))
  const mix = (a, b, f) => a.map((c, i) => Math.round(c + (b[i] - c) * clamp(f)))
  function dot(x, y, color, alpha = 1) {
    x = Math.floor(x)
    y = Math.floor(y)
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const k = (x + y * width) * 4
    for (let i = 0; i < 3; i++) sky.data[k + i] += Math.round((color[i] - sky.data[k + i]) * alpha)
    sky.data[k + 3] = 255
  }
  const bands = [[0, [9, 10, 21]], [62, [18, 19, 48]], [118, [40, 36, 88]],
    [148, [64, 52, 134]], [176, [111, 78, 190]], [202, [198, 112, 192]],
    [217, [255, 168, 151]], [245, [152, 103, 208]], [284, [32, 26, 96]]]
  function gradient(y) {
    const i = bands.findIndex(([h]) => h > y)
    const [h, a] = bands[i - 1]
    const [end, b] = bands[i]
    return mix(a, b, (y - h) / (end - h))
  }
  const light = x => Math.exp(-((x - 447) ** 2) / 44500)
  for (let y = 0; y < height; y++) {
    const row = gradient(y)
    for (let x = 0; x < width; x++) {
      const intensity = clamp(light(x) + (y - 135) / 160 + 0.08)
      dot(x, y, mix([9, 10, 21], row, intensity))
    }
  }
  for (let n = 0; n < 510; n++) {
    const x = Math.floor(rand() * width), y = Math.floor(10 + rand() * 180)
    const a = (0.1 + rand() ** 3 * 0.82) * (0.35 + light(x) * 0.65)
    const c = rand() > 0.7 ? [193, 168, 255] : [255, 248, 252]
    dot(x, y, c, a)
    if (a > 0.78) for (const i of [-1, 1]) {
      dot(x + i, y, c, 0.4)
      dot(x, y + i, c, 0.6)
    }
  }
  for (const [x, y, length] of [[337, 81, 27], [511, 58, 19], [558, 114, 10], [285, 159, 12]]) {
    for (let i = 0; i < length; i++) {
      const j = Math.floor(i * 0.58)
      dot(x + i, y - j, [212, 200, 255], (1 - i / length) ** 2 * 0.85)
      dot(x + i, y - j + 1, [156, 137, 255], (1 - i / length) * 0.2)
    }
  }

  // Cloud banks with broken bases and illuminated stepped rims.
  function cloud(cx, cy, w, h, power) {
    const puffs = Array.from({ length: 16 }, () => {
      const x = rand() * 2 - 1
      return { x, w: 0.07 + rand() * 0.26, h: (0.3 + rand() * 0.7) * (1 - Math.abs(x) ** 2) }
    })
    for (let u = -w; u <= w; u++) {
      const x = cx + u
      const size = Math.max(...puffs.map(p => p.h * Math.sqrt(Math.max(0, 1 - ((u / w - p.x) / p.w) ** 2))))
      const top = Math.round(size * h)
      for (let y = 0; y < top; y++) {
        if (y < 2 && Math.sin(x * 0.3 + y * 5) > 0.6) continue
        const line = top - y < 2 ? [165, 129, 242] : [102, 81, 185]
        dot(x, cy - y, line, power * (0.4 + size * 0.6))
      }
    }
    for (let n = 0; n < 12; n++) {
      const x = cx + (rand() * 2 - 1) * w, y = cy + 2 + rand() * 7
      for (let i = 0; i < rand() * 32; i++) dot(x + i, y, [195, 136, 239], power * 0.55)
    }
  }
  cloud(550, 123, 86, 26, 0.44)
  cloud(342, 148, 54, 12, 0.23)
  cloud(280, 181, 57, 23, 0.19)
  cloud(501, 160, 80, 18, 0.32)
  cloud(555, 178, 61, 31, 0.52)
  cloud(56, 189, 81, 29, 0.19)

  function ridge(points, jitter) {
    let noise = 0
    return Array.from({ length: width }, (_, x) => {
      const i = points.findIndex(p => p[0] > x)
      const [a, b] = points[i - 1], [c, d] = points[i]
      noise = noise * 0.84 + (rand() - 0.5) * jitter
      return Math.round(b + (d - b) * (x - a) / (c - a) + noise)
    })
  }
  function mountain(points, face, sun, depth) {
    const edge = ridge(points, 3)
    for (let x = 0; x < width; x++) {
      const c = mix([18, 19, 45], face, 0.25 + 0.75 * light(x))
      for (let y = edge[x]; y < height; y++) {
        const diff = y - edge[x]
        const slope = edge[Math.max(0, x - 4)] - edge[x]
        const shade = clamp((slope * 1.5 + 1) / 7) * clamp(1 - diff / depth)
        dot(x, y, mix(c, sun, shade * light(x) * (rand() * 0.3 + 0.63)))
      }
    }
  }
  mountain([[0, 165], [76, 212], [170, 223], [244, 189], [270, 200], [314, 171], [340, 191],
    [369, 169], [429, 213], [467, 187], [478, 191], [530, 144], [576, 175]], [79, 62, 154], [202, 152, 249], 18)
  mountain([[0, 206], [175, 246], [252, 216], [300, 194], [332, 208], [354, 189], [446, 235],
    [505, 190], [519, 193], [556, 167], [576, 169]], [53, 46, 117], [141, 103, 208], 21)

  function pine(x, y, h, c) {
    const lean = rand() * 0.16 - 0.08
    for (let i = 0; i < h; i++) {
      const mid = Math.round(x + lean * i)
      const row = y - h + i
      const t = i / h
      const radius = Math.floor(h * (0.023 + t * 0.26) * (0.47 + ((t * 5) % 1) * 0.76) * (0.82 + rand() * 0.36))
      dot(mid, row, c)
      if (t > 0.93) continue
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) > radius * 0.67 && rand() < 0.17) continue
        dot(mid + dx, row + Math.floor(Math.abs(dx) * 0.65), c)
        if (h > 22) dot(mid + dx, row + Math.floor(Math.abs(dx) * 0.65) + 1, c)
      }
    }
  }
  function forest(points, c, h, spread) {
    const line = ridge(points, 1.8)
    for (let x = 0; x < width; x++) {
      for (let y = line[x]; y < height; y++) dot(x, y, c)
      if (rand() < spread) pine(x, line[x] + 2, Math.floor(h * (0.2 + rand() ** 2 * 0.8)), c)
    }
  }
  forest([[0, 180], [110, 231], [233, 241], [295, 211], [320, 215], [360, 208],
    [448, 243], [513, 214], [576, 181]], [34, 31, 86], 12, 0.93)
  forest([[0, 190], [80, 222], [244, 252], [345, 226], [440, 256], [528, 219], [576, 202]],
    [20, 19, 53], 23, 0.74)
  forest([[0, 212], [42, 227], [127, 252], [366, 262], [480, 251], [552, 227], [576, 218]],
    [9, 10, 25], 34, 0.37)
  for (const [x, y, h] of [[1, 220, 86], [19, 230, 59], [37, 232, 31], [539, 236, 51],
    [554, 229, 72], [576, 222, 107]]) pine(x, y, h, [9, 10, 25])
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    dot(x, y, [9, 10, 20], clamp((y - 233) / 49))
    dot(x, y, [9, 10, 20], clamp((1 - light(x)) * 0.75) * clamp((240 - y) / 55))
  }
  return PNG.sync.write(sky)
}
