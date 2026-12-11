// Worker 内的 v3 仓储入口：复用 legacy 已打开的 better-sqlite3 连接。
// v3 表由 Main 在窗口创建前通过迁移 runner 建好；这里只做懒加载。

import { createKysely, createRepositories, type Repositories } from '@root/infrastructure/sqlite'
import { getDB } from './db'

let repositories: Repositories | null = null

export const getRepositories = (): Repositories => {
  repositories ??= createRepositories(createKysely(getDB()))
  return repositories
}

/** 仅用于单元测试注入临时数据库仓储。 */
export const setRepositoriesForTesting = (value: Repositories | null): void => {
  repositories = value
}
