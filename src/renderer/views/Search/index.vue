<template>
  <div :class="$style.container">
    <GlassSurface v-if="glassEnabled" :class="[$style.glassHeader, 'fmd-page-toolbar']" radius="lg" padding="sm">
      <GlassSegmented
        :items="sourceItems"
        :value="source"
        :aria-label="$t('search__source')"
        @update:value="handleSourceChange"
      />
      <GlassSegmented
        :items="searchTypeItems"
        :value="searchType ?? ''"
        :aria-label="$t('search__type')"
        @update:value="handleTypeChange"
      />
    </GlassSurface>
    <div v-else :class="$style.header">
      <base-tab v-model="source" :list="sources" @change="handleSourceChange" />
      <base-tab v-model="searchType" :list="searchTypes" @change="handleTypeChange" />
    </div>
    <div v-if="!sourceReady" id="source-empty-hint" role="status" :class="$style.sourceHint">
      {{ $t('source__empty_hint') }}
    </div>
    <div :class="[$style.main, 'fmd-content-panel']">
      <song-list-list v-if="searchType == 'songlist'" v-show="searchText" :page="page" :source-id="source" />
      <music-list v-else v-show="searchText" :page="page" :source-id="source" />
      <blank-view :visible="!searchText" :source="source" />
    </div>
  </div>
</template>

<script>
import { useRoute, useRouter } from '@common/utils/vueRouter'
import { searchText } from '@renderer/store/search/state'
import { getSearchSetting, setSearchSetting } from '@renderer/utils/data'
import { sources as _sources } from '@renderer/store/search/music'

import MusicList from './MusicList/index.vue'
import SongListList from './SongListList/index.vue'
import BlankView from './components/BlankView.vue'
import { computed, ref } from '@common/utils/vueTools'
import { sourceNames } from '@renderer/store'
import GlassSegmented from '@renderer/components/glass/GlassSegmented.vue'
import GlassSurface from '@renderer/components/glass/GlassSurface.vue'
import { isGlassPageEnabled } from '@renderer/core/ui/glassPages'
import { hasUsableMusicSource } from '@renderer/core/apiSource'

const source = ref('kw')
const searchType = ref(null)
const page = ref(1)

const verifyQueryParams = async(to, from, next) => {
  let _source = to.query.source
  let _type = to.query.type
  let _page = to.query.page

  if (_source == null || _type == null) {
    const setting = await getSearchSetting()
    _source ??= setting.source
    _type ??= setting.type

    next({
      path: to.path,
      query: { ...to.query, source: _source, type: _type, page: _page },
    })
    return
  }
  source.value = _source
  searchType.value = _type

  if (_page) page.value = parseInt(_page)

  if (to.query.text != null) {
    searchText.value = to.query.text
    if (!_page) page.value = 1
  }
  next()
  void setSearchSetting({ source: _source, type: _type })
}

export default {
  components: {
    MusicList,
    SongListList,
    BlankView,
    GlassSegmented,
    GlassSurface,
  },
  beforeRouteEnter: verifyQueryParams,
  beforeRouteUpdate: verifyQueryParams,
  setup() {
    const route = useRoute()
    const router = useRouter()

    const sources = _sources.map(id => {
      return {
        id,
        label: sourceNames.value[id],
      }
    })
    const sourceItems = computed(() => sources.map(item => ({
      value: item.id,
      label: item.label ?? item.id,
    })))
    const handleSourceChange = (id) => {
      source.value = id
      void router.replace({
        path: route.path,
        query: {
          ...route.query,
          source: id,
          page: 1,
        },
      })
    }

    const searchTypes = computed(() => {
      return [
        { label: window.i18n.t('search__type_music'), id: 'music' },
        { label: window.i18n.t('search__type_songlist'), id: 'songlist' },
      ]
    })
    const searchTypeItems = computed(() => searchTypes.value.map(item => ({
      value: item.id,
      label: item.label,
    })))
    const handleTypeChange = (type) => {
      searchType.value = type
      void router.replace({
        path: route.path,
        query: {
          ...route.query,
          type,
          page: 1,
        },
      })
    }


    const sourceReady = computed(() => hasUsableMusicSource())

    return {
      sources,
      source,
      handleSourceChange,
      searchTypes,
      searchType,
      handleTypeChange,
      page,
      searchText,
      sourceItems,
      searchTypeItems,
      sourceReady,
      glassEnabled: isGlassPageEnabled('search'),
    }
  },
}


</script>

<style lang="less" module>
.container {
  display: flex;
  flex-flow: column nowrap;
}

.header {
  // padding: 5px 0;
  flex: none;
  display: flex;
  flex-flow: row nowrap;
  justify-content: space-between;
}

.glassHeader {
  flex: none;
  display: flex;
  flex-flow: row nowrap;
  justify-content: space-between;
  gap: 12px;
}

.sourceHint {
  flex: none;
  margin: 0 4px 10px;
  padding: 9px 14px;
  border: 0;
  border-radius: var(--fmd-radius-pill);
  background: color-mix(in srgb, var(--fmd-accent) 8%, transparent);
  color: var(--fmd-muted);
  font-size: 11px;
  line-height: 1.4;
}

.main {
  position: relative;
  flex: auto;
  min-height: 0;
}
</style>
