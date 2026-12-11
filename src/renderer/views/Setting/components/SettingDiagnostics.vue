<template lang="pug">
dt#diagnostics {{ $t('setting__diagnostics') }}
dd
  .p.small {{ $t('setting__diagnostics_tip') }}
  .p
    base-btn(min :disabled="loading" @click="refresh") {{ $t('setting__diagnostics_refresh') }}
    base-btn.gap-left(min :disabled="exporting" @click="handleExport") {{ $t('setting__diagnostics_export') }}
  .p.small(v-if="message") {{ message }}
  .p.small(v-if="error") {{ error }}

dd(v-if="snapshot")
  h3 {{ $t('setting__diagnostics_app') }}
  .p.small {{ appLine }}

  h3#diagnostics_database {{ $t('setting__diagnostics_database') }}
  .p.small {{ database.line }}
  .p.small(v-if="database.countsLine") {{ database.countsLine }}
  .p.small(v-if="database.error") {{ database.error }}

  h3#diagnostics_source {{ $t('setting__diagnostics_source') }}
  .p.small(v-if="!sourceRows.length") {{ $t('setting__diagnostics_source_empty') }}
  .p.small(v-for="item in sourceRows" :key="item.providerId") {{ item.label }}

  h3#diagnostics_errors {{ $t('setting__diagnostics_errors') }}
  .p.small(v-if="!snapshot.recentErrors.length") {{ $t('setting__diagnostics_errors_empty') }}
  .p.small(v-for="(item, index) in snapshot.recentErrors" :key="index") [{{ item.at }}] {{ item.message }}

  h3#diagnostics_sync {{ $t('setting__diagnostics_sync') }}
  .p.small {{ $t('setting__diagnostics_sync_count', { count: snapshot.sync.conflictCount }) }}
  .p.small(v-if="!snapshot.sync.recentConflicts.length") {{ $t('setting__diagnostics_sync_empty') }}
  .p.small(v-for="(item, index) in snapshot.sync.recentConflicts" :key="index") {{ item.entity }} · {{ item.entityId }} · {{ formatTime(item.detectedAt) }}

  h3#diagnostics_crash {{ $t('setting__diagnostics_crash') }}
  .p
    base-checkbox(
      id="setting_diagnostics_crash_report"
      :model-value="appSetting['diagnostics.crashReport']"
      :label="$t('setting__diagnostics_crash_enable')"
      @update:model-value="updateSetting({ 'diagnostics.crashReport': $event })"
    )
  .p.small {{ $t('setting__diagnostics_crash_tip') }}
  .p.small(v-if="snapshot.crashReporting.lastCrashAt") {{ $t('setting__diagnostics_crash_last', { time: formatTime(Date.parse(snapshot.crashReporting.lastCrashAt)) }) }}
</template>

<script>
import { computed, ref, onMounted } from '@common/utils/vueTools'
import { useI18n } from '@root/lang'
import { appSetting, updateSetting } from '@renderer/store/setting'
import { getDiagnosticsSnapshot, exportDiagnostics } from '@renderer/utils/ipc'
import { BUILTIN_SOURCE_NAMES, sourceHealth } from '@renderer/core/music/sourceHealth'

const MAX_PROVIDER_ID_LENGTH = 64

const formatBytes = (size) => {
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = size
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

export default {
  name: 'SettingDiagnostics',
  setup() {
    const t = useI18n()
    const snapshot = ref(null)
    const loading = ref(false)
    const exporting = ref(false)
    const message = ref('')
    const error = ref('')

    const collectSources = () => sourceHealth.snapshots().map(item => ({
      providerId: item.providerId.slice(0, MAX_PROVIDER_ID_LENGTH),
      status: item.status,
      successRate: Math.min(1, Math.max(0, item.successRate)),
      p95LatencyMs: Math.max(0, item.p95LatencyMs),
      consecutiveFailures: Math.max(0, item.consecutiveFailures),
      lastErrorCode: item.lastErrorCode ? String(item.lastErrorCode).slice(0, MAX_PROVIDER_ID_LENGTH) : null,
    }))

    const refresh = async() => {
      loading.value = true
      error.value = ''
      try {
        const data = await getDiagnosticsSnapshot()
        snapshot.value = { ...data, sources: collectSources() }
      } catch (err) {
        error.value = err instanceof Error ? err.message : String(err)
      } finally {
        loading.value = false
      }
    }

    const handleExport = async() => {
      exporting.value = true
      message.value = ''
      error.value = ''
      try {
        const result = await exportDiagnostics(collectSources())
        if (!result.canceled && result.path) {
          message.value = t('setting__diagnostics_exported', { path: result.path })
        }
      } catch (err) {
        error.value = err instanceof Error ? err.message : String(err)
      } finally {
        exporting.value = false
      }
    }

    const appLine = computed(() => {
      const app = snapshot.value?.app
      if (!app) return ''
      return `Free MusicDock ${app.version} · Electron ${app.electron} · Chrome ${app.chrome} · ${app.platform}/${app.arch}`
    })

    const database = computed(() => {
      const info = snapshot.value?.database
      if (!info) return { line: '', countsLine: '', error: '' }
      const status = info.ready
        ? t('setting__diagnostics_database_ready')
        : t('setting__diagnostics_database_missing')
      const line = `${status} · schema v${info.schemaVersion} · ${formatBytes(info.sizeBytes)} · ${info.integrity}`
      const counts = Object.entries(info.counts)
        .map(([name, count]) => `${name}: ${count}`)
        .join(' · ')
      return { line, countsLine: counts, error: info.error ?? '' }
    })

    const sourceRows = computed(() => {
      const sources = snapshot.value?.sources ?? []
      return sources.map(item => {
        const name = BUILTIN_SOURCE_NAMES[item.providerId] ?? item.providerId
        const status = item.status === 'down'
          ? t('setting__basic_source_status_unavailable')
          : item.status === 'degraded'
            ? t('setting__basic_source_status_degraded')
            : t('setting__basic_source_status_success')
        return { providerId: item.providerId, label: `${name}：${status}` }
      })
    })

    const formatTime = (timestamp) => {
      if (!Number.isFinite(timestamp) || timestamp <= 0) return '-'
      return new Date(timestamp).toLocaleString()
    }

    onMounted(() => {
      void refresh()
    })

    return {
      snapshot,
      loading,
      exporting,
      message,
      error,
      appSetting,
      updateSetting,
      appLine,
      database,
      sourceRows,
      formatTime,
      refresh,
      handleExport,
    }
  },
}
</script>
