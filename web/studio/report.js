// Produce an inert offline document with text nodes and host-rendered PNGs.
// Never export an app's markup, scripts or source code.
export function offlineReport(versions, frames, flow, verification, conclusion, repo) {
  const report = document.implementation.createHTMLDocument('GhostBranch · Comparison')
  report.documentElement.lang = 'en'
  const { head, body } = report
  function add(parent, tag, content) {
    const el = report.createElement(tag)
    if (content != null) el.textContent = content
    parent.append(el)
    return el
  }
  const charset = add(head, 'meta')
  charset.setAttribute('charset', 'utf-8')
  head.prepend(charset)
  const policy = add(head, 'meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
  const viewport = add(head, 'meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width,initial-scale=1'
  // Only the downloaded document needs inline CSS. Don't attach styles to
  // the live page or to a document that inherits its restrictive policy.
  const stylesheet = `<style>
    body{background:#090a14;color:#f6f6fd;font:16px/1.6 system-ui;max-width:1120px;margin:4% auto;padding:0 4%;overflow-wrap:anywhere}
    h1,h2{line-height:1.15;letter-spacing:-.04em}strong{color:#c2adff}
    nav{margin:1.5em 0}ol{padding-left:1.6em}a{color:#c7baff;text-underline-offset:.2em}
    section{padding:1.5em 0;border-top:1px solid #45445e;break-inside:avoid;scroll-margin-top:1em}
    section:target{border-color:#c7baff}
    article{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1em}
    pre{white-space:pre-wrap;overflow-wrap:anywhere}
    img{width:100%;display:block;margin-top:1em}details{margin-top:1em}summary{cursor:pointer;color:#cebdfd}
    @media(max-width:650px){article{grid-template-columns:1fr}}
    @media print{body,strong{background:white;color:black}nav,a{display:none}}
  </style>`
  add(body, 'strong', repo ? 'GhostBranch / Full-stack studio · ' + repo : 'GhostBranch / Browser studio')
  add(body, 'h1', versions[0].name + ' → ' + versions.at(-1).name)
  if (repo) add(body, 'p', versions.map(v => v.commit).join(' → '))
  add(body, 'p', 'DOM-based comparison · ' + flow.viewport.width + ' × ' + flow.viewport.height + ' · ' + new Date().toISOString())
  if (verification.length) {
    add(body, 'h2', conclusion)
    const list = add(body, 'ol')
    for (const item of verification) add(list, 'li', [item.commit || item.name, item.status, item.actual].filter(Boolean).join(' · '))
  }
  const navigation = add(body, 'nav')
  navigation.id = 'journey'
  navigation.setAttribute('aria-label', 'Journey steps')
  add(navigation, 'h2', 'Journey')
  const steps = add(navigation, 'ol')
  for (const [i, frame] of frames.entries()) {
    const step = flow.steps[i]
    const section = add(body, 'section')
    section.id = 'step-' + (i + 1)
    const link = add(add(steps, 'li'), 'a', (step.title || step.action) + ' · ' + frame.status)
    link.setAttribute('href', '#' + section.id)
    add(section, 'strong', frame.status + (frame.images ? ' · ' + frame.percent.toFixed(2) + '% changed' : ' · Image unavailable'))
    add(section, 'h2', (i + 1) + '. ' + (step.title || step.action))
    if (step.action === 'expectText') add(section, 'p', 'Expected “' + step.value + '”')
    const pair = add(section, 'article')
    for (const [j, side] of [frame.baseline, frame.candidate].entries()) {
      const piece = add(pair, 'div')
      const label = j ? 'Candidate' : 'Baseline'
      add(piece, 'b', label + ' · ' + side.status)
      if (side.actual !== undefined) add(piece, 'div', 'Observed “' + side.actual + '”')
      add(piece, 'div', side.calls.length + ' requests · ' + side.errors + ' page errors')
      if (frame.images) {
        const img = add(piece, 'img')
        img.alt = label + ' preview'
        img.src = frame.images[j]
      }
      if (repo) add(piece, 'p', 'Page HTTP ' + (side.pageStatus || 'unknown'))
      for (const call of side.calls) add(piece, 'div', call)
      if (repo) {
        if (side.response) {
          add(piece, 'h3', 'API · HTTP ' + side.response.status)
          add(piece, 'pre', side.response.body)
        }
        add(piece, 'h3', 'Rendered text')
        add(piece, 'pre', side.text)
      }
    }
    if (frame.images) {
      const details = add(section, 'details')
      add(details, 'summary', 'Pixel difference')
      const diff = add(details, 'img')
      diff.alt = 'Changed pixels in pink'
      diff.src = frame.images[2]
    }
    add(section, 'a', 'Back to journey').setAttribute('href', '#journey')
  }
  const html = report.documentElement.outerHTML.replace('</head>', stylesheet + '</head>')
  return new Blob(['<!doctype html>', html], { type: 'text/html;charset=utf-8' })
}
