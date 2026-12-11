<template lang="pug">
dt#sync
  | {{ $t('setting__sync') }}
  button(class="help-btn" :aria-label="$t('setting__sync_tip')" @click="openUrl('https://github.com/8bitkevin/free-musicdock/blob/master/FAQ.md')")
    svg-icon(name="help-circle-outline")
dd
  base-checkbox(id="setting_sync_enable" :model-value="appSetting['sync.enable']" :label="$t('setting__sync_enable')" @update:model-value="updateSetting({ 'sync.enable': $event })")

dd
  h3#sync_mode {{ $t('setting__sync_mode') }}
  div
    base-checkbox.gap-left(id="setting_sync_mode_server" :disabled="sync.enable" :model-value="appSetting['sync.mode']" need value="server" :label="$t('setting__sync_mode_server')" @update:model-value="updateSetting({ 'sync.mode': $event })")
    base-checkbox.gap-left(id="setting_sync_mode_client" :disabled="sync.enable" :model-value="appSetting['sync.mode']" need value="client" :label="$t('setting__sync_mode_client')" @update:model-value="updateSetting({ 'sync.mode': $event })")


SyncClient(v-if="sync.mode == 'client'")
SyncServer(v-else)

dd
  h3#sync_webdav {{ $t('setting__sync_webdav') }}
  div
    .p.small {{ $t('setting__sync_webdav_tip') }}
    .p
      base-checkbox(id="setting_sync_webdav_enable" :model-value="appSetting['sync.webdav.enable']" :label="$t('setting__sync_webdav_enable')" @update:model-value="updateSetting({ 'sync.webdav.enable': $event })")
    .p.gap-top
      .p.small {{ $t('setting__sync_webdav_url') }}
      div
        base-input(:class="$style.webdavInput" :model-value="appSetting['sync.webdav.url']" :placeholder="$t('setting__sync_webdav_url_tip')" @update:model-value="setWebDavUrl")
    .p
      .p.small {{ $t('setting__sync_webdav_username') }}
      div
        base-input(:class="$style.webdavInput" :model-value="appSetting['sync.webdav.username']" :placeholder="$t('setting__sync_webdav_username_tip')" @update:model-value="setWebDavUsername")
    .p
      .p.small {{ $t('setting__sync_webdav_password') }}
      div
        base-input(:class="$style.webdavInput" type="password" :model-value="appSetting['sync.webdav.password']" :placeholder="$t('setting__sync_webdav_password_tip')" @update:model-value="setWebDavPassword")
    .p
      .p.small {{ $t('setting__sync_webdav_root') }}
      div
        base-input(:class="$style.webdavInput" :model-value="appSetting['sync.webdav.root']" :placeholder="$t('setting__sync_webdav_root_tip')" @update:model-value="setWebDavRoot")
    .p.gap-top
      base-btn.btn(min :disabled="testing" @click="handleTestWebDav") {{ $t('setting__sync_webdav_test') }}
      base-btn.btn(min :disabled="!status.configured || syncing" @click="handleWebDavSync") {{ $t('setting__sync_webdav_sync') }}
    .p.small(v-if="testMessage") {{ testMessage }}
    .p.small(v-if="statusMessage") {{ statusMessage }}
    .p.small(v-if="status.lastSyncAt") {{ $t('setting__sync_webdav_last', { time: formatTime(status.lastSyncAt) }) }}
    .p.small {{ $t('setting__sync_webdav_pending', { count: status.pending }) }}
    .p.small(v-if="status.peers.length") {{ $t('setting__sync_webdav_peers', { peers: status.peers.join(', ') }) }}

</template>

<script>
import { ref, computed, onMounted, onBeforeUnmount } from '@common/utils/vueTools'
import { sync } from '@renderer/store'
import { openUrl } from '@common/utils/electron'
import { appSetting, updateSetting } from '@renderer/store/setting'
import { getWebDavStatus, onWebDavStatusChange, runWebDavSync, testWebDavConnection } from '@renderer/utils/ipc'
import { useI18n } from '@renderer/plugins/i18n'
import { debounce } from '@common/utils/common'
import SyncServer from './SyncServer.vue'
import SyncClient from './SyncClient.vue'

const emptyStatus = () => ({
  enabled: false,
  configured: false,
  lastSyncAt: 0,
  lastError: null,
  pending: 0,
  peers: [],
  conflicts: 0,
})

export default {
  name: 'SettingSync',
  components: {
    SyncServer,
    SyncClient,
  },
  setup() {
    const t = useI18n()
    const status = ref(emptyStatus())
    const testing = ref(false)
    const syncing = ref(false)
    const testMessage = ref('')

    const refreshStatus = async() => {
      status.value = await getWebDavStatus()
    }

    const unsubscribe = onWebDavStatusChange(({ params }) => {
      status.value = params
    })

    const handleTestWebDav = async() => {
      testing.value = true
      testMessage.value = ''
      try {
        const result = await testWebDavConnection({
          url: appSetting['sync.webdav.url'],
          username: appSetting['sync.webdav.username'],
          password: appSetting['sync.webdav.password'],
          root: appSetting['sync.webdav.root'],
        })
        if (result.ok) {
          testMessage.value = result.message === 'empty'
            ? t('setting__sync_webdav_test_empty')
            : t('setting__sync_webdav_test_ok', { peers: result.peers.join(', ') })
        } else if (result.message === 'invalid-url') {
          testMessage.value = t('setting__sync_webdav_invalid_url')
        } else if (result.message === 'invalid-root') {
          testMessage.value = t('setting__sync_webdav_invalid_root')
        } else {
          testMessage.value = t('setting__sync_webdav_test_failed', { message: result.message })
        }
      } catch (err) {
        testMessage.value = t('setting__sync_webdav_test_failed', {
          message: err instanceof Error ? err.message : String(err),
        })
      } finally {
        testing.value = false
      }
    }

    const handleWebDavSync = async() => {
      syncing.value = true
      try {
        status.value = await runWebDavSync()
      } finally {
        syncing.value = false
      }
    }

    const setWebDavUrl = debounce((value) => {
      updateSetting({ 'sync.webdav.url': value.trim() })
    }, 500)
    const setWebDavUsername = debounce((value) => {
      updateSetting({ 'sync.webdav.username': value.trim() })
    }, 500)
    const setWebDavPassword = debounce((value) => {
      updateSetting({ 'sync.webdav.password': value })
    }, 500)
    const setWebDavRoot = debounce((value) => {
      updateSetting({ 'sync.webdav.root': value.trim() })
    }, 500)

    const formatTime = (timestamp) => {
      if (!timestamp) return ''
      return new Date(timestamp).toLocaleString()
    }

    const statusMessage = computed(() => {
      const error = status.value.lastError
      if (!error) return ''
      if (error === 'not-configured') return t('setting__sync_webdav_not_configured')
      if (error === 'database-not-ready') return t('setting__sync_webdav_database_not_ready')
      return t('setting__sync_webdav_error', { message: error })
    })

    onMounted(() => {
      void refreshStatus()
    })
    onBeforeUnmount(unsubscribe)

    return {
      appSetting,
      updateSetting,
      sync,
      openUrl,
      status,
      testing,
      syncing,
      testMessage,
      statusMessage,
      handleTestWebDav,
      handleWebDavSync,
      setWebDavUrl,
      setWebDavUsername,
      setWebDavPassword,
      setWebDavRoot,
      formatTime,
    }
  },
}
</script>

<style lang="less" module>
.webdavInput {
  min-width: 380px;
}
</style>
