import { type I18n } from '@lyric/plugins/i18n'

declare global {
  interface Window {
    ELECTRON_DISABLE_SECURITY_WARNINGS?: string

    i18n: I18n

    fmdData: Record<string, unknown>

    setTheme: (colors: Record<string, string>) => void
    setLang: (lang?: string) => void
    setLyricColor: (colors: Record<string, string>) => void
    os: 'windows' | 'mac'
  }

  namespace FMD {

  }

}


// declare const ELECTRON_DISABLE_SECURITY_WARNINGS: string
// declare const userApiPath: string
