<template>
  <button
    v-lens="lens"
    :type="type"
    :class="classes"
    :disabled="isDisabled"
    :aria-busy="loading ? 'true' : undefined"
    :aria-label="ariaLabel"
    @click="emit('click', $event)"
  >
    <span v-if="loading" class="glass-button__spinner" aria-hidden="true" />
    <span class="glass-button__content" :class="{ 'glass-button__content--loading': loading }">
      <slot />
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  variant?: 'regular' | 'primary' | 'destructive' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  iconOnly?: boolean
  loading?: boolean
  disabled?: boolean
  block?: boolean
  type?: 'button' | 'submit' | 'reset'
  ariaLabel?: string
}>(), {
  variant: 'regular',
  size: 'md',
  iconOnly: false,
  loading: false,
  disabled: false,
  block: false,
  type: 'button',
  ariaLabel: undefined,
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

const isDisabled = computed(() => props.disabled || props.loading)

// 只有 regular 是玻璃：小控件用窄折射带。实色与 ghost 变体不挂透镜。
const isGlass = computed(() => props.variant == 'regular')
const lens = computed(() => isGlass.value ? { bevel: 8, blur: 12 } : false)

const classes = computed(() => [
  'fmd-glass',
  isGlass.value ? 'fmd-glass--interactive' : '',
  'glass-button',
  `glass-button--${props.variant}`,
  `glass-button--${props.size}`,
  props.iconOnly ? 'glass-button--icon' : '',
  props.block ? 'glass-button--block' : '',
])
</script>

<style scoped>
.glass-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 0;
  border-radius: var(--fmd-radius-sm);
  color: var(--fmd-foreground);
  font: inherit;
  font-weight: 500;
  line-height: 1;
}

.glass-button:focus-visible {
  outline: 2px solid var(--fmd-accent);
  outline-offset: 2px;
}

.glass-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.glass-button--sm {
  height: var(--fmd-control-sm);
  padding: 0 10px;
  font-size: 12px;
}

.glass-button--md {
  height: var(--fmd-control-md);
  padding: 0 14px;
  font-size: 13px;
}

.glass-button--lg {
  height: var(--fmd-control-lg);
  padding: 0 18px;
  font-size: 15px;
}

.glass-button--icon {
  width: var(--fmd-control-md);
  padding: 0;
}

.glass-button--icon.glass-button--sm {
  width: var(--fmd-control-sm);
}

.glass-button--icon.glass-button--lg {
  width: var(--fmd-control-lg);
}

.glass-button--block {
  width: 100%;
}

/* 实色变体：主色渐变，亮顶边与主题色辉光 */
.glass-button--primary,
.glass-button--destructive {
  background: var(--fmd-accent-grad);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  color: #fff;
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.34),
    inset 0 -1px 0 rgb(0 0 0 / 0.16),
    0 1px 2px var(--fmd-shadow-near),
    0 10px 26px -8px var(--fmd-glow);
}

.glass-button--destructive {
  background: linear-gradient(160deg, color-mix(in srgb, var(--fmd-destructive) 78%, #fff), var(--fmd-destructive) 72%, color-mix(in srgb, var(--fmd-destructive) 84%, #000));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.34),
    inset 0 -1px 0 rgb(0 0 0 / 0.16),
    0 1px 2px var(--fmd-shadow-near),
    0 10px 26px -8px color-mix(in srgb, var(--fmd-destructive) 40%, transparent);
}

.glass-button--ghost {
  background: transparent;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
}

/* ghost 不带镜圈，悬停才浮出一块底 */
.glass-button--ghost::before,
.glass-button--ghost::after {
  content: none;
}

.glass-button--ghost:hover {
  background: var(--fmd-selection);
}

/* 内联 <use> 图标跟随文字色，否则是默认的纯黑（图标来自插槽，需要 :deep） */
.glass-button :deep(svg) {
  fill: currentColor;
}

/* 无显式 class 的槽位图标由组件统一给尺寸，避免百分比属性塌缩为 0。 */
.glass-button__content :deep(svg:not([class])) {
  width: 16px;
  height: 16px;
}

.glass-button--sm .glass-button__content :deep(svg:not([class])) {
  width: 14px;
  height: 14px;
}

.glass-button--lg .glass-button__content :deep(svg:not([class])) {
  width: 18px;
  height: 18px;
}

.glass-button__content {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.glass-button__content--loading {
  opacity: 0.6;
}

.glass-button__spinner {
  width: 13px;
  height: 13px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: fmd-button-spin 700ms linear infinite;
}

@keyframes fmd-button-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .glass-button__spinner {
    animation: none;
  }
}
</style>
