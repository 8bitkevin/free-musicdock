<template>
  <div :class="[$style.aside, { [$style.fullscreen]: isFullscreen }]">
    <ControlBtns v-if="appSetting['common.controlBtnPosition'] == 'left'" />
    <div :class="$style.brand" aria-label="Free MusicDock">
      <div :class="$style.mark" aria-hidden="true">
        <i /><i /><i /><i />
      </div>
    </div>
    <NavBar />
  </div>
</template>

<script setup>
import { isFullscreen } from '@renderer/store'
import { appSetting } from '@renderer/store/setting'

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
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 66px;
  color: var(--fmd-foreground);
}

.mark {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  width: 36px;
  height: 36px;
  border: 1px solid var(--fmd-edge);
  border-radius: var(--fmd-radius-sm);
  background: linear-gradient(145deg, color-mix(in srgb, var(--fmd-accent) 82%, #fff), var(--fmd-accent));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.45),
    0 7px 18px color-mix(in srgb, var(--fmd-accent) 24%, transparent);
  transform: rotate(-5deg);

  i {
    display: block;
    width: 2px;
    border-radius: 2px;
    background: #fff;
    opacity: 0.92;
  }
  i:nth-child(1) { height: 7px; }
  i:nth-child(2) { height: 16px; }
  i:nth-child(3) { height: 11px; }
  i:nth-child(4) { height: 19px; }
}

</style>
