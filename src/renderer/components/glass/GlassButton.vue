<template>
  <button
    :type="type"
    :class="classes"
    :disabled="isDisabled"
    :aria-busy="loading ? 'true' : undefined"
    :aria-label="ariaLabel"
    @click="emit('click', $event)"
    @pointermove="updatePointer"
    @pointerleave="resetPointer"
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

const updatePointer = (event: PointerEvent) => {
  const target = event.currentTarget as HTMLElement
  const rect = target.getBoundingClientRect()
  target.style.setProperty('--fmd-pointer-x', `${event.clientX - rect.left}px`)
  target.style.setProperty('--fmd-pointer-y', `${event.clientY - rect.top}px`)
}

const resetPointer = (event: PointerEvent) => {
  const target = event.currentTarget as HTMLElement
  target.style.removeProperty('--fmd-pointer-x')
  target.style.removeProperty('--fmd-pointer-y')
}

const classes = computed(() => [
  'fmd-glass',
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
  cursor: pointer;
  transition:
    background-color 180ms var(--fmd-ease),
    filter 180ms var(--fmd-ease),
    transform 240ms var(--fmd-spring);
}

.glass-button:hover:not(:disabled) {
  filter: brightness(1.06);
  transform: scale(1.035);
}

.glass-button:hover:not(:disabled)::before {
  opacity: 1;
}

.glass-button:active:not(:disabled) {
  transform: scale(0.94);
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

.glass-button--primary {
  background-color: var(--fmd-accent);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  color: #fff;
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.24),
    0 5px 14px var(--fmd-shadow);
}

.glass-button--destructive {
  background-color: var(--fmd-destructive);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  color: #fff;
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.24),
    0 5px 14px var(--fmd-shadow);
}

.glass-button--ghost {
  background-color: transparent;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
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
  .glass-button {
    transition: none;
  }

  .glass-button__spinner {
    animation: none;
  }
}
</style>
