import { Device, DeviceProcess } from 'bare-device'

interface LaunchOptions {
  device: Device
  host: string
  /** The output directory of the build. */
  out: string
  /** The path of the app that was built. */
  app: string
  name: string
  identifier: string
  /** The port the server listens on. */
  port: number
  /** The arguments to launch the app with. Defaults to `[]`. */
  args?: string[]
}

/**
 * Install and launch `app` on `device`. Resolves with `null` if `device` cannot launch apps.
 */
declare function launch(opts: LaunchOptions): Promise<DeviceProcess | null>

declare namespace launch {
  export { type LaunchOptions }
}

export = launch
