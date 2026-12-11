<template>
  <div class="glass-demo">
    <h2>GlassSurface</h2>
    <div class="glass-demo__row">
      <GlassSurface>Regular</GlassSurface>
      <GlassSurface variant="clear">Clear</GlassSurface>
      <GlassSurface variant="active">Active</GlassSurface>
      <GlassSurface radius="sm">Radius sm</GlassSurface>
      <GlassSurface radius="lg">Radius lg</GlassSurface>
      <GlassSurface radius="pill">Radius pill</GlassSurface>
      <GlassSurface padding="none" as="button" interactive>Interactive</GlassSurface>
    </div>

    <h2>GlassButton</h2>
    <div class="glass-demo__row">
      <GlassButton>Regular</GlassButton>
      <GlassButton variant="primary">Primary</GlassButton>
      <GlassButton variant="destructive">Destructive</GlassButton>
      <GlassButton variant="ghost">Ghost</GlassButton>
    </div>

    <div class="glass-demo__row">
      <GlassButton size="sm">Small</GlassButton>
      <GlassButton size="md">Medium</GlassButton>
      <GlassButton size="lg">Large</GlassButton>
    </div>

    <div class="glass-demo__row">
      <GlassButton icon-only aria-label="Add">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M7 1v12M1 7h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" />
        </svg>
      </GlassButton>
      <GlassButton size="lg" icon-only aria-label="Search">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.6" fill="none" />
          <path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" />
        </svg>
      </GlassButton>
      <GlassButton loading>Loading</GlassButton>
      <GlassButton disabled>Disabled</GlassButton>
    </div>

    <div class="glass-demo__row glass-demo__row--block">
      <GlassButton block variant="primary">Block</GlassButton>
    </div>

    <h2>GlassSwitch / GlassSlider</h2>
    <div class="glass-demo__row">
      <GlassSwitch v-model:checked="switchOn" aria-label="Demo switch" />
      <GlassSwitch :checked="false" disabled aria-label="Disabled switch" />
      <div class="glass-demo__slider">
        <GlassSlider v-model:value="volume" aria-label="Demo slider" />
      </div>
      <div class="glass-demo__slider">
        <GlassSlider :value="30" disabled aria-label="Disabled slider" />
      </div>
    </div>

    <h2>GlassInput</h2>
    <div class="glass-demo__row">
      <GlassInput v-model:value="name" clearable aria-label="Demo input" placeholder="Type here" />
      <GlassInput
        v-model:value="invalidName"
        invalid
        error="Name is required"
        aria-label="Demo error input"
      />
      <GlassInput :value="'Disabled'" disabled aria-label="Disabled input" />
    </div>

    <h2>GlassSegmented</h2>
    <div class="glass-demo__row">
      <GlassSegmented
        v-model:value="tab"
        :items="tabs"
        aria-label="Demo segmented"
      />
      <GlassSegmented
        value="one"
        :items="tabs"
        disabled
        aria-label="Disabled segmented"
      />
    </div>

    <h2>Overlays</h2>
    <div class="glass-demo__row">
      <GlassButton @click="dialogOpen = true">Open dialog</GlassButton>
      <GlassButton @click="sheetOpen = true">Open sheet</GlassButton>
      <GlassButton @click="openMenu">Open menu</GlassButton>
      <span class="glass-demo__hint">{{ lastAction }}</span>
    </div>

    <h2>VirtualizedList</h2>
    <div class="glass-demo__row">
      <GlassButton @click="mountVirtualList">Mount 10k rows</GlassButton>
      <span class="glass-demo__virtual-hint">{{ virtualRows.length ? `${virtualRows.length} rows` : 'Not mounted' }}</span>
    </div>
    <div v-if="virtualMounted" class="glass-demo__virtual">
      <base-virtualized-list
        :list="virtualRows"
        key-name="id"
        :item-height="32"
      >
        <template #default="{ item, index }">
          <div class="glass-demo__virtual-row">{{ index + 1 }} · {{ item.name }}</div>
        </template>
      </base-virtualized-list>
    </div>

    <GlassDialog v-model:open="dialogOpen" title="Demo dialog">
      <p>Modal dialog with native focus trap and Escape to close.</p>
      <template #footer>
        <GlassButton variant="ghost" @click="dialogOpen = false">Cancel</GlassButton>
        <GlassButton variant="primary" @click="dialogOpen = false">Confirm</GlassButton>
      </template>
    </GlassDialog>

    <GlassSheet v-model:open="sheetOpen" title="Demo sheet" placement="right" close-label="Close sheet">
      <p>Sheet content with the same focus trap.</p>
      <template #footer>
        <GlassButton variant="primary" @click="sheetOpen = false">Done</GlassButton>
      </template>
    </GlassSheet>

    <GlassMenu
      v-model:open="menuOpen"
      :x="menuX"
      :y="menuY"
      :items="menuItems"
      aria-label="Demo menu"
      @select="onSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import {
  GlassButton,
  GlassDialog,
  GlassInput,
  GlassMenu,
  GlassSegmented,
  GlassSheet,
  GlassSlider,
  GlassSurface,
  GlassSwitch,
  type MenuItem,
  type SegmentedItem,
} from '@renderer/components/glass'

const switchOn = ref(true)
const volume = ref(40)
const name = ref('')
const invalidName = ref('bad value')
const tab = ref('one')
const tabs: SegmentedItem[] = [
  { value: 'one', label: 'One' },
  { value: 'two', label: 'Two' },
  { value: 'three', label: 'Three', disabled: true },
  { value: 'four', label: 'Four' },
]

const dialogOpen = ref(false)
const sheetOpen = ref(false)
const menuOpen = ref(false)
const menuX = ref(0)
const menuY = ref(0)
const lastAction = ref('')
const virtualRows = ref<{ id: number, name: string }[]>([])
const virtualMounted = ref(false)
const mountVirtualList = () => {
  if (!virtualRows.value.length) {
    virtualRows.value = Array.from({ length: 10000 }, (_, index) => ({
      id: index,
      name: `Track ${index + 1}`,
    }))
  }
  virtualMounted.value = true
}
const menuItems: MenuItem[] = [
  { id: 'open', label: 'Open' },
  { id: 'rename', label: 'Rename' },
  { separator: true },
  { id: 'disabled', label: 'Disabled', disabled: true },
  { id: 'remove', label: 'Remove', danger: true },
]

const openMenu = (event: MouseEvent) => {
  menuX.value = event.clientX
  menuY.value = event.clientY
  menuOpen.value = true
}

const onSelect = (item: MenuItem) => {
  lastAction.value = `Selected: ${item.label ?? item.id ?? ''}`
}
</script>

<style scoped>
.glass-demo {
  height: 100%;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 24px;
  color: var(--fmd-foreground);
}

.glass-demo h2 {
  margin: 24px 0 12px;
  font-size: 13px;
  font-weight: 600;
  opacity: 0.7;
}

.glass-demo h2:first-child {
  margin-top: 0;
}

.glass-demo__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.glass-demo__row--block {
  max-width: 360px;
}

.glass-demo__slider {
  width: 180px;
}

.glass-demo__hint,
.glass-demo__virtual-hint {
  font-size: 12px;
  color: var(--fmd-muted);
}

.glass-demo__virtual {
  height: 320px;
  margin-bottom: 16px;
  border-radius: var(--fmd-radius-sm);
  overflow: hidden;
}

.glass-demo__virtual-row {
  height: 32px;
  padding: 0 12px;
  line-height: 32px;
  font-size: 13px;
  border-bottom: 1px solid var(--fmd-edge);
}
</style>
