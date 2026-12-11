<template>
  <div :class="$style.leaderboard">
    <GlassSurface :class="[$style.lists, 'fmd-subsidebar']" radius="lg" padding="none">
      <div :class="$style.listsSelect">
        <GlassButton :class="$style.sourceButton" variant="ghost" size="sm" block @click="openSourceMenu">
          <span :class="$style.sourceLabel">{{ sourceName }}</span>
          <svg :class="$style.sourceIcon" viewBox="0 0 10 6" aria-hidden="true">
            <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </GlassButton>
      </div>
      <BoardList ref="boardListRef" :board-id="boardId" :source="source" @show-menu="$refs.musicListRef?.hideMenu()" />
    </GlassSurface>
    <div :class="[$style.list, 'fmd-content-panel']">
      <MusicList ref="musicListRef" :source="source" :board-id="boardId" @show-menu="$refs.boardListRef?.hideMenu()" />
    </div>
    <GlassMenu
      v-model:open="sourceMenuOpen"
      :x="sourceMenuX"
      :y="sourceMenuY"
      :items="sourceMenuItems"
      :aria-label="$t('leaderboard__source')"
      @select="handleSourceSelect"
    />
  </div>
</template>

<script>
import { computed, ref } from '@common/utils/vueTools'
import { getLeaderboardSetting, setLeaderboardSetting } from '@renderer/utils/data'
import BoardList from './BoardList/index.vue'
import MusicList from './MusicList/index.vue'
import { sources } from '@renderer/store/leaderboard/state'
import { sourceNames } from '@renderer/store'
import { useRoute, useRouter } from '@common/utils/vueRouter'
import GlassButton from '@renderer/components/glass/GlassButton.vue'
import GlassMenu from '@renderer/components/glass/GlassMenu.vue'
import GlassSurface from '@renderer/components/glass/GlassSurface.vue'


const source = ref('')
const boardId = ref(null)

const verifyQueryParams = async function(to, from, next) {
  let _source = to.query.source
  let _boardId = to.query.boardId

  if (_source == null) {
    const setting = await getLeaderboardSetting()
    if (_source == null) {
      _source = setting.source
      _boardId = setting.boardId
    }
    next({
      path: to.path,
      query: { ...to.query, source: _source, boardId: _boardId },
    })
    return
  }
  next()
  source.value = _source
  boardId.value = _boardId
  void setLeaderboardSetting({ source: _source, boardId: _boardId })
}


export default {
  components: {
    BoardList,
    MusicList,
    GlassButton,
    GlassMenu,
    GlassSurface,
  },
  beforeRouteEnter: verifyQueryParams,
  beforeRouteUpdate: verifyQueryParams,
  setup() {
    const musicListRef = ref(null)
    const boardListRef = ref(null)
    const sourceList = computed(() => {
      return sources.map(s => ({ id: s, name: sourceNames.value[s] }))
    })
    const sourceName = computed(() => sourceNames.value[source.value] ?? source.value)
    const sourceMenuItems = computed(() => sourceList.value.map(item => ({
      id: item.id,
      label: item.name ?? item.id,
    })))
    const sourceMenuOpen = ref(false)
    const sourceMenuX = ref(0)
    const sourceMenuY = ref(0)
    const router = useRouter()
    const route = useRoute()
    const handleToggleSource = (id) => {
      void router.replace({
        path: route.path,
        query: {
          source: id,
        },
      })
    }
    const openSourceMenu = (event) => {
      const rect = event.currentTarget.getBoundingClientRect()
      sourceMenuX.value = rect.left
      sourceMenuY.value = rect.bottom + 4
      sourceMenuOpen.value = true
    }
    const handleSourceSelect = (item) => {
      handleToggleSource(item.id)
    }

    return {
      source,
      boardId,
      sourceList,
      sourceName,
      sourceMenuItems,
      sourceMenuOpen,
      sourceMenuX,
      sourceMenuY,
      handleToggleSource,
      openSourceMenu,
      handleSourceSelect,
      musicListRef,
      boardListRef,
    }
  },
}
</script>

<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.leaderboard {
  height: 100%;
  display: flex;
  gap: 12px;
  padding-bottom: 12px;
  position: relative;
}

.lists {
  flex: none;
  width: 210px;
  height: calc(100% - 12px);
  display: flex;
  flex-flow: column nowrap;
}

.listsSelect {
  flex: none;
  font-size: 12px;
  border-bottom: 1px solid var(--fmd-edge);
}

.sourceButton {
  border-radius: 0;
  height: 52px;
  padding: 0 14px;
}

.sourceLabel {
  flex: auto;
  min-width: 0;
  overflow: hidden;
  color: var(--fmd-foreground);
  font-size: 12px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.sourceIcon {
  flex: none;
  width: 10px;
  height: 6px;
  margin-left: 7px;
  opacity: .6;
  transition: opacity .3s ease;
}

.sourceButton:hover .sourceIcon {
  opacity: 1;
}

.list {
  position: relative;
  overflow: hidden;
  height: 100%;
  flex: auto;
  display: flex;
  flex-flow: column nowrap;
}

</style>
