<template>
  <transition enter-active-class="animated-fast fadeIn" leave-active-class="animated-fast fadeOut">
    <div v-show="props.visible" :class="$style.noitem">
      <div v-if="appSetting['search.isShowHotSearch'] || (appSetting['search.isShowHistorySearch'] && historyList.length)" class="scroll" :class="$style.noitemListContainer">
        <dl v-if="appSetting['search.isShowHotSearch']" :class="[$style.noitemList, $style.noitemHotSearchList]">
          <dt :class="$style.noitemListTitle">{{ $t('search__hot_search') }}</dt>
          <dd v-for="(item, index) in hotSearchList" :key="index" :class="$style.noitemListItem" @click="handleSearch(item)">{{ item }}</dd>
        </dl>
        <dl v-if="appSetting['search.isShowHistorySearch'] && historyList.length" :class="$style.noitemList">
          <dt :class="$style.noitemListTitle">
            <span>{{ $t('history_search') }}</span><span :class="$style.historyClearBtn" :aria-label="$t('history_clear')" @click="clearHistoryList">
              <svg version="1.1" xmlns="http://www.w3.org/2000/svg" xlink="http://www.w3.org/1999/xlink" height="100%" viewBox="0 0 512 512" space="preserve">
                <use xlink:href="#icon-eraser" />
              </svg></span>
          </dt>
          <dd v-for="(item, index) in historyList" :key="index + item" :class="$style.noitemListItem" :aria-label="$t('history_remove')" @contextmenu="removeHistoryWord(index)" @click="handleSearch(item)">{{ item }}</dd>
        </dl>
      </div>
      <div v-else :class="$style.noitem_label">
        <div :class="$style.orb" aria-hidden="true">
          <div :class="$style.disc">
            <svg viewBox="0 0 24 24"><path d="M9 18.2a3.2 3.2 0 1 1-2-2.96V6.8a1 1 0 0 1 .76-.97l9-2.2A1 1 0 0 1 18 4.6v10.5a3.2 3.2 0 1 1-2-2.96V7.75l-7 1.71v8.74Z" /></svg>
          </div>
        </div>
        <span :class="$style.kicker">FREE MUSICDOCK</span>
        <p>{{ $t('search__welcome') }}</p>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { watch, shallowRef } from '@common/utils/vueTools'
import { historyList } from '@renderer/store/search/state'
import { getHistoryList, removeHistoryWord, clearHistoryList } from '@renderer/store/search/action'
import { getList } from '@renderer/store/hotSearch'
import { appSetting } from '@renderer/store/setting'
import { useRouter } from '@common/utils/vueRouter'

const props = defineProps({
  visible: Boolean,
  source: {
    type: String,
    required: true,
  },
})

const hotSearchList = shallowRef([])

if (appSetting['search.isShowHotSearch']) {
  watch(() => props.visible, (visible) => {
    if (!visible) return
    void getList(props.source).then(list => {
      hotSearchList.value = list
    })
  }, {
    immediate: true,
  })

  watch(() => props.source, (source) => {
    if (!props.visible) return
    void getList(source).then(list => {
      if (source != props.source) return
      hotSearchList.value = list
    })
  })
}

if (appSetting['search.isShowHistorySearch']) {
  void getHistoryList()
}

const router = useRouter()
const handleSearch = (text) => {
  void router.replace({
    path: '/search',
    query: {
      text,
    },
  })
}

</script>

<style lang="less" module>
@import '@renderer/assets/styles/layout.less';

.noitem {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  width: 100%;
  overflow: hidden;
  display: flex;
  flex-flow: column nowrap;
  // justify-content: center;
}
.noitemListContainer {
  box-sizing: border-box;
  width: 100%;
  padding: 32px;
  min-height: 250px;
  max-height: 100%;
}
.noitemList {
  max-width: 920px;
  margin: 0 auto;
  +.noitemList {
    margin-top: 24px;
  }
}
.noitemHotSearchList {
  min-height: 106px;
}
.noitemListTitle {
  padding: 5px 5px 12px;
  color: var(--fmd-foreground);
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.02em;
}
.noitemListItem {
  display: inline-block;
  margin: 4px;
  padding: 9px 14px;
  border: 0;
  border-radius: var(--fmd-radius-pill);
  background: var(--fmd-selection);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.22);
  color: var(--fmd-muted);
  cursor: pointer;
  .mixin-ellipsis-1();
  max-width: 180px;
  font-size: 12px;
  transition: color 180ms var(--fmd-ease), background-color 180ms var(--fmd-ease), transform 220ms var(--fmd-spring);
  &:hover {
    background: var(--fmd-panel-hover);
    color: var(--fmd-foreground);
    transform: translateY(-2px);
  }
  &:active { transform: scale(0.95); }
}
.historyClearBtn {
  padding: 0 5px;
  margin-left: 5px;
  color: var(--color-font-label);
  cursor: pointer;
  transition: @transition-normal;
  transition-property: color, opacity;
  opacity: .3;
  &:hover {
    color: var(--color-primary-font-hover);
    opacity: .8;
  }
  &:active {
    color: var(--color-primary-font-active);
    opacity: 1;
  }
  svg {
    vertical-align: middle;
    width: 15px;
  }
}

.noitem_label {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-bottom: 36px;

  p {
    margin-top: 10px;
    color: var(--fmd-foreground);
    font-size: clamp(24px, 3vw, 36px);
    font-weight: 710;
    letter-spacing: -0.055em;
    text-align: center;
  }
}

.orb {
  position: relative;
  display: grid;
  place-items: center;
  width: 168px;
  height: 168px;
  margin-bottom: 22px;
  border: 1px solid var(--fmd-edge);
  border-radius: 50%;
  box-shadow: inset 0 0 40px rgb(255 255 255 / 0.1);
  animation: fmd-search-float 6s ease-in-out infinite;

  &::before,
  &::after {
    position: absolute;
    border-radius: 50%;
    content: '';
  }
  &::before {
    inset: 14px;
    border: 1px dashed color-mix(in srgb, var(--fmd-accent) 28%, transparent);
    animation: fmd-search-spin 24s linear infinite;
  }
  &::after {
    top: 17px;
    right: 28px;
    width: 10px;
    height: 10px;
    background: var(--fmd-accent);
    box-shadow: 0 0 18px var(--fmd-accent);
  }
}

.disc {
  display: grid;
  place-items: center;
  width: 112px;
  height: 112px;
  border: 1px solid rgb(255 255 255 / 0.5);
  border-radius: 50%;
  background:
    radial-gradient(circle at 32% 24%, rgb(255 255 255 / 0.6), transparent 36%),
    linear-gradient(145deg, color-mix(in srgb, var(--fmd-accent) 58%, #fff), var(--fmd-accent));
  box-shadow:
    inset 0 1px 1px rgb(255 255 255 / 0.62),
    inset 0 -12px 28px rgb(0 0 0 / 0.12),
    0 22px 46px color-mix(in srgb, var(--fmd-accent) 28%, transparent);

  svg {
    width: 40px;
    height: 40px;
    fill: #fff;
    filter: drop-shadow(0 3px 6px rgb(0 0 0 / 0.16));
  }
}

.kicker {
  color: var(--fmd-muted);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.28em;
}

@keyframes fmd-search-float {
  50% { transform: translateY(-8px) rotate(2deg); }
}

@keyframes fmd-search-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .orb,
  .orb::before,
  .noitemListItem { animation: none; transition: none; }
}
</style>
