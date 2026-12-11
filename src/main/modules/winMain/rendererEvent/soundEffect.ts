import { STORE_NAMES } from '@common/constants'
import { WIN_MAIN_RENDERER_EVENT_NAME } from '@common/ipcNames'
import { mainOn, mainHandle } from '@common/mainIpc'
import getStore from '@main/utils/store'

export default () => {
  mainHandle<FMD.SoundEffect.EQPreset[]>(WIN_MAIN_RENDERER_EVENT_NAME.get_sound_effect_eq_preset, async() => {
    return getStore(STORE_NAMES.SOUND_EFFECT).get('eqPreset') as FMD.SoundEffect.EQPreset[] | null ?? []
  })
  mainOn<FMD.SoundEffect.EQPreset[]>(WIN_MAIN_RENDERER_EVENT_NAME.save_sound_effect_eq_preset, ({ params }) => {
    getStore(STORE_NAMES.SOUND_EFFECT).set('eqPreset', params)
  })

  mainHandle<FMD.SoundEffect.ConvolutionPreset[]>(WIN_MAIN_RENDERER_EVENT_NAME.get_sound_effect_convolution_preset, async() => {
    return getStore(STORE_NAMES.SOUND_EFFECT).get('convolutionPreset') as FMD.SoundEffect.ConvolutionPreset[] | null ?? []
  })
  mainOn<FMD.SoundEffect.ConvolutionPreset[]>(WIN_MAIN_RENDERER_EVENT_NAME.save_sound_effect_convolution_preset, ({ params }) => {
    getStore(STORE_NAMES.SOUND_EFFECT).set('convolutionPreset', params)
  })

  // mainHandle<FMD.SoundEffect.PitchShifterPreset[]>(WIN_MAIN_RENDERER_EVENT_NAME.get_sound_effect_pitch_shifter_preset, async() => {
  //   return getStore(STORE_NAMES.SOUND_EFFECT).get('pitchShifterPreset') as FMD.SoundEffect.PitchShifterPreset[] | null ?? []
  // })
  // mainOn<FMD.SoundEffect.PitchShifterPreset[]>(WIN_MAIN_RENDERER_EVENT_NAME.save_sound_effect_pitch_shifter_preset, ({ params }) => {
  //   getStore(STORE_NAMES.SOUND_EFFECT).set('pitchShifterPreset', params)
  // })
}
