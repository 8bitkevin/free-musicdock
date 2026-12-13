<template>
  <component :is="as" v-lens="{ bevel: 12, blur: 14 }" :class="classes">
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

const classes = computed(() => [
  'fmd-glass',
  'fmd-glass-surface',
  props.variant === 'clear' ? 'fmd-glass--clear' : '',
  props.variant === 'active' ? 'fmd-glass--active' : '',
  props.radius === 'none' ? 'fmd-glass-surface--radius-none' : `fmd-radius-${props.radius}`,
  `fmd-glass-surface--padding-${props.padding}`,
  props.interactive ? 'fmd-glass--interactive' : '',
])
</script>

<style scoped>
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
</style>
