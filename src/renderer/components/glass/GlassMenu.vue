<template>
  <Teleport to="body">
    <div
      ref="menuRef"
      popover="auto"
      class="glass-menu fmd-glass"
      role="menu"
      :aria-label="ariaLabel"
      :style="{ left: `${x}px`, top: `${y}px` }"
      @toggle="onToggle"
      @keydown="onKeydown"
    >
      <template v-for="(item, index) in items" :key="item.id ?? `separator-${index}`">
        <div v-if="item.separator" class="glass-menu__separator" role="separator" />
        <button
          v-else
          type="button"
          role="menuitem"
          :class="['glass-menu__item', { 'glass-menu__item--danger': item.danger }]"
          :disabled="item.disabled"
          @click="select(item)"
        >
          {{ item.label }}
        </button>
      </template>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import type { MenuItem } from './types'

const props = withDefaults(defineProps<{
  open: boolean
  x: number
  y: number
  items: MenuItem[]
  ariaLabel?: string
}>(), {
  ariaLabel: undefined,
})

const emit = defineEmits<{
  'update:open': [value: boolean]
  select: [item: MenuItem]
}>()

const menuRef = ref<HTMLDivElement>()

const enabledItems = (): HTMLButtonElement[] => {
  return Array.from(menuRef.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])
}

const focusItem = (index: number) => {
  const buttons = enabledItems()
  if (!buttons.length) return
  const target = buttons[(index + buttons.length) % buttons.length]
  target?.focus()
}

const clampPosition = () => {
  const menu = menuRef.value
  if (!menu) return
  menu.style.left = `${props.x}px`
  menu.style.top = `${props.y}px`
  const rect = menu.getBoundingClientRect()
  if (rect.right > window.innerWidth - 8) {
    menu.style.left = `${Math.max(8, window.innerWidth - rect.width - 8)}px`
  }
  if (rect.bottom > window.innerHeight - 8) {
    menu.style.top = `${Math.max(8, window.innerHeight - rect.height - 8)}px`
  }
}

const syncOpen = async() => {
  await nextTick()
  const menu = menuRef.value
  if (!menu) return
  if (props.open && !menu.matches(':popover-open')) {
    menu.showPopover()
    await nextTick()
    clampPosition()
    focusItem(0)
  } else if (!props.open && menu.matches(':popover-open')) {
    menu.hidePopover()
  }
}

watch(() => props.open, syncOpen)
onMounted(syncOpen)

const close = () => {
  emit('update:open', false)
}

const onToggle = (event: Event) => {
  const state = (event as Event & { newState?: string }).newState
  if (state === 'closed' && props.open) close()
}

const select = (item: MenuItem) => {
  if (item.disabled || item.separator) return
  emit('select', item)
  close()
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key === 'Tab') {
    close()
    return
  }

  const handled = ['ArrowDown', 'ArrowUp', 'Home', 'End']
  if (!handled.includes(event.key)) return
  event.preventDefault()

  const buttons = enabledItems()
  if (!buttons.length) return
  const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
  let next = current
  if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = buttons.length - 1
  else next = current + (event.key === 'ArrowDown' ? 1 : -1)
  focusItem(next)
}
</script>

<style scoped>
.glass-menu {
  position: fixed;
  inset: auto;
  min-width: 180px;
  max-width: 280px;
  padding: 6px;
  border-radius: var(--fmd-radius-md);
  color: var(--fmd-foreground);
}

.glass-menu__item {
  display: flex;
  align-items: center;
  width: 100%;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--fmd-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.glass-menu__item:hover:not(:disabled),
.glass-menu__item:focus-visible {
  background-color: var(--fmd-selection);
}

.glass-menu__item:focus-visible {
  outline: 2px solid var(--fmd-accent);
  outline-offset: -2px;
}

.glass-menu__item:disabled {
  opacity: 0.4;
  cursor: default;
}

.glass-menu__item--danger {
  color: var(--fmd-destructive);
}

.glass-menu__separator {
  height: 1px;
  margin: 6px 8px;
  background-color: var(--fmd-edge);
}
</style>
