import path from 'node:path'
import * as Comlink from 'comlink'
import type { Worker } from 'node:worker_threads'
import nodeEndpoint from 'comlink/dist/esm/node-adapter'
import createWorker from '../dbService?nodeWorker'

export type DBSeriveTypes = Comlink.Remote<FMD.WorkerDBSeriveListTypes>

export const createDBServiceWorker = () => {
  const worker: Worker = createWorker({
    workerData: {
      nativeBinding: path.join(__dirname, '../node_modules/better-sqlite3/build/Release/better_sqlite3.node'),
    },
  })
  return Comlink.wrap<FMD.WorkerDBSeriveListTypes>(nodeEndpoint(worker))
}

