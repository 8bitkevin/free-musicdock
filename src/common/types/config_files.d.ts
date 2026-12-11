declare namespace FMD {
  namespace ConfigFile {
    interface MyListInfoPart {
      type: 'playListPart_v2'
      data: FMD.List.MyDefaultListInfoFull | FMD.List.MyLoveListInfoFull | FMD.List.UserListInfoFull
    }

  }
}
