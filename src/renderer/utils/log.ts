// 渲染层日志出口：避免依赖 electron-log/node。

export const log = {
  error: (...args: unknown[]): void => {
    console.error(...args)
  },
}
