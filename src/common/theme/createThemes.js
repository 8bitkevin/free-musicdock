//! 更新默认主题配置后，需要执行 npm run build:theme 重新构建index.json

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createThemeColors } from './utils.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// 窗口控制按钮沿用系统红黄绿，四套主题通用
const controlBtns = {
  '--color-btn-hide': '#28c840',
  '--color-btn-min': '#febc2e',
  '--color-btn-close': '#ff5f57',
}

/*
 * 每套主题 = 一个场景（scene）+ 一个主色。
 * scene 是背景画布的光斑构图，坐标为窗口宽高比例，由渲染端渲染成图片：
 * - top/mid/bottom：画布自上而下的基色，上亮下暗，给出纵深
 * - blobs：手工摆放的大光斑 [cx, cy, rx, ry, 颜色, 强度]
 * - glow/warm：散景光点的冷色与暖色，warmShare 为暖色占比
 * - scheme 决定材质的推导方式：dark 下"白即光"，light 下"墨即重音"
 * 自定义主题没有 scene，由 deriveScene 按主色派生。
 */
const defaultThemes = [
  {
    id: 'purple',
    name: '紫气东来',
    isDark: true,
    isDarkFont: false,
    scene: {
      scheme: 'dark', seed: 7, bokeh: 26,
      top: '#5d42a8', mid: '#3a2872', bottom: '#1a1240',
      glow: '#d4c6ff', warm: '#f2ab80', warmShare: 0.26,
      blobs: [
        [0.0, -0.06, 0.36, 0.46, '#e8a07a', 0.15],
        [0.66, 0.04, 0.5, 0.5, '#8f6cf5', 0.36],
        [1.04, 0.5, 0.4, 0.56, '#6a48e0', 0.38],
        [-0.06, 0.46, 0.3, 0.3, '#b060f0', 0.2],
        [0.14, 1.0, 0.5, 0.34, '#c46cf2', 0.26],
        [0.92, 1.04, 0.42, 0.3, '#5d7cf5', 0.24],
      ],
    },
    config: {
      primary: 'rgb(124, 92, 226)',
      font: 'rgb(247, 244, 255)',
      '--color-app-background': 'transparent',
      '--color-main-background': 'transparent',
      '--color-nav-font': 'var(--color-primary)',
      '--background-image': 'none',
      '--background-image-position': 'center',
      '--background-image-size': 'cover',
      ...controlBtns,
      '--color-badge-primary': 'var(--color-primary)',
      '--color-badge-secondary': '#f0a850',
      '--color-badge-tertiary': '#c46cf2',
    },
  },
  {
    id: 'black',
    name: '暗夜流光',
    isDark: true,
    isDarkFont: false,
    scene: {
      scheme: 'dark', seed: 23, bokeh: 24,
      top: '#232a40', mid: '#151a2c', bottom: '#0a0c15',
      glow: '#a9bcff', warm: '#f0b070', warmShare: 0.16,
      blobs: [
        [0.0, -0.06, 0.34, 0.44, '#e8a04a', 0.09],
        [0.66, 0.04, 0.5, 0.5, '#2f5fe0', 0.34],
        [1.04, 0.5, 0.4, 0.56, '#12a594', 0.3],
        [-0.06, 0.46, 0.3, 0.3, '#4a5fd8', 0.2],
        [0.14, 1.0, 0.5, 0.34, '#5d6cf5', 0.26],
        [0.92, 1.04, 0.42, 0.3, '#1cc8b0', 0.2],
      ],
    },
    config: {
      primary: 'rgb(109, 140, 255)',
      font: 'rgb(240, 243, 252)',
      '--color-app-background': 'transparent',
      '--color-main-background': 'transparent',
      '--color-nav-font': 'var(--color-primary)',
      '--background-image': 'none',
      '--background-image-position': 'center',
      '--background-image-size': 'cover',
      ...controlBtns,
      '--color-badge-primary': 'var(--color-primary)',
      '--color-badge-secondary': '#f0b070',
      '--color-badge-tertiary': '#1cc8b0',
    },
  },
  {
    id: 'green',
    name: '绿意盎然',
    isDark: false,
    isDarkFont: false,
    scene: {
      scheme: 'light', seed: 41, bokeh: 30,
      top: '#eef8f3', mid: '#d3eee3', bottom: '#b2dacd',
      glow: '#ffffff', warm: '#fff0a8', warmShare: 0.3,
      blobs: [
        [0.0, -0.06, 0.36, 0.46, '#f5e684', 0.34],
        [0.66, 0.04, 0.5, 0.5, '#4fd1a5', 0.5],
        [1.04, 0.5, 0.4, 0.56, '#4cc0ec', 0.46],
        [-0.06, 0.46, 0.3, 0.3, '#7fe3c4', 0.34],
        [0.14, 1.0, 0.5, 0.34, '#1fb58c', 0.4],
        [0.92, 1.04, 0.42, 0.3, '#6fd3f2', 0.34],
      ],
    },
    config: {
      primary: 'rgb(14, 159, 120)',
      font: 'rgb(15, 35, 28)',
      '--color-app-background': 'transparent',
      '--color-main-background': 'transparent',
      '--color-nav-font': 'var(--color-primary)',
      '--background-image': 'none',
      '--background-image-position': 'center',
      '--background-image-size': 'cover',
      ...controlBtns,
      '--color-badge-primary': 'var(--color-primary)',
      '--color-badge-secondary': '#e09a1a',
      '--color-badge-tertiary': '#2aa9d6',
    },
  },
  {
    id: 'orange',
    name: '橙黄橘绿',
    isDark: false,
    isDarkFont: false,
    scene: {
      scheme: 'light', seed: 65, bokeh: 30,
      top: '#fdf4ec', mid: '#fbe2d4', bottom: '#f5c9b4',
      glow: '#ffffff', warm: '#ffe6a0', warmShare: 0.4,
      blobs: [
        [0.0, -0.06, 0.36, 0.46, '#ffd76b', 0.42],
        [0.66, 0.04, 0.5, 0.5, '#ff9e6b', 0.5],
        [1.04, 0.5, 0.4, 0.56, '#f4709f', 0.4],
        [-0.06, 0.46, 0.3, 0.3, '#ffb98a', 0.36],
        [0.14, 1.0, 0.5, 0.34, '#ff7a59', 0.4],
        [0.92, 1.04, 0.42, 0.3, '#ffc06e', 0.36],
      ],
    },
    config: {
      primary: 'rgb(224, 90, 43)',
      font: 'rgb(43, 23, 15)',
      '--color-app-background': 'transparent',
      '--color-main-background': 'transparent',
      '--color-nav-font': 'var(--color-primary)',
      '--background-image': 'none',
      '--background-image-position': 'center',
      '--background-image-size': 'cover',
      ...controlBtns,
      '--color-badge-primary': 'var(--color-primary)',
      '--color-badge-secondary': '#e0a016',
      '--color-badge-tertiary': '#e8558c',
    },
  },
  {
    // 浅色透明玻璃：淡蓝天空铺底，白云与水面光斑给玻璃可折射的细部，
    // 主色取截图里那种柔和的天青蓝，材质走 light scheme 的白磨砂
    id: 'glass',
    name: '晴空琉璃',
    isDark: false,
    isDarkFont: false,
    scene: {
      scheme: 'light', seed: 87, bokeh: 26,
      top: '#e3f1fc', mid: '#c8e3f8', bottom: '#98c4ea',
      glow: '#ffffff', warm: '#ffd9e8', warmShare: 0.14,
      blobs: [
        [0.16, -0.08, 0.44, 0.34, '#ffffff', 0.62],
        [0.78, 0.0, 0.42, 0.3, '#ffffff', 0.52],
        [0.02, 0.3, 0.28, 0.34, '#ffffff', 0.42],
        [1.04, 0.36, 0.26, 0.4, '#ffdcec', 0.26],
        [0.3, 1.02, 0.52, 0.3, '#8ab9ec', 0.42],
        [0.88, 1.04, 0.46, 0.28, '#7db4ec', 0.4],
      ],
    },
    config: {
      primary: 'rgb(56, 136, 222)',
      font: 'rgb(14, 34, 58)',
      '--color-app-background': 'transparent',
      '--color-main-background': 'transparent',
      '--color-nav-font': 'var(--color-primary)',
      '--background-image': 'none',
      '--background-image-position': 'center',
      '--background-image-size': 'cover',
      ...controlBtns,
      '--color-badge-primary': 'var(--color-primary)',
      '--color-badge-secondary': '#e8a02e',
      '--color-badge-tertiary': '#9a6cf2',
    },
  },
]

const themes = defaultThemes.map(({ config: { primary, font, ...extInfo }, scene, ...themeInfo }) => {
  return {
    ...themeInfo,
    isCustom: false,
    config: {
      themeColors: createThemeColors(primary, font, themeInfo.isDark),
      extInfo,
      scene,
    },
  }
})

fs.writeFileSync(path.join(__dirname, 'index.json'), JSON.stringify(themes, null, 2))
