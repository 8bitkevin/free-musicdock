<template lang="pug">
dt#sync {{ $t('setting__open_api') }}
dd.gap-top
  div
    .p
      base-checkbox(id="setting_open_api_enable" :model-value="appSetting['openAPI.enable']" :label="$t('setting__open_api_enable')" @update:model-value="updateSetting({ 'openAPI.enable': $event })")
    .p.gap-top
      base-checkbox(id="setting_open_api_bind_lan" :model-value="appSetting['openAPI.bindLan']" :label="$t('setting__open_api_bind_lan')" @update:model-value="updateSetting({ 'openAPI.bindLan': $event })")
    .p.gap-top.small
      | {{ $t('setting__open_api_address') }}
      span.select {{ openAPI.address }}
    .p.small(v-if="openAPI.message") {{ openAPI.message }}
    .p
      .p.small {{ $t('setting__open_api_port') }}
      div
        base-input.gap-left(:class="$style.portInput" :model-value="appSetting['openAPI.port']" type="number" :placeholder="$t('setting__open_api_port_tip')" @update:model-value="setPort")

dd.gap-top
  div
    .p.small(v-if="appSetting['openAPI.token']")
      | {{ $t('setting__open_api_token') }}
      div(:class="$style.tokenRow")
        span.select(:class="$style.tokenValue") {{ appSetting['openAPI.token'] }}
        strong.hover.underline(@click="copyToken(appSetting['openAPI.token'])") {{ $t('setting__open_api_token_copy') }}
    .p.small(v-if="appSetting['openAPI.readToken']")
      | {{ $t('setting__open_api_token_readonly') }}
      div(:class="$style.tokenRow")
        span.select(:class="$style.tokenValue") {{ appSetting['openAPI.readToken'] }}
        strong.hover.underline(@click="copyToken(appSetting['openAPI.readToken'])") {{ $t('setting__open_api_token_copy') }}
    .p.small {{ $t('setting__open_api_token_tip') }}
    .p(v-if="appSetting['openAPI.enable']")
      strong.hover.underline(@click="regenerate") {{ $t('setting__open_api_token_regenerate') }}

dd.gap-top
  div
    .p
      | {{ $t('setting__open_api_tip') }}
      strong.hover.underline(aria-label="https://github.com/8bitkevin/free-musicdock/blob/master/FAQ.md" @click="openUrl('https://github.com/8bitkevin/free-musicdock/blob/master/FAQ.md')") {{ $t('setting__open_api_tip_link') }}
</template>

<script>
// import { computed } from '@common/utils/vueTools'
import { openAPI } from '@renderer/store'
import { openUrl, clipboardWriteText } from '@common/utils/electron'
import { appSetting, updateSetting } from '@renderer/store/setting'
import { sendOpenAPIAction } from '@renderer/utils/ipc'
import { debounce } from '@common/utils'

export default {
  name: 'SettingOpenAPI',
  setup() {
    const setPort = debounce(port => {
      updateSetting({ 'openAPI.port': port.trim() })
    }, 500)

    const copyToken = (token) => {
      clipboardWriteText(token)
    }

    const regenerate = async() => {
      const status = await sendOpenAPIAction({ action: 'regenerate' })
      openAPI.message = status.message
    }

    return {
      appSetting,
      updateSetting,
      openAPI,
      openUrl,
      copyToken,
      regenerate,
      setPort,
    }
  },
}
</script>

<style lang="less" module>
@import '@renderer/assets/styles/layout.less';
.portInput[disabled], .hostInput[disabled] {
  opacity: .8 !important;
}
.tokenRow {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.tokenValue {
  font-family: monospace;
  word-break: break-all;
  user-select: text;
}
</style>
