import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import tables, { DB_VERSION } from '../../src/main/worker/dbService/tables'
import { cleanupUserDataDir, dismissEmptyDeviceTip, expect, launchApp, readSqliteSetting, test } from './helpers'

const createLegacyUserData = (userDataDir: string, databasePath: string): string => {
  const dataDir = path.join(userDataDir, 'Data')
  mkdirSync(dataDir, { recursive: true })

  const db = new Database(databasePath)
  try {
    for (const sql of tables.values()) db.exec(sql)
    db.prepare('INSERT INTO db_info (field_name, field_value) VALUES (?, ?)').run('version', DB_VERSION)
    db.prepare('INSERT INTO my_list (id, name, position) VALUES (?, ?, ?)').run('u1', 'Migrated List', 0)
    db.prepare('INSERT INTO my_list_music_info (id, listId, name, singer, source, interval, meta) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('kw_9', 'u1', 'Old Song', 'Old Artist', 'kw', '02:00', JSON.stringify({ albumName: 'Old Album' }))
    db.prepare('INSERT INTO my_list_music_info_order (listId, musicInfoId, "order") VALUES (?, ?, ?)').run('u1', 'kw_9', 0)
  } finally {
    db.close()
  }

  const settingsPath = path.join(dataDir, 'config_v2.json')
  writeFileSync(settingsPath, JSON.stringify({
    version: '2.1.0',
    setting: {
      version: '2.1.0',
      'common.isAgreePact': true,
      'common.langId': 'zh-cn',
      'common.showChangeLog': false,
      'common.tryAutoUpdate': false,
    },
  }, null, 2))
  return settingsPath
}

test.describe('v2 自动迁移', () => {
  test('启动时备份并导入旧库与 JSON 设置', async() => {
    const userDataDir = mkdtempSync(path.join(tmpdir(), 'fmd-migrate-e2e-'))
    const databasePath = path.join(userDataDir, 'Data', 'free-musicdock.db')
    createLegacyUserData(userDataDir, databasePath)

    const launched = await launchApp({ userDataDir, seedSettings: false })
    try {
      await dismissEmptyDeviceTip(launched.page)
      expect(readSqliteSetting(databasePath, 'common.langId')).toBe('zh-cn')

      const db = new Database(databasePath, { readonly: true, fileMustExist: true })
      try {
        expect((db.prepare('SELECT COUNT(*) AS count FROM track').get() as { count: number }).count).toBe(1)
        expect((db.prepare("SELECT COUNT(*) AS count FROM playlist WHERE kind = 'user'").get() as { count: number }).count).toBe(1)
        expect((db.prepare("SELECT COUNT(*) AS count FROM playlist WHERE kind = 'system'").get() as { count: number }).count).toBe(3)
        expect((db.prepare("SELECT name FROM playlist WHERE id = 'u1'").get() as { name: string }).name).toBe('Migrated List')
        expect((db.prepare('SELECT COUNT(*) AS count FROM playlist_item').get() as { count: number }).count).toBe(1)
        expect((db.prepare('SELECT title FROM track WHERE id = ?').get('kw_9') as { title: string }).title).toBe('Old Song')
        // v2 表保持不动，便于回滚
        expect((db.prepare('SELECT COUNT(*) AS count FROM my_list').get() as { count: number }).count).toBe(1)
      } finally {
        db.close()
      }

      const files = readdirSync(path.join(userDataDir, 'Data'))
      expect(files.some(name => name.startsWith('free-musicdock.db.v2.bak.'))).toBe(true)
    } finally {
      await launched.close()
      cleanupUserDataDir(userDataDir)
    }
  })
})
