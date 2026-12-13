<template>
  <teleport to="#root">
    <ul ref="dom_menu" :class="$style.list" :style="menuStyles" role="toolbar" :aria-hidden="!modelValue">
      <li
        v-for="item in menus"
        v-show="!item.hide && (item.action == 'download' ? appSetting['download.enable'] : true)"
        :key="item.action"
        :class="$style.listItem"
        role="tab"
        tabindex="0"
        :aria-label="item[itemName]"
        ignore-tip
        :disabled="item.disabled ? true : null"
        @click="menuClick(item)"
      >
        {{ item[itemName] }}
      </li>
    </ul>
  </teleport>
</template>

<script>
import { computed } from '@common/utils/vueTools'
import useMenuLocation from '@renderer/utils/compositions/useMenuLocation'

import { appSetting } from '@renderer/store/setting'


export default {
  name: 'MenuToolBar',
  props: {
    modelValue: {
      type: Boolean,
      required: true,
    },
    xy: {
      type: Object,
      required: true,
    },
    menus: {
      type: Array,
      default() {
        return []
      },
    },
    itemName: {
      type: String,
      default: 'name',
    },
  },
  emits: ['update:modelValue', 'menu-click'],
  setup(props, { emit }) {
    const visible = computed(() => props.modelValue)
    const location = computed(() => props.xy)

    const onHide = () => {
      emit('update:modelValue', false)
      menuClick(null)
    }

    const { dom_menu, menuStyles } = useMenuLocation({
      visible,
      location,
      onHide,
    })

    const menuClick = (item) => {
      if (item?.disabled) return
      emit('menu-click', item)
    }

    return {
      dom_menu,
      menuStyles,
      menuClick,
      appSetting,
    }
  },
}
</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.list {
  font-size: 12.5px;
  position: absolute;
  opacity: 0;
  transform: scale(0);
  transform-origin: 0 0 0;
  transition: .14s ease;
  transition-property: transform, opacity;
  padding: 5px;
  border-radius: var(--fmd-radius-md);
  background: var(--fmd-sheet-skin);
  -webkit-backdrop-filter: var(--fmd-sheet-frost);
  backdrop-filter: var(--fmd-sheet-frost);
  box-shadow:
    var(--fmd-sheet-light),
    0 18px 44px -14px var(--fmd-shadow),
    0 2px 6px var(--fmd-shadow-near);
  z-index: 10;
  overflow: hidden;
  // will-change: transform;
}
.listItem {
  cursor: pointer;
  min-width: 132px;
  line-height: 30px;
  color: var(--fmd-foreground);
  padding: 0 14px;
  border-radius: calc(var(--fmd-radius-sm) * 0.6);
  text-align: left;
  outline: none;
  transition: background-color .12s ease, color .12s ease;
  box-sizing: border-box;
  .mixin-ellipsis-1();

  + .listItem {
    margin-top: 1px;
  }

  // 悬停即"光"：暗色下亮白、亮色下着墨，与导航选中项同一种语言
  &:hover {
    background: var(--fmd-hi-skin);
    color: var(--fmd-hi-ink);
  }
  &:active {
    background: var(--fmd-hi-2);
    color: var(--fmd-hi-ink);
  }

  &[disabled] {
    cursor: default;
    opacity: .4;
    &:hover {
      background: none;
      color: var(--fmd-foreground);
    }
  }
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .list {
    background: var(--fmd-surface-solid);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

</style>
