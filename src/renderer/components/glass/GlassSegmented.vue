<template>
  <div
    ref="root"
    class="glass-segmented"
    role="radiogroup"
    aria-orientation="horizontal"
    :aria-label="ariaLabel"
  >
    <span class="glass-segmented__lens" :style="lensStyle" aria-hidden="true" />
    <button
      v-for="(item, index) in items"
      :key="item.value"
      ref="buttons"
      type="button"
      role="radio"
      :class="['glass-segmented__item', { 'glass-segmented__item--active': item.value === value }]"
      :aria-checked="item.value === value"
      :disabled="disabled || item.disabled"
      :tabindex="item.value === value ? 0 : -1"
      @click="select(item)"
      @keydown="onKeydown($event, index)"
    >
      {{ item.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SegmentedItem } from './types'

const props = withDefaults(defineProps<{
  items: SegmentedItem[]
  value: string
  disabled?: boolean
  ariaLabel?: string
}>(), {
  disabled: false,
  ariaLabel: undefined,
})

const emit = defineEmits<{
  'update:value': [value: string]
}>()

const root = ref<HTMLElement>()
const buttons = ref<HTMLButtonElement[]>([])
const lensStyle = ref({
  opacity: '0',
  transform: 'translateX(0)',
  width: '0',
})

const updateLens = async() => {
  await nextTick()
  const index = props.items.findIndex(item => item.value === props.value)
  const button = index < 0 ? undefined : buttons.value[index]
  if (!button) {
    lensStyle.value = { ...lensStyle.value, opacity: '0' }
    return
  }
  lensStyle.value = {
    opacity: '1',
    transform: `translateX(${button.offsetLeft - 3}px)`,
    width: `${button.offsetWidth}px`,
  }
}

let observer: ResizeObserver | undefined
onMounted(() => {
  void updateLens()
  if (root.value) {
    observer = new ResizeObserver(() => void updateLens())
    observer.observe(root.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.value, updateLens)
watch(() => props.items, updateLens, { deep: true })

const isItemDisabled = (item: SegmentedItem) => props.disabled || Boolean(item.disabled)

const select = (item: SegmentedItem) => {
  if (isItemDisabled(item)) return
  if (item.value !== props.value) emit('update:value', item.value)
}

const onKeydown = (event: KeyboardEvent, index: number) => {
  const handled = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']
  if (!handled.includes(event.key)) return
  event.preventDefault()

  const enabled = props.items
    .map((item, itemIndex) => ({ item, itemIndex }))
    .filter(entry => !isItemDisabled(entry.item))
  if (!enabled.length) return

  const current = enabled.findIndex(entry => entry.itemIndex === index)
  let next = current
  if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = enabled.length - 1
  else {
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
    next = (Math.max(0, current) + delta + enabled.length) % enabled.length
  }

  const target = enabled[next]
  if (!target) return
  select(target.item)
  void nextTick(() => buttons.value[target.itemIndex]?.focus())
}
</script>

<style scoped>
.glass-segmented {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
  padding: 3px;
  overflow-x: auto;
  border-radius: var(--fmd-radius-pill);
  background-color: var(--fmd-selection);
  box-shadow: inset 0 1px 2px var(--fmd-shadow);
  scrollbar-width: none;
}

.glass-segmented::-webkit-scrollbar { display: none; }

.glass-segmented__lens {
  position: absolute;
  top: 3px;
  left: 3px;
  height: calc(100% - 6px);
  border-radius: var(--fmd-radius-pill);
  background: linear-gradient(145deg, rgb(255 255 255 / 0.72), rgb(255 255 255 / 0.36));
  box-shadow:
    inset 0 1px 0 #fff,
    0 3px 10px var(--fmd-shadow);
  pointer-events: none;
  transition:
    opacity 160ms var(--fmd-ease),
    transform 360ms var(--fmd-spring),
    width 360ms var(--fmd-spring);
}

[data-theme='dark'] .glass-segmented__lens {
  background: linear-gradient(145deg, rgb(255 255 255 / 0.2), rgb(255 255 255 / 0.08));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.26),
    0 3px 10px var(--fmd-shadow);
}

.glass-segmented__item {
  position: relative;
  z-index: 1;
  flex: none;
  height: 26px;
  padding: 0 13px;
  border: 0;
  border-radius: var(--fmd-radius-pill);
  background: transparent;
  color: var(--fmd-muted);
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color 180ms var(--fmd-ease),
    transform 220ms var(--fmd-spring);
}

.glass-segmented__item:hover:not(:disabled) { color: var(--fmd-foreground); }
.glass-segmented__item:active:not(:disabled) { transform: scale(0.94); }
.glass-segmented__item--active { color: var(--fmd-foreground); font-weight: 600; }
.glass-segmented__item:focus-visible { outline: 2px solid var(--fmd-accent); outline-offset: 1px; }
.glass-segmented__item:disabled { opacity: 0.4; cursor: default; }

@media (prefers-reduced-motion: reduce) {
  .glass-segmented__lens,
  .glass-segmented__item { transition: none; }
}
</style>
