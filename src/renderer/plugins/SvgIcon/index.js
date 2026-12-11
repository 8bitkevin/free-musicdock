import SvgIcon from './SvgIcon.vue'

const svgModules = import.meta.glob('../../assets/svgs/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
})

const buildSymbol = (name, raw) => {
  const match = raw.match(/<svg([^>]*)>([\s\S]*)<\/svg>/)
  if (!match) return ''
  const attrs = match[1]
  const content = match[2]
  const width = /(?:^|\s)width="([\d.]+)/.exec(attrs)?.[1] ?? '24'
  const height = /(?:^|\s)height="([\d.]+)/.exec(attrs)?.[1] ?? '24'
  const viewBox = /viewBox="([^"]+)"/.exec(attrs)?.[1] ?? `0 0 ${width} ${height}`
  const rest = attrs.replace(/\s(?:xmlns(?::[\w-]+)?|width|height|viewBox)="[^"]*"/g, '').trim()
  return `<symbol id="icon-${name}" viewBox="${viewBox}"${rest ? ' ' + rest : ''}>${content}</symbol>`
}

const sprite = document.createElement('div')
sprite.setAttribute('aria-hidden', 'true')
sprite.style.display = 'none'
sprite.innerHTML = Object.entries(svgModules).map(([file, raw]) => {
  const name = file.slice(file.lastIndexOf('/') + 1).replace(/\.svg$/, '')
  return buildSymbol(name, raw)
}).join('')
document.body.insertBefore(sprite, document.body.firstChild)

export default app => {
  app.component('SvgIcon', SvgIcon)
}
