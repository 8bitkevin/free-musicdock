<template>
  <div class="glass-input-field">
    <div :class="['glass-input', { 'glass-input--invalid': isInvalid, 'glass-input--disabled': disabled }]">
      <span v-if="$slots.prefix" class="glass-input__prefix">
        <slot name="prefix" />
      </span>
      <input
        :id="inputId"
        class="glass-input__control"
        :type="type"
        :value="value"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-label="ariaLabel"
        :aria-invalid="isInvalid ? 'true' : undefined"
        :aria-describedby="isInvalid && error ? errorId : undefined"
        @input="onInput"
        @keydown.enter="emit('enter')"
      >
      <button
        v-if="clearable && value"
        type="button"
        class="glass-input__clear"
        :aria-label="clearLabel"
        @click="clear"
      >
        &times;
      </button>
      <span v-if="$slots.suffix" class="glass-input__suffix">
        <slot name="suffix" />
      </span>
    </div>
    <p v-if="error" :id="errorId" class="glass-input__error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'

const props = withDefaults(defineProps<{
  value?: string
  type?: string
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  error?: string
  clearable?: boolean
  ariaLabel?: string
  clearLabel?: string
}>(), {
  value: '',
  type: 'text',
  placeholder: undefined,
  disabled: false,
  invalid: false,
  error: undefined,
  clearable: false,
  ariaLabel: undefined,
  clearLabel: 'Clear input',
})

const emit = defineEmits<{
  'update:value': [value: string]
  enter: []
  clear: []
}>()

const uid = useId()
const inputId = `${uid}-input`
const errorId = `${uid}-error`
const isInvalid = computed(() => props.invalid || Boolean(props.error))

const onInput = (event: Event) => {
  emit('update:value', (event.target as HTMLInputElement).value)
}

const clear = () => {
  emit('update:value', '')
  emit('clear')
}
</script>

<style scoped>
.glass-input-field {
  display: inline-flex;
  flex-direction: column;
  gap: 4px;
  min-width: 160px;
}

.glass-input {
  display: flex;
  align-items: center;
  gap: 6px;
  height: var(--fmd-control-md);
  padding: 0 12px;
  border-radius: var(--fmd-radius-pill);
  background-color: var(--fmd-selection);
  box-shadow: inset 0 0 0 1px var(--fmd-edge);
  color: var(--fmd-foreground);
  transition: box-shadow 150ms var(--fmd-ease);
}

.glass-input:focus-within {
  box-shadow: inset 0 0 0 1px var(--fmd-accent);
}

.glass-input--invalid {
  box-shadow: inset 0 0 0 1px var(--fmd-destructive);
}

.glass-input--disabled {
  opacity: 0.4;
}

.glass-input__control {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
}

.glass-input__control::placeholder {
  color: var(--fmd-muted);
}

.glass-input__control:disabled {
  cursor: default;
}

.glass-input__prefix,
.glass-input__suffix {
  display: inline-flex;
  align-items: center;
  flex: none;
  color: var(--fmd-muted);
}

.glass-input__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background-color: var(--fmd-selection);
  color: var(--fmd-muted);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.glass-input__clear:focus-visible {
  outline: 2px solid var(--fmd-accent);
  outline-offset: 1px;
}

.glass-input__error {
  margin: 0;
  color: var(--fmd-destructive);
  font-size: 12px;
}
</style>
