import { describe, expect, it } from 'vitest'
import {
  buildDiagnosticsFileName,
  createDiagnosticsBundle,
  diagnosticsExportSchema,
  redactDiagnosticText,
  truncateDiagnosticText,
  type DiagnosticsSnapshot,
} from '@shared/diagnostics'

const createSnapshot = (): DiagnosticsSnapshot => ({
  generatedAt: '2026-12-10T00:00:00.000Z',
  app: {
    name: 'Free MusicDock',
    version: '0.1.0',
    electron: '43.0.0',
    chrome: '140.0.0',
    node: '22.0.0',
    platform: 'darwin',
    arch: 'arm64',
    locale: 'zh-CN',
    packaged: true,
  },
  database: {
    ready: true,
    schemaVersion: 9,
    sizeBytes: 1024,
    integrity: 'ok',
    counts: { track: 3 },
    error: null,
  },
  sources: [],
  recentErrors: [],
  sync: { conflictCount: 0, recentConflicts: [] },
  crashReporting: { enabled: false, lastCrashAt: null, lastCrashId: null },
})

describe('diagnostics redaction', () => {
  it('移除用户主目录', () => {
    const text = redactDiagnosticText('/Users/alice/Data/free-musicdock.db failed', '/Users/alice')
    expect(text).not.toContain('alice')
    expect(text).toContain('<user-home>')
  })

  it('移除 token、密码与 URL 凭据', () => {
    const text = redactDiagnosticText(
      'token=abc123 password: hunter2 https://user:pass@example.com/dav Authorization: Bearer xyz',
    )
    expect(text).not.toContain('abc123')
    expect(text).not.toContain('hunter2')
    expect(text).not.toContain('user:pass')
    expect(text).not.toContain('Bearer xyz')
    expect(text).toContain('<redacted>')
  })

  it('移除邮箱地址', () => {
    expect(redactDiagnosticText('contact alice@example.com')).not.toContain('alice@example.com')
  })

  it('移除 JSON 日志中的 token 与密码', () => {
    const text = redactDiagnosticText('{"token":"abc123","nested":{"password":"p"}}')
    expect(text).not.toContain('abc123')
    expect(text).not.toContain('"p"')
    expect(text.match(/<redacted>/g)?.length).toBe(2)
  })
})

describe('diagnostics bundle', () => {
  it('导出包带版本与隐私说明，且不包含冲突双方原文', () => {
    const bundle = createDiagnosticsBundle({
      ...createSnapshot(),
      sync: {
        conflictCount: 1,
        recentConflicts: [
          { entity: 'track', entityId: 't1', detectedAt: 1, winnerHlc: 'a', loserHlc: 'b' },
        ],
      },
    })
    expect(bundle.bundleVersion).toBe(1)
    expect(bundle.privacy).toContain('token')
    const serialized = JSON.stringify(bundle)
    expect(serialized).not.toContain('local_value')
    expect(serialized).not.toContain('remote_value')
  })

  it('文件名包含版本与时间戳', () => {
    const name = buildDiagnosticsFileName('0.1.0', new Date(2026, 11, 10, 9, 8, 7))
    expect(name).toBe('free-musicdock-diagnostics-0.1.0-20261210-090807.json')
  })

  it('截断超长文本', () => {
    const text = truncateDiagnosticText('x'.repeat(600), 10)
    expect(text.length).toBe(11)
    expect(text.endsWith('…')).toBe(true)
  })
})

describe('diagnostics export schema', () => {
  it('接受合法的音源健康快照', () => {
    const parsed = diagnosticsExportSchema.safeParse({
      sources: [{
        providerId: 'kw',
        status: 'healthy',
        successRate: 0.98,
        p95LatencyMs: 120,
        consecutiveFailures: 0,
        lastErrorCode: null,
      }],
    })
    expect(parsed.success).toBe(true)
  })

  it('拒绝非法状态与越界成功率', () => {
    expect(diagnosticsExportSchema.safeParse({
      sources: [{ providerId: 'kw', status: 'unknown', successRate: 2, p95LatencyMs: -1, consecutiveFailures: -1, lastErrorCode: null }],
    }).success).toBe(false)
  })
})
