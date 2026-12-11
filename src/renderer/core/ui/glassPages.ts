/**
 * 页面级玻璃迁移开关。
 * 默认启用已迁移页面；在 URL 加 `glassPages=off` 可整体回退到旧页面。
 */

const disabled = new URLSearchParams(window.location.search).get('glassPages') === 'off'
const migratedPages = new Set(['search'])

export const isGlassPageEnabled = (page: string): boolean => {
  return !disabled && migratedPages.has(page)
}
