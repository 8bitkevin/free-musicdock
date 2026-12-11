<template>
  <input
    type="range"
    class="glass-slider"
    :value="value"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    :aria-label="ariaLabel"
    :style="{ '--fmd-slider-progress': `${percent}%` }"
    @input="onInput"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  value?: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  ariaLabel?: string
}>(), {
  value: 0,
  min: 0,
  max: 100,
  step: 1,
  disabled: false,
  ariaLabel: undefined,
})

const emit = defineEmits<{
  'update:value': [value: number]
}>()

const percent = computed(() => {
  const span = props.max - props.min
  if (span <= 0) return 0
  return Math.min(100, Math.max(0, ((props.value - props.min) / span) * 100))
})

const onInput = (event: Event) => {
  emit('update:value', Number((event.target as HTMLInputElement).value))
}
</script>

<style scoped>
.glass-slider {
  width: 100%;
  height: 20px;
  margin: 0;
  background: transparent;
  appearance: none;
  cursor: pointer;
}

.glass-slider:focus-visible {
  outline: 2px solid var(--fmd-accent);
  outline-offset: 4px;
  border-radius: var(--fmd-radius-pill);
}

.glass-slider:disabled {
  opacity: 0.4;
  cursor: default;
}

.glass-slider::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: var(--fmd-radius-pill);
  background:
    linear-gradient(
      to right,
      var(--fmd-accent) 0%,
      var(--fmd-accent) var(--fmd-slider-progress),
      var(--fmd-selection) var(--fmd-slider-progress),
      var(--fmd-selection) 100%
    );
}

.glass-slider::-webkit-slider-thumb {
  width: 12px;
  height: 20px;
  margin-top: -8px;
  border: 1px solid rgb(255 255 255 / 0.82);
  border-radius: var(--fmd-radius-pill);
  background: linear-gradient(145deg, rgb(255 255 255 / 0.94), rgb(255 255 255 / 0.54));
  box-shadow:
    inset 0 1px 1px #fff,
    0 2px 7px rgb(0 0 0 / 0.28);
  appearance: none;
  transition: width 180ms var(--fmd-spring), height 180ms var(--fmd-spring);
}

.glass-slider:active::-webkit-slider-thumb {
  width: 24px;
  height: 24px;
  margin-top: -10px;
}

.glass-slider::-moz-range-track {
  height: 4px;
  border-radius: var(--fmd-radius-pill);
  background-color: var(--fmd-selection);
}

.glass-slider::-moz-range-progress {
  height: 4px;
  border-radius: var(--fmd-radius-pill);
  background-color: var(--fmd-accent);
}

.glass-slider::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border: 0;
  border-radius: 50%;
  background-color: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
}
</style>
