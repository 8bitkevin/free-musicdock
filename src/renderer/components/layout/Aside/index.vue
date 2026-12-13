<template>
  <div :class="[$style.aside, { [$style.fullscreen]: isFullscreen }]">
    <ControlBtns v-if="appSetting['common.controlBtnPosition'] == 'left'" />
    <router-link :class="$style.brand" :to="{ path: '/search' }" aria-label="Free MusicDock" title="Free MusicDock">
      <img :class="$style.mark" :src="brandIcon" alt="" draggable="false">
    </router-link>
    <NavBar />
  </div>
</template>

<script setup>
import { isFullscreen } from '@renderer/store'
import { appSetting } from '@renderer/store/setting'
import brandIcon from '@renderer/assets/images/brand-icon.png'

import ControlBtns from './ControlBtns.vue'
import NavBar from './NavBar.vue'

</script>


<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.aside {
  box-sizing: border-box;
  padding-bottom: 14px;
  -webkit-app-region: drag;
  -webkit-user-select: none;
  display: flex;
  flex-flow: column nowrap;

  &.fullscreen {
    -webkit-app-region: no-drag;
    .brand { display: none; }
  }
}

.brand {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  height: 66px;
  text-decoration: none;
  -webkit-app-region: no-drag;
  outline: none;

  &:focus-visible .mark {
    outline: 2px solid var(--fmd-accent);
    outline-offset: 3px;
  }
}

.mark {
  display: block;
  width: 36px;
  height: 36px;
  border-radius: var(--fmd-radius-sm);
  box-shadow: 0 6px 16px color-mix(in srgb, var(--fmd-foreground) 16%, transparent);
  transition: transform 240ms var(--fmd-spring), box-shadow 240ms var(--fmd-ease);

  .brand:hover & {
    transform: translateY(-1px) scale(1.04);
    box-shadow: 0 9px 22px color-mix(in srgb, var(--fmd-foreground) 22%, transparent);
  }
  .brand:active & {
    transform: scale(0.96);
  }
}

@media (prefers-reduced-motion: reduce) {
  .mark { transition: none; }
  .brand:hover .mark,
  .brand:active .mark { transform: none; }
}

</style>
