// 渲染层全局错误捕获：不依赖 Node 的 process。

const ignoreErrorMessage = [
  'Possible side-effect in debug-evaluate',
  'Unexpected end of input',
]

window.addEventListener('error', event => {
  const message = event.error instanceof Error ? event.error.message : event.message
  if (ignoreErrorMessage.includes(message)) return
  console.error('An uncaught error occurred!')
  console.error(event.error ?? event.message)
})

window.addEventListener('unhandledrejection', event => {
  console.error('Unhandled Rejection at: Promise ', event.promise)
  console.error(' reason: ', event.reason)
})
