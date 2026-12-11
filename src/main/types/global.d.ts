

// // declare module NodeJS {
// //   interface Global {
// //     isDev: boolean
// //     envParams: FMD.EnvParams
// //     staticPath: string
// //     fmd: Fmd
// //   }
// // }

declare const webpackStaticPath: string
declare const webpackUserApiPath: string

declare module '*?nodeWorker' {
  import type { Worker, WorkerOptions } from 'node:worker_threads'
  const createWorker: (options?: WorkerOptions) => Worker
  export default createWorker
}

