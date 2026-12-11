import { type workerMainTypes } from '@renderer/worker/main/index'


declare global {
  namespace FMD {
    type WorkerMainTypes = workerMainTypes
  }
}
