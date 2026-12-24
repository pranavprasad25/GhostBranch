import { readFile } from 'node:fs/promises'
import { marked } from 'marked'

const read = async path => (await readFile(path, 'utf8')).replaceAll('\r\n', '\n')
function slice(markdown, start, end) {
  const i = markdown.indexOf(start)
  const j = end ? markdown.indexOf(end, i + start.length) : markdown.length
  if (i < 0 || j < 0) throw Error('Update the docs section for ' + start)
  return markdown.slice(i + start.length, j).trim()
}

export async function documentation() {
  const readme = await read('README.md')
  const flows = await read('docs/flows.md')
  const guide = await read('docs/investigations.md')
  const policy = await read('SECURITY.md')
  const chapters = [
    ['studio', 'Browser studio', slice(await read('docs/studio.md'), '# Browser studio')],
    ['fullstack', 'Full-stack Studio', slice(await read('docs/fullstack.md'), '# Full-stack Studio')],
    ['start', 'Quick start', slice(readme, '## Quick start', '## Find the breaking commit')
      .replace(/^!\[.+$/gm, '')],
    ['record', 'Record a journey', slice(flows, '## Record a starting point', '## Write or edit by hand')],
    ['flow', 'Flow reference', slice(flows, '## Write or edit by hand', '## Read a run')],
    ['compare', 'Compare versions', slice(readme, '## Compare your own app', '### Record a journey')
      + '\n\n' + slice(readme, '### Compare two running servers', '## Scope and privacy')
        .replace(/^Start each version/, '### Two running servers\n\nStart each version')],
    ['reports', 'Reading a report', slice(flows, '## Read a run', '## Troubleshooting')],
    ['hunt', 'Find a regression', slice(guide, '# Investigating a regression', '## Live mirroring')],
    ['mirror', 'Live mirroring', slice(guide, '## Live mirroring', '## Repeatability and deeper comparisons')],
    ['inspect', 'DOM, API and test data', slice(guide, '## Repeatability and deeper comparisons', '### Performance measurements')],
    ['bench', 'Performance', slice(guide, '### Performance measurements', '## Reviewed data imports')],
    ['imports', 'HAR and session imports', slice(guide, '## Reviewed data imports', '## Separate test backends')],
    ['compose', 'Docker Compose', slice(guide, '## Separate test backends with Docker Compose', '## Pull request reviews')],
    ['action', 'GitHub Actions', slice(guide, '## Pull request reviews and retention')],
    ['security', 'Security and privacy', slice(policy, '# GhostBranch security')],
    ['troubleshoot', 'Troubleshooting', slice(flows, '## Troubleshooting')]
  ]
  const links = {
    'studio.md': '#studio',
    'https://pranavprasad25.github.io/GhostBranch/fullstack/index.html': 'fullstack/index.html',
    'https://pranavprasad25.github.io/GhostBranch/studio.html': 'studio.html',
    'docs/flows.md': '#flow', 'flows.md': '#flow', 'investigations.md': '#hunt',
    'docs/investigations.md': '#hunt', 'investigations.md#repeatability-and-deeper-comparisons': '#inspect'
  }
  const article = ([id, title, md], i) => {
    const content = marked.parse(md)
      .replace(/href="([^"]+)"/g, (_, url) => {
        if (Object.hasOwn(links, url)) return `href="${links[url]}"`
        if (url.startsWith('https://')) return `href="${url}"`
        const link = url.replace(/^\.\.\//, '')
        return `href="{{repo}}/${link.endsWith('/') ? 'tree' : 'blob'}/main/${link}"`
      })
      .replaceAll('<table>', '<div class="table"><table>').replaceAll('</table>', '</table></div>')
      .replace(/<pre><code(?: class="language-(\w+)")?>/g, (_, lang) =>
        `<div class="terminal"><div class="toolbar">${lang || 'Example'}<button class="copy" data-copy>{{icon:copy}} Copy</button></div><pre><code>`)
      .replaceAll('</code></pre>', '</code></pre></div>')
    const next = chapters[i + 1]
    return `<article id="${id}" tabindex="-1"><div class="eyebrow">GhostBranch / Docs</div><h1>${title}</h1>${content}
      ${next ? `<a class="textlink" href="#${next[0]}">Next · ${next[1]} {{icon:right}}</a>` : ''}</article>`
  }
  const toc = chapters.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')
  return `<div class="wrap reference">
    <aside class="contents">
      <label>{{icon:search}}<input type="search" id="lookup" placeholder="Search docs" aria-label="Search documentation"></label>
      <button id="topics" aria-expanded="false" aria-controls="chapters">Browse topics {{icon:down}}</button>
      <div id="chapters">${toc}<span id="empty" hidden>No matching topics</span></div>
    </aside>
    <div class="manual">${chapters.map(article).join('\n')}</div>
  </div>`
}
