<template>
  <button
    type="button"
    role="switch"
    :aria-checked="checked"
    :aria-label="ariaLabel"
    :disabled="disabled"
    :class="['glass-switch', { 'glass-switch--checked': checked }]"
    @click="toggle"
    @keydown="onKeydown"
  >
    <span class="glass-switch__thumb" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  checked?: boolean
  disabled?: boolean
  ariaLabel?: string
}>(), {
  checked: false,
  disabled: false,
  ariaLabel: undefined,
})

const emit = defineEmits<{
  'update:checked': [value: boolean]
}>()

const toggle = () => {
  if (props.disabled) return
  emit('update:checked', !props.checked)
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== ' ' && event.key !== 'Enter') return
  event.preventDefault()
  toggle()
}
</script>

<style scoped>
.glass-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  width: 42px;
  height: 26px;
  padding: 2px;
  border: 0;
  border-radius: var(--fmd-radius-pill);
  background-color: var(--fmd-selection);
  box-shadow: inset 0 1px 2px var(--fmd-shadow);
  cursor: pointer;
  transition: background-color 180ms var(--fmd-ease);
}

.glass-switch:focus-visible {
  outline: 2px solid var(--fmd-accent);
  outline-offset: 2px;
}

.glass-switch:disabled {
  opacity: 0.4;
  cursor: default;
}

.glass-switch--checked {
  background-color: var(--fmd-on);
}

.glass-switch__thumb {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background-color: #fff;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.24);
  transform: translateX(0);
  transition:
    width 220ms var(--fmd-spring),
    transform 220ms var(--fmd-spring);
}

.glass-switch:active .glass-switch__thumb {
  width: 27px;
}

.glass-switch--checked .glass-switch__thumb {
  transform: translateX(16px);
}

.glass-switch--checked:active .glass-switch__thumb {
  transform: translateX(11px);
}

@media (prefers-reduced-motion: reduce) {
  .glass-switch,
  .glass-switch__thumb {
    transition: none;
  }
}
</style>
