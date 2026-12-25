const paths = {
  monitor: 'M3 4h18v13H3zM8 21h8m-4-4v4',
  layers: 'm12 3 10 5-10 5L2 8zm-10 9 10 5 10-5M2 16l10 5 10-5',
  book: 'M12 6C9 4 6 4 2 4v15q6-1 10 1 4-2 10-1V4q-6 0-10 2v14',
  image: 'M3 3h18v18H3zM3 17l5-5 4 4 4-6 5 7M8 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  swap: 'M3 7h17l-4-4m5 14H4l4 4',
  replay: 'M3 5v6h6M3 11a9 9 0 1 1 2 8',
  enter: 'M20 5v10H4m5-5-5 5 5 5',
  shield: 'M12 2Q7 5 3 5v5q0 8 9 12 9-4 9-12V5q-4 0-9-3ZM8 12l3 3 5-6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  arrowDown: 'M12 4v16m-7-7 7 7 7-7',
  play: 'M6 4L20 12L6 20Z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  right: 'M4 12h16m-7-7 7 7-7 7',
  prev: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  up: 'M5 19 19 5M6 5h13v13',
  term: 'm4 6 6 6-6 6m9 0h7',
  menu: 'M3 7h18M3 17h18',
  copy: 'M9 9h12v12H9zM15 5V3H3v12h2',
  check: 'm4 12 5 5L20 6',
  close: 'M6 6l12 12M6 18 18 6',
  checkCircle: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7.5 12l3 3 6-6',
  errorCircle: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9l6 6m0-6-6 6',
  branch: 'M6 3v12m0 1a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM18 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 6c0 8-12 3-12 8',
  split: 'M2 5h8v14H2zM14 5h8v14h-8z',
  wipe: 'M12 2v20m4-17h5v14h-5M8 5H3v14h5',
  diff: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  record: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-2 6 6 6',
  file: 'M6 2h8l5 5v15H5V2zm8 0v6h5m-9 4-2 3 2 3m4-6 2 3-2 3',
  download: 'M12 3v13m-6-6 6 6 6-6M4 17v4h16v-4',
  git: 'M2 12h5m10 0h5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
  github: 'M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.11.79-.25.79-.56v-2.16c-3.23.71-3.91-1.36-3.91-1.36-.53-1.35-1.29-1.71-1.29-1.71-1.06-.72.08-.7.08-.7 1.16.08 1.78 1.2 1.78 1.2 1.03 1.77 2.71 1.26 3.37.97.1-.75.4-1.26.74-1.55-2.58-.3-5.3-1.3-5.3-5.74 0-1.27.45-2.3 1.2-3.12-.12-.3-.52-1.48.12-3.08 0 0 .98-.31 3.2 1.19a11.08 11.08 0 0 1 5.82 0c2.22-1.5 3.2-1.19 3.2-1.19.64 1.6.24 2.78.12 3.08.74.82 1.2 1.85 1.2 3.12 0 4.46-2.72 5.44-5.31 5.73.42.36.79 1.07.79 2.16v3.16c0 .32.21.68.8.56A11.6 11.6 0 0 0 12 .7Z'
}

export function icons(html) {
  return html.replace(/\{\{icon:(\w+)\}\}/g, (_, name) => {
    if (!paths[name]) throw Error(name)
    const style = ['play', 'pause', 'github'].includes(name) ? 'fill="currentColor"' :
      'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'
    return `<svg class="i i-${name}" aria-hidden="true" viewBox="0 0 24 24" ${style}><path d="${paths[name]}"/></svg>`
  })
}
