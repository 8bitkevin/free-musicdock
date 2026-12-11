import {
  type IAudioMetadata as iAudioMetadata,
} from 'music-metadata/node'

declare global {
  namespace FMD {
    namespace MusicMetadataModule {
      type IAudioMetadata = iAudioMetadata
    }
  }
}
