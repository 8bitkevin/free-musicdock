import * as Comlink from 'comlink'


export const exposeWorker = (obj: object) => {
  Comlink.expose(obj)
}
