<template>
  <div :class="[$style.toolbar, { [$style.fullscreen]: isFullscreen }, appSetting['common.controlBtnPosition'] == 'left' ? $style.controlBtnLeft : $style.controlBtnRight]">
    <div :class="$style.spacer" aria-hidden="true" />
    <div :class="$style.search">
      <SearchInput />
    </div>
    <div v-if="appSetting['common.controlBtnPosition'] == 'left'" :class="$style.signal" aria-hidden="true">
      <i /><i /><i /><i /><i />
    </div>
    <ControlBtns v-else />
  </div>
</template>

<script setup>
import { isFullscreen } from '@renderer/store'
import { appSetting } from '@renderer/store/setting'
import ControlBtns from './ControlBtns.vue'
import SearchInput from './SearchInput.vue'

</script>

<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.toolbar {
  display: grid;
  grid-template-columns: minmax(150px, 1fr) minmax(280px, 440px) minmax(150px, 1fr);
  align-items: center;
  gap: 24px;
  -webkit-app-region: drag;
  z-index: 2;

  &.fullscreen {
    -webkit-app-region: no-drag;
    .signal { display: none; }
  }
}

.spacer {
  min-width: 0;
  -webkit-app-region: drag;
}

.search {
  width: 100%;
  -webkit-app-region: no-drag;
}

.signal {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  height: 24px;
  padding-right: 4px;
  color: var(--fmd-accent);
  opacity: 0.62;

  i {
    width: 2px;
    border-radius: 2px;
    background: currentColor;
    animation: fmd-toolbar-signal 1.8s ease-in-out infinite alternate;
  }
  i:nth-child(1) { height: 6px; animation-delay: -0.8s; }
  i:nth-child(2) { height: 14px; animation-delay: -0.2s; }
  i:nth-child(3) { height: 20px; animation-delay: -1.1s; }
  i:nth-child(4) { height: 11px; animation-delay: -0.5s; }
  i:nth-child(5) { height: 5px; animation-delay: -1.4s; }
}

@keyframes fmd-toolbar-signal {
  to { transform: scaleY(0.45); opacity: 0.45; }
}

@media (max-width: 960px) {
  .toolbar {
    grid-template-columns: minmax(110px, 0.7fr) minmax(240px, 1.5fr) minmax(60px, 0.4fr);
    gap: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .signal i { animation: none; }
}
</style>
