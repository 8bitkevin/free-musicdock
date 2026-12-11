import { expect, test } from './helpers'

test('主进程通过授权 IPC 启动并访问动态端口取流服务', async({ launched }) => {
  const result = await launched.page.evaluate(async() => {
    return await window.fmd.localApi.request({ op: 'health' }).promise
  })
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(result.error.message)
  const body = JSON.parse(result.response.body) as {
    ok?: boolean
    instance?: string
    port?: number
    token?: string
  }
  expect(body.ok).toBe(true)
  expect(body.instance).toBeTruthy()
  expect(body.port).toBeGreaterThan(0)
  expect(body.token).toBeUndefined()
})
