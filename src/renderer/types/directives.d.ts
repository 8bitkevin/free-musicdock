import type { Directive } from 'vue'
import type { LensOptions } from '@renderer/core/ui/lens'

// 全局指令 v-lens 的模板类型（实现见 core/ui/lens.ts，在 main.ts 注册）
declare module 'vue' {
  export interface GlobalDirectives {
    vLens: Directive<HTMLElement, LensOptions | false | undefined>
  }
}
