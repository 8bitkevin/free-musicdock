<template>
  <div ref="dom_menu" :class="$style.menu">
    <ul :class="$style.list" role="toolbar">
      <li v-for="item in menus" :key="item.to" :class="$style.navItem" role="presentation">
        <router-link :class="[$style.link, {[$style.active]: $route.meta.name == item.name}]" role="tab" :aria-selected="$route.meta.name == item.name" :to="item.to" :aria-label="item.tips">
          <span :class="$style.icon" aria-hidden="true">
            <svg version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" :viewBox="item.iconSize" height="22" width="22" space="preserve">
              <use :xlink:href="item.icon" />
            </svg>
          </span>
          <span :class="$style.label">{{ item.tips }}</span>
        </router-link>
      </li>
    </ul>
  </div>
</template>

<script lang="ts">
import { appSetting } from '@renderer/store/setting'
import { useI18n } from '@root/lang'
import { ref, computed } from '@common/utils/vueTools'
import { useIconSize } from '@renderer/utils/compositions/useIconSize'

export default {
  name: 'NavBar',
  setup() {
    const t = useI18n()
    const dom_menu = ref<HTMLElement>()
    const iconSize = useIconSize(dom_menu, 0.32)

    const menus = computed(() => {
      const size = iconSize.value
      return [
        {
          to: '/search',
          tips: t('search'),
          icon: '#icon-search-2',
          iconSize: '0 0 425.2 425.2',
          size,
          name: 'Search',
          enable: true,
        },
        {
          to: '/songList/list',
          tips: t('song_list'),
          icon: '#icon-album',
          iconSize: '0 0 425.2 425.2',
          size,
          name: 'SongList',
          enable: true,
        },
        {
          to: '/leaderboard',
          tips: t('leaderboard'),
          icon: '#icon-leaderboard',
          iconSize: '0 0 425.22 425.2',
          size,
          name: 'Leaderboard',
          enable: true,
        },
        {
          to: '/list',
          tips: t('my_list'),
          icon: '#icon-love',
          iconSize: '0 0 444.87 391.18',
          size,
          name: 'List',
          enable: true,
        },
        {
          to: '/download',
          tips: t('download'),
          icon: '#icon-download-2',
          iconSize: '0 0 425.2 425.2',
          size,
          enable: appSetting['download.enable'],
          name: 'Download',
        },
        {
          to: '/setting',
          tips: t('setting'),
          icon: '#icon-setting',
          iconSize: '0 0 493.23 436.47',
          size,
          enable: true,
          name: 'Setting',
        },
      ].filter(m => m.enable)
    })
    return {
      appSetting,
      menus,
      dom_menu,
    }
  },
}
</script>

<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.menu {
  display: flex;
  flex: auto;
  flex-direction: column;
  padding: 6px 10px 0;
}

.list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
}

/* 设置属于工具项：沉到底部，用短分隔线与主导航拉开层级。 */
.navItem:last-child {
  position: relative;
  margin-top: auto;
  padding-top: 14px;

  &::before {
    position: absolute;
    top: 0;
    left: 50%;
    width: 32px;
    height: 1px;
    background: var(--fmd-edge-dark);
    content: '';
    transform: translateX(-50%);
  }
}

.link {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 64px;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: var(--fmd-radius-md);
  color: var(--fmd-muted);
  text-decoration: none;
  cursor: pointer;
  -webkit-app-region: no-drag;
  transition:
    color 180ms var(--fmd-ease),
    background-color 180ms var(--fmd-ease),
    border-color 180ms var(--fmd-ease),
    box-shadow 220ms var(--fmd-ease),
    transform 240ms var(--fmd-spring);

  &:hover:not(.active) {
    background: var(--fmd-selection);
    color: var(--fmd-foreground);

    .icon { transform: scale(1.07); }
  }

  &:active {
    transform: scale(0.96);
  }

  &.active {
    border-color: color-mix(in srgb, var(--fmd-accent) 22%, transparent);
    background: linear-gradient(
      160deg,
      color-mix(in srgb, var(--fmd-accent) 17%, transparent),
      color-mix(in srgb, var(--fmd-accent) 9%, transparent)
    );
    color: color-mix(in srgb, var(--fmd-accent) 58%, var(--fmd-foreground));
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.16),
      0 6px 16px color-mix(in srgb, var(--fmd-accent) 16%, transparent);

    .icon { transform: scale(1.04); }
    .label { font-weight: 640; }
  }

  &:focus-visible {
    outline: 2px solid var(--fmd-accent);
    outline-offset: 2px;
  }
}

/* 暗色背景会吞掉浅色叠加，选中态需要略高的着色比例。 */
:global([data-theme='dark']) .link.active {
  border-color: color-mix(in srgb, var(--fmd-accent) 30%, transparent);
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--fmd-accent) 24%, transparent),
    color-mix(in srgb, var(--fmd-accent) 13%, transparent)
  );
  color: var(--fmd-accent);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.08),
    0 6px 16px color-mix(in srgb, var(--fmd-accent) 18%, transparent);
}

.icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  transition: transform 240ms var(--fmd-spring);

  svg {
    width: 22px;
    height: 22px;
    fill: currentColor;
  }
}

.label {
  position: relative;
  max-width: 100%;
  overflow: hidden;
  font-size: 11px;
  font-weight: 560;
  letter-spacing: 0.015em;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 960px) {
  .menu { padding-right: 8px; padding-left: 8px; }
  .link { height: 60px; }
  .label { font-size: 10.5px; }
}

@media (prefers-reduced-motion: reduce) {
  .link,
  .icon { transition: none; }

  .link:active { transform: none; }
  .link .icon { transform: none !important; }
}

</style>
