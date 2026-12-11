<template>
  <Teleport to="body">
    <dialog
      ref="dialogRef"
      :class="['glass-sheet', `glass-sheet--${placement}`]"
      :aria-labelledby="title ? titleId : undefined"
      :aria-label="title ? undefined : ariaLabel"
      @cancel="onCancel"
      @close="onNativeClose"
      @click="onBackdropClick"
    >
      <div class="glass-sheet__panel fmd-glass" @click.stop>
        <header class="glass-sheet__header">
          <h2 v-if="title" :id="titleId" class="glass-sheet__title">{{ title }}</h2>
          <span v-else class="glass-sheet__spacer" />
          <GlassButton
            variant="ghost"
            size="sm"
            icon-only
            :aria-label="closeLabel"
            @click="requestClose"
          >
            &times;
          </GlassButton>
        </header>
        <div class="glass-sheet__body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="glass-sheet__footer">
          <slot name="footer" />
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import GlassButton from './GlassButton.vue'

const props = withDefaults(defineProps<{
  open: boolean
  title?: string
  ariaLabel?: string
  placement?: 'bottom' | 'right' | 'left'
  closeOnBackdrop?: boolean
  closeOnEsc?: boolean
  closeLabel?: string
}>(), {
  title: undefined,
  ariaLabel: undefined,
  placement: 'bottom',
  closeOnBackdrop: true,
  closeOnEsc: true,
  closeLabel: 'Close',
})

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const dialogRef = ref<HTMLDialogElement>()
const uid = useId()
const titleId = `${uid}-title`

const syncOpen = async() => {
  await nextTick()
  const dialog = dialogRef.value
  if (!dialog) return
  if (props.open && !dialog.open) dialog.showModal()
  else if (!props.open && dialog.open) dialog.close()
}

watch(() => props.open, syncOpen)
onMounted(syncOpen)
onBeforeUnmount(() => {
  if (dialogRef.value?.open) dialogRef.value.close()
})

const requestClose = () => {
  emit('update:open', false)
}

const onCancel = (event: Event) => {
  if (!props.closeOnEsc) {
    event.preventDefault()
    return
  }
  emit('update:open', false)
}

const onNativeClose = () => {
  if (props.open) emit('update:open', false)
}

const onBackdropClick = (event: MouseEvent) => {
  if (!props.closeOnBackdrop) return
  if (event.target !== dialogRef.value) return
  emit('update:open', false)
}
</script>

<style scoped>
.glass-sheet {
  position: fixed;
  inset: 0;
  width: auto;
  height: auto;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fmd-foreground);
}

.glass-sheet::backdrop {
  background-color: rgb(0 0 0 / 0.36);
}

.glass-sheet__panel {
  position: absolute;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.glass-sheet--bottom .glass-sheet__panel {
  right: 0;
  bottom: 0;
  left: 0;
  max-height: 82vh;
  border-radius: var(--fmd-radius-lg) var(--fmd-radius-lg) 0 0;
  animation: glass-sheet-up 180ms var(--fmd-ease);
}

.glass-sheet--right .glass-sheet__panel {
  top: 0;
  right: 0;
  bottom: 0;
  width: min(420px, 92vw);
  border-radius: var(--fmd-radius-lg) 0 0 var(--fmd-radius-lg);
  animation: glass-sheet-left 180ms var(--fmd-ease);
}

.glass-sheet--left .glass-sheet__panel {
  top: 0;
  bottom: 0;
  left: 0;
  width: min(420px, 92vw);
  border-radius: 0 var(--fmd-radius-lg) var(--fmd-radius-lg) 0;
  animation: glass-sheet-right 180ms var(--fmd-ease);
}

.glass-sheet__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 8px;
}

.glass-sheet__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.glass-sheet__spacer {
  flex: 1;
}

.glass-sheet__body {
  padding: 4px 20px 16px;
  overflow-y: auto;
  font-size: 13px;
  line-height: 1.5;
  color: var(--fmd-muted);
}

.glass-sheet__footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px 18px;
}

@keyframes glass-sheet-up {
  from {
    transform: translateY(24px);
    opacity: 0;
  }
}

@keyframes glass-sheet-left {
  from {
    transform: translateX(24px);
    opacity: 0;
  }
}

@keyframes glass-sheet-right {
  from {
    transform: translateX(-24px);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .glass-sheet__panel {
    animation: none;
  }
}
</style>
