<template>
  <Teleport to="body">
    <dialog
      ref="dialogRef"
      class="glass-dialog"
      :aria-labelledby="titleId"
      @cancel="onCancel"
      @close="onNativeClose"
      @click="onBackdropClick"
    >
      <div class="glass-dialog__panel fmd-glass" @click.stop>
        <header class="glass-dialog__header">
          <h2 :id="titleId" class="glass-dialog__title">{{ title }}</h2>
        </header>
        <div class="glass-dialog__body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="glass-dialog__footer">
          <slot name="footer" />
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

const props = withDefaults(defineProps<{
  open: boolean
  title: string
  closeOnBackdrop?: boolean
  closeOnEsc?: boolean
}>(), {
  closeOnBackdrop: true,
  closeOnEsc: true,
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
.glass-dialog {
  width: min(420px, calc(100vw - 32px));
  max-height: calc(100vh - 64px);
  margin: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fmd-foreground);
}

.glass-dialog::backdrop {
  background-color: rgb(0 0 0 / 0.36);
}

.glass-dialog__panel {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 64px);
  border-radius: var(--fmd-radius-lg);
  overflow: hidden;
  animation: glass-dialog-in 160ms var(--fmd-ease);
}

.glass-dialog__header {
  padding: 18px 20px 8px;
}

.glass-dialog__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.glass-dialog__body {
  padding: 4px 20px 16px;
  overflow-y: auto;
  font-size: 13px;
  line-height: 1.5;
  color: var(--fmd-muted);
}

.glass-dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px 18px;
}

@keyframes glass-dialog-in {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
}

@media (prefers-reduced-motion: reduce) {
  .glass-dialog__panel {
    animation: none;
  }
}
</style>
