<template>
  <component :is="as" :class="classes" @pointermove="updatePointer">
    <slot />
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  as?: string
  variant?: 'regular' | 'clear' | 'active'
  radius?: 'sm' | 'md' | 'lg' | 'pill' | 'none'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  interactive?: boolean
}>(), {
  as: 'div',
  variant: 'regular',
  radius: 'md',
  padding: 'md',
  interactive: false,
})

const updatePointer = (event: PointerEvent) => {
  if (!props.interactive) return
  const target = event.currentTarget as HTMLElement
  const rect = target.getBoundingClientRect()
  target.style.setProperty('--fmd-pointer-x', `${event.clientX - rect.left}px`)
  target.style.setProperty('--fmd-pointer-y', `${event.clientY - rect.top}px`)
}

const classes = computed(() => [
  'fmd-glass',
  'fmd-glass-surface',
  props.variant === 'clear' ? 'fmd-glass--clear' : '',
  props.variant === 'active' ? 'fmd-glass--active' : '',
  props.radius === 'none' ? 'fmd-glass-surface--radius-none' : `fmd-radius-${props.radius}`,
  `fmd-glass-surface--padding-${props.padding}`,
  props.interactive ? 'fmd-glass-surface--interactive' : '',
])
</script>

<style scoped>
.fmd-glass-surface {
  transition:
    background-color 160ms var(--fmd-ease),
    transform 160ms var(--fmd-ease);
}

.fmd-glass-surface--radius-none {
  border-radius: 0;
}

.fmd-glass-surface--padding-none {
  padding: 0;
}

.fmd-glass-surface--padding-sm {
  padding: 8px 12px;
}

.fmd-glass-surface--padding-md {
  padding: 12px 16px;
}

.fmd-glass-surface--padding-lg {
  padding: 20px 24px;
}

.fmd-glass-surface--interactive {
  cursor: pointer;
  user-select: none;
}

.fmd-glass-surface--interactive:hover {
  background-color: var(--fmd-glass-active);
}

.fmd-glass-surface--interactive:active {
  transform: scale(0.995);
}

@media (prefers-reduced-motion: reduce) {
  .fmd-glass-surface {
    transition: none;
  }
}
</style>
