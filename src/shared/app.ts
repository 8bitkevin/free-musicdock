// 运行时环境信息的共享契约：由 preload 注入，避免渲染层直接依赖 Node 的 process。

export interface FmdEnvApi {
  env: {
    platform: string
    arch: string
    appVersion: string
    isProd: boolean
  }
}
