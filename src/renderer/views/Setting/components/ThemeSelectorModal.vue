<template>
  <material-modal :show="modelValue" bg-close="bg-close" teleport="#view" max-width="min(600px, 88%)" @close="$emit('update:modelValue', false)">
    <main :class="$style.main">
      <h2>{{ $t('theme_selector_modal__title') }}</h2>
      <div class="scroll" :class="$style.content">
        <div>
          <h3>{{ $t('theme_selector_modal__light_title') }}</h3>
          <ul :class="$style.theme">
            <li
              v-for="theme in themeInfo.themeLights" :key="theme.id"
              :aria-label="theme.name"
              :class="[$style.item, {[$style.active]: appSetting['theme.lightId'] == theme.id}]" @click="setLightId(theme.id)"
            >
              <ThemePreview :scene="theme.scene" :image="theme.image" />
              <label>{{ theme.name }}</label>
            </li>
          </ul>
        </div>
        <div>
          <h3>{{ $t('theme_selector_modal__dark_title') }}</h3>
          <ul :class="$style.theme">
            <li
              v-for="theme in themeInfo.themeDarks" :key="theme.id"
              :aria-label="theme.name"
              :class="[$style.item, {[$style.active]: appSetting['theme.darkId'] == theme.id}]" @click="setDarkId(theme.id)"
            >
              <ThemePreview :scene="theme.scene" :image="theme.image" />
              <label>{{ theme.name }}</label>
            </li>
          </ul>
        </div>
      </div>
      <div :class="$style.note">
        <p>{{ $t('theme_selector_modal__title_tip') }}</p>
      </div>
    </main>
  </material-modal>
</template>

<script>
import { markRaw, reactive, watch } from '@common/utils/vueTools'
import { appSetting, updateSetting } from '@renderer/store/setting'
import { applyTheme, getThemes, buildBgUrl } from '@renderer/store/utils'
import { resolveScene } from '@renderer/core/ui/scene'
import ThemePreview from '@renderer/components/glass/ThemePreview.vue'

export default {
  name: 'ThemeSelectorModal',
  components: {
    ThemePreview,
  },
  props: {
    modelValue: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['update:modelValue'],
  setup(props) {
    const themeInfo = reactive({
      themeLights: [],
      themeDarks: [],
    })
    let dataPath = ''

    watch(() => props.modelValue, (val) => {
      if (!val) return
      getThemes((info) => {
        const themes = [...info.themes, ...info.userThemes]
        const lights = []
        const darks = themes.filter(t => {
          if (t.isDark) return true
          lights.push(t)
          return false
        })
        dataPath = info.dataPath
        // 每一项带自己的场景，缩略图即实际效果
        const toItems = list => markRaw(list.map(t => {
          return {
            id: t.id,
            // @ts-expect-error 自定义主题才有 name
            name: t.isCustom ? t.name : window.i18n.t('theme_' + t.id),
            scene: resolveScene(t),
            image: t.isCustom && t.config.extInfo['--background-image'] != 'none'
              ? buildBgUrl(t.config.extInfo['--background-image'], info.dataPath)
              : '',
          }
        }))
        themeInfo.themeLights = toItems(lights)
        themeInfo.themeDarks = toItems(darks)
      })
    })

    const setLightId = (id) => {
      if (appSetting['theme.lightId'] == id) return
      updateSetting({ 'theme.lightId': id })
      if (appSetting['theme.id'] == 'auto') applyTheme('auto', id, appSetting['theme.darkId'], dataPath)
    }
    const setDarkId = (id) => {
      if (appSetting['theme.darkId'] == id) return
      updateSetting({ 'theme.darkId': id })
      if (appSetting['theme.id'] == 'auto') applyTheme('auto', appSetting['theme.lightId'], id, dataPath)
    }
    return {
      appSetting,
      themeInfo,
      setLightId,
      setDarkId,
    }
  },
}
</script>

<style lang="less" module>
@import '@renderer/assets/styles/layout.less';
.main {
  min-width: 340px;
  min-height: 0;
  display: flex;
  flex-flow: column nowrap;
  justify-content: center;
  min-height: 0;
  h2 {
    flex: none;
    font-size: 16px;
    color: var(--fmd-foreground);
    line-height: 1.3;
    text-align: center;
    padding: 18px 20px 4px;
  }
  h3 {
    color: var(--fmd-faint);
    padding-bottom: 12px;
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
}
.content {
  flex: auto;
  padding: 16px 20px 6px;
  display: flex;
  flex-flow: column nowrap;
  gap: 18px;
}
.theme {
  display: flex;
  flex-flow: row wrap;
  gap: 16px 14px;

  .item {
    display: flex;
    flex-flow: column nowrap;
    align-items: center;
    width: 124px;
    color: var(--fmd-muted);
    cursor: pointer;
    transition: color .2s ease, transform .3s var(--fmd-ease);

    &:hover {
      color: var(--fmd-foreground);
      transform: translateY(-2px);
    }

    &.active {
      color: var(--fmd-foreground);
      &:hover { transform: none; }
    }
    // 选中态用"高光色"描边：主题色描在同类缩略图上会糊掉
    &.active > :first-child {
      outline: 2px solid var(--fmd-hi);
      outline-offset: 3px;
    }

    label {
      width: 100%;
      margin-top: 10px;
      overflow: hidden;
      font-size: 12px;
      font-weight: 600;
      text-align: center;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}

.note {
  padding: 6px 20px 16px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--fmd-faint);
}
</style>
