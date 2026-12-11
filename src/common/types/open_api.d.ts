declare namespace FMD {
  namespace OpenAPI {
    interface Status {
      status: boolean
      message: string
      address: string
      token: string
      readToken: string
    }
    interface EnableServer {
      enable: boolean
      port: string
      bindLan: boolean
      token?: string
      readToken?: string
    }

    interface ActionBase <A> {
      action: A
    }
    interface ActionData<A, D> extends ActionBase<A> {
      data: D
    }
    type Action<A, D = undefined> = D extends undefined ? ActionBase<A> : ActionData<A, D>

    type Actions = Action<'status'>
    | Action<'enable', EnableServer>
    | Action<'regenerate'>
    | Action<'revoke'>

  }
}
