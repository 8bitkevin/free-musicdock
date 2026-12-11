import { expect, test } from './helpers'

interface IpcBridge {
  ipc: {
    invoke: (channel: string, params?: unknown) => Promise<unknown>
  }
}

test.describe('typed ipc contract', () => {
  test('未知 channel 与非法 payload 被拒绝', async({ launched }) => {
    const outcome = await launched.page.evaluate(async() => {
      const ipc = (window as unknown as { fmd: IpcBridge }).fmd.ipc
      const errors: string[] = []

      try {
        await ipc.invoke('not_a_registered_channel', null)
      } catch (err) {
        errors.push(String(err))
      }

      try {
        await ipc.invoke('winMain_get_data', 'not-a-data-key')
      } catch (err) {
        errors.push(String(err))
      }

      await ipc.invoke('winMain_get_data', 'lastStartInfo')
      return { errors }
    })

    expect(outcome.errors).toHaveLength(2)
    expect(outcome.errors[0]).toContain('Blocked IPC channel')
    expect(outcome.errors[1]).toContain('Invalid payload')
  })
})
