const hasValue = (env, name) => typeof env[name] === 'string' && env[name].trim().length > 0
const hasAny = (env, names) => names.some(name => hasValue(env, name))
const hasAll = (env, names) => names.every(name => hasValue(env, name))

const assertReleaseSigning = (target, env = process.env) => {
  if (target !== 'win' && target !== 'mac') throw new Error(`Unsupported release target: ${target}`)
  const certificate = target === 'win' ? ['CSC_LINK', 'WIN_CSC_LINK'] : ['CSC_LINK']
  const certificatePassword = target === 'win' ? ['CSC_KEY_PASSWORD', 'WIN_CSC_KEY_PASSWORD'] : ['CSC_KEY_PASSWORD']
  if (!hasAny(env, certificate) || !hasAny(env, certificatePassword)) {
    throw new Error(`${target} release requires a signing certificate and password (CSC_LINK/CSC_KEY_PASSWORD).`)
  }
  if (target !== 'mac') return

  const appStoreConnectApi = hasAll(env, ['APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'])
  const appleId = hasAll(env, ['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'])
  const keychainProfile = hasAll(env, ['APPLE_KEYCHAIN', 'APPLE_KEYCHAIN_PROFILE'])
  if (!appStoreConnectApi && !appleId && !keychainProfile) {
    throw new Error('macOS release requires a complete Apple notarization credential set.')
  }
}

if (require.main === module) {
  const targetArg = process.argv.slice(2).find(arg => arg.startsWith('target='))
  try {
    assertReleaseSigning(targetArg?.slice('target='.length))
    console.log('Release signing credentials are present.')
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

module.exports = { assertReleaseSigning }
