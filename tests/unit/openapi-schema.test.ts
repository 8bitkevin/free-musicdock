import { describe, expect, it } from 'vitest'
import schema from '../../docs/open-api.json'
import { getRequiredScope } from '@main/modules/openApi/auth'

describe('OpenAPI schema', () => {
  it('路径与实现的 scope 一致', () => {
    const paths = Object.entries(schema.paths)
    expect(paths.length).toBeGreaterThan(0)

    for (const [path, operations] of paths) {
      for (const [method, operation] of Object.entries(operations as Record<string, unknown>)) {
        expect(['get', 'post']).toContain(method)
        const expected = method === 'get' ? 'read' : 'control'
        expect(getRequiredScope(path), `${method.toUpperCase()} ${path}`).toBe(expected)
        expect(operation).toHaveProperty('responses')
      }
    }
  })

  it('规范路径使用 /v1 前缀', () => {
    for (const path of Object.keys(schema.paths)) {
      expect(path.startsWith('/v1/')).toBe(true)
    }
  })
})
