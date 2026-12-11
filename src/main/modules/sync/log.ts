import { log as writeLog } from '@common/utils/node'

export default {
  r_info(...params: unknown[]) {
    writeLog.info(...params)
  },
  r_warn(...params: unknown[]) {
    writeLog.warn(...params)
  },
  r_error(...params: unknown[]) {
    writeLog.error(...params)
  },
  info(...params: unknown[]) {
    // if (global.fmd.isEnableSyncLog) writeLog.info(...params)
    writeLog.info(...params)
  },
  warn(...params: unknown[]) {
    // if (global.fmd.isEnableSyncLog) writeLog.warn(...params)
    console.warn(...params)
  },
  error(...params: unknown[]) {
    // if (global.fmd.isEnableSyncLog) writeLog.error(...params)
    console.warn(...params)
  },
}
