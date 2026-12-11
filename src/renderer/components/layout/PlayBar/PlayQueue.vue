<template>
  <GlassSheet
    :open="open"
    :title="t('player__queue_title')"
    placement="right"
    :close-label="t('close')"
    @update:open="emit('update:open', $event)"
  >
    <div v-if="!queue.length" class="play-queue__empty">{{ t('player__queue_empty') }}</div>
    <ul v-else class="play-queue__list">
      <li
        v-for="(item, index) in queue"
        :key="item.id"
        :class="['play-queue__item', { 'play-queue__item--active': item.id === currentId }]"
      >
        <button type="button" class="play-queue__main" @click="play(item)">
          <span class="play-queue__index">{{ index + 1 }}</span>
          <span class="play-queue__text">
            <span class="play-queue__name">{{ item.name }}</span>
            <span class="play-queue__singer">{{ item.singer }}</span>
          </span>
        </button>
        <button
          type="button"
          class="play-queue__remove"
          :aria-label="t('player__queue_remove')"
          @click.stop="remove(item)"
        >
          &times;
        </button>
      </li>
    </ul>
  </GlassSheet>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@renderer/plugins/i18n'
import { playListById } from '@renderer/core/player'
import { listMusicRemove } from '@renderer/store/list/listManage/action'
import { allMusicList } from '@renderer/store/list/listManage/state'
import { playInfo, playMusicInfo } from '@renderer/store/player/state'
import GlassSheet from '@renderer/components/glass/GlassSheet.vue'

defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const t = useI18n()

const listId = computed(() => playInfo.playerListId ?? playMusicInfo.listId ?? '')
const queue = computed(() => {
  const id = listId.value
  return id ? allMusicList.get(id) ?? [] : []
})
const currentId = computed(() => playMusicInfo.musicInfo?.id ?? null)

const play = (item: FMD.Music.MusicInfo) => {
  if (!listId.value) return
  playListById(listId.value, item.id)
}

const remove = (item: FMD.Music.MusicInfo) => {
  if (!listId.value) return
  listMusicRemove(listId.value, [item.id])
}
</script>

<style scoped>
.play-queue__empty {
  padding: 24px 0;
  text-align: center;
  color: var(--fmd-muted);
}

.play-queue__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.play-queue__item {
  display: flex;
  align-items: center;
  gap: 4px;
  border-radius: var(--fmd-radius-sm);
  color: var(--fmd-foreground);
}

.play-queue__item:hover {
  background-color: var(--fmd-selection);
}

.play-queue__item--active {
  color: var(--fmd-accent);
}

.play-queue__main {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: auto;
  min-width: 0;
  padding: 6px 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.play-queue__main:focus-visible,
.play-queue__remove:focus-visible {
  outline: 2px solid var(--fmd-accent);
  outline-offset: -2px;
}

.play-queue__index {
  flex: none;
  width: 20px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--fmd-muted);
}

.play-queue__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 2px;
}

.play-queue__name,
.play-queue__singer {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.play-queue__name {
  font-size: 13px;
}

.play-queue__singer {
  font-size: 11px;
  color: var(--fmd-muted);
}

.play-queue__remove {
  flex: none;
  width: 24px;
  height: 24px;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--fmd-muted);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}

.play-queue__remove:hover {
  background-color: var(--fmd-selection);
  color: var(--fmd-foreground);
}
</style>
