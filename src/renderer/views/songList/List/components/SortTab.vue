<template>
  <GlassSegmented
    :class="$style.tab"
    :items="items"
    :value="sortId"
    :aria-label="$t('songlist__sort')"
    @update:value="handleToggle"
  />
</template>

<script setup>
import { computed, watch, shallowReactive } from '@common/utils/vueTools'
import { sortList } from '@renderer/store/songList/state'
import { useRouter, useRoute } from '@common/utils/vueRouter'
import GlassSegmented from '@renderer/components/glass/GlassSegmented.vue'

const props = defineProps({
  source: {
    type: String,
    required: true,
  },
  tagId: {
    type: String,
    required: true,
  },
  sortId: {
    type: String,
    default: '',
  },
})

const router = useRouter()
const route = useRoute()

const list = shallowReactive([])
const items = computed(() => list.map(item => ({
  value: item.id,
  label: item.name,
})))

const handleToggle = (id) => {
  void router.replace({
    path: route.path,
    query: {
      source: props.source,
      tagId: props.tagId,
      sortId: id,
    },
  })
}
watch(() => props.source, async(source) => {
  // const source = (await getLeaderboardSetting()).source as FMD.OnlineSource
  if (!source) return
  let _list = sortList[source] ?? []
  list.splice(0, list.length, ..._list)
  if (!props.sortId && list.length) handleToggle(list[0].id)
  // console.log(list)
}, {
  immediate: true,
})
</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.tab {
  flex: none;
  font-size: 12px;
}
</style>
