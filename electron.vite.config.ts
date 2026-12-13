import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'
import electronRenderer from 'vite-plugin-electron-renderer'
import type { Plugin, ViteDevServer } from 'vite'
import { parseAppEnv } from './src/shared/env'

const repoRoot = process.cwd()
const srcDir = path.join(repoRoot, 'src')
const staticDir = path.join(srcDir, 'static')
const themeImagesDir = path.join(srcDir, 'common/theme/images')
const userApiHtml = path.join(srcDir, 'main/modules/userApi/renderer/user-api.html')
const distDir = path.join(repoRoot, 'dist')
const packageVersion = (JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as { version: string }).version

// 构建期注入提交信息，工作区不干净或非 git 环境时留空
const gitInfo = (() => {
  try {
    if (process.env.IS_CI && execSync('git status --porcelain', { cwd: repoRoot }).toString().trim()) {
      throw new Error('Working directory is not clean')
    }
    return {
      commitId: execSync('git log -1 --pretty=format:"%H"', { cwd: repoRoot }).toString().trim(),
      commitDate: execSync('git log -1 --pretty=format:"%ad" --date=iso-strict', { cwd: repoRoot }).toString().trim(),
    }
  } catch {
    return { commitId: '', commitDate: '' }
  }
})()

// 原生模块与 WebView 无法打包，运行时由 node_modules / Electron 提供
const nodeExternals = [
  'font-list',
  'better-sqlite3',
  'electron-font-manager',
  'bufferutil',
  'utf-8-validate',
]

const alias = {
  '@root': srcDir,
  '@main': path.join(srcDir, 'main'),
  // 目标架构目录：preload / shared / domain（当前按需逐步迁移）
  '@preload': path.join(srcDir, 'preload'),
  '@shared': path.join(srcDir, 'shared'),
  '@domain': path.join(srcDir, 'domain'),
  '@renderer': path.join(srcDir, 'renderer'),
  '@lyric': path.join(srcDir, 'renderer-lyric'),
  '@static': staticDir,
  '@common': path.join(srcDir, 'common'),
}

const mimeTypes: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

const themeImagePrefixes = ['/theme_images/', '/renderer/theme_images/', '/renderer-lyric/theme_images/']

const serveThemeImages = (server: ViteDevServer) => {
  server.middlewares.use((req, res, next) => {
    const prefix = themeImagePrefixes.find(p => req.url?.startsWith(p))
    if (!prefix) return next()
    const relative = decodeURIComponent(req.url!.slice(prefix.length).split('?')[0]!)
    const file = path.resolve(themeImagesDir, relative)
    if (!file.startsWith(themeImagesDir) || !fs.existsSync(file)) return next()
    res.setHeader('Content-Type', mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
    fs.createReadStream(file).pipe(res)
  })
}

const copyDir = (from: string, to: string) => {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.cpSync(from, to, { recursive: true })
}

// 复制 webpack 时代由 CopyWebpackPlugin 处理的静态资源
const staticAssetsPlugin = (): Plugin => ({
  name: 'fmd-static-assets',
  configureServer: serveThemeImages,
  closeBundle() {
    copyDir(staticDir, path.join(distDir, 'static'))
    copyDir(themeImagesDir, path.join(distDir, 'renderer/theme_images'))
    copyDir(themeImagesDir, path.join(distDir, 'renderer-lyric/theme_images'))
    fs.mkdirSync(path.join(distDir, 'userApi/renderer'), { recursive: true })
    fs.copyFileSync(userApiHtml, path.join(distDir, 'userApi/renderer/user-api.html'))
  },
})

export default defineConfig(({ command }) => {
  const isDev = command === 'serve'
  // 构建期统一校验环境变量，非法取值直接失败，避免带病产物
  const appEnv = parseAppEnv({
    NODE_ENV: isDev ? 'development' : 'production',
    ELECTRON_RENDERER_URL: process.env.ELECTRON_RENDERER_URL,
    ELECTRON_DISABLE_SECURITY_WARNINGS: process.env.ELECTRON_DISABLE_SECURITY_WARNINGS,
  })
  const nodeEnv = appEnv.name

  return {
    main: {
      resolve: { alias },
      define: {
        webpackStaticPath: JSON.stringify(staticDir),
        webpackUserApiPath: JSON.stringify(path.join(srcDir, 'main/modules/userApi')),
        'process.env.NODE_ENV': JSON.stringify(nodeEnv),
        __APP_VERSION__: JSON.stringify(packageVersion),
      },
      build: {
        outDir: distDir,
        emptyOutDir: false,
        externalizeDeps: false,
        rolldownOptions: {
          input: {
            main: path.join(srcDir, isDev ? 'main/index-dev.ts' : 'main/index.ts'),
          },
          external: nodeExternals,
          output: {
            format: 'cjs',
            entryFileNames: '[name].js',
          },
        },
      },
    },
    preload: {
      resolve: { alias },
      define: {
        'process.env.NODE_ENV': JSON.stringify(nodeEnv),
        __APP_VERSION__: JSON.stringify(packageVersion),
      },
      build: {
        outDir: distDir,
        emptyOutDir: false,
        externalizeDeps: false,
        rolldownOptions: {
          input: path.join(srcDir, 'preload/index.ts'),
          output: {
            format: 'cjs',
            entryFileNames: 'preload.js',
          },
        },
      },
    },
    renderer: {
      root: srcDir,
      define: {
        'process.env.NODE_ENV': JSON.stringify(nodeEnv),
        __APP_VERSION__: JSON.stringify(packageVersion),
        COMMIT_ID: JSON.stringify(gitInfo.commitId),
        COMMIT_DATE: JSON.stringify(gitInfo.commitDate),
        // buffer polyfill 依赖 global
        global: 'globalThis',
      },
      resolve: {
        alias: {
          // 渲染层用桌面适配层替换 Electron 工具（Main 仍使用原模块）
          '@common/utils/electron': path.join(srcDir, 'renderer/utils/desktop.ts'),
          ...alias,
          // 浏览器条件解析会落到 strtok3 的 core.js，缺少 music-metadata 需要的 fromFile
          strtok3: path.join(repoRoot, 'node_modules/strtok3/lib/index.js'),
          // sandbox 渲染层没有 Node 内置，使用独立别名绕过 electron-renderer 对 buffer 的外部化
          '@buffer-polyfill': path.join(repoRoot, 'node_modules/buffer/index.js'),
        },
      },
      plugins: [vue(), electronRenderer(), staticAssetsPlugin()],
      css: {
        postcss: path.join(repoRoot, 'postcss.config.js'),
        modules: {
          localsConvention: 'camelCase',
          generateScopedName: isDev
            ? '[path][name]__[local]--[hash:base64:5]'
            : '[hash:base64:5]',
        },
      },
      build: {
        outDir: distDir,
        emptyOutDir: false,
        assetsInlineLimit: (filePath, content) => filePath.endsWith('.js') ? false : content.length < 10000,
        rolldownOptions: {
          input: {
            index: 'renderer/index.html',
            lyric: 'renderer-lyric/index.html',
          },
        },
      },
    },
  }
})
