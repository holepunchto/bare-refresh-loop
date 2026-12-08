import { type AbortSignal } from 'bare-abort-controller'
import build = require('bare-build')
import { AppDevice, DeviceProcess } from 'bare-device'
import { Report } from 'bare-refresh'
import RefreshServer from 'bare-refresh/server'
import { LaunchOptions } from './lib/launch'

/** A transport such as `bare-refresh-transport-tcp`. */
interface Transport {
  /** The specifier of the function the application connects with. */
  client: string
  /** Accept connections on `port` for `server`, returning something that can be closed. */
  listen(server: RefreshServer, opts: { port: number }): { close(): void }
}

interface LoopOptions {
  /** The path of the entry of the application. */
  entry: string
  /** The directory of the application. Defaults to the directory of `entry`. */
  base?: string
  /** The host to build for. Defaults to this machine. */
  host?: string
  /**
   * The device to run on, or its name. Defaults to a device of `host` that is already running.
   */
  device?: AppDevice | string | null
  /** The port the server listens on. Defaults to `9000`. */
  port?: number
  /**
   * The address the application connects to. Defaults to the address the device reaches this
   * machine at, as `reverse()` of `bare-device` resolves with.
   */
  address?: string
  name: string
  identifier: string
  /** The runtime to build the app with, as a specifier or as the module it names. */
  runtime: string | object
  /** Defaults to `<base>/.refresh`. */
  staging?: string
  /** The output directory, which `bare-build` writes a directory for the platform into. Defaults to `<base>/out-dev`. */
  out?: string
  transport: Transport
  /** Modules to leave out of the bundle, as the host provides them. */
  builtins?: string[]
  /**
   * Functions to pass every bundle of the application through, in order, as `transforms` of
   * `bare-build`. They are not applied to the host, which takes them from `build`.
   */
  transforms?: build.Transform[]
  /**
   * Read the source of the module at `url`, or `null` if there is none, such as for an entry that
   * is never written to disk. Used both to pack the application and to link its addons. Defaults
   * to reading the file.
   */
  readModule?: build.BuildOptions['readModule']
  /** List the files under the prefix `url`. Defaults to listing the directory. */
  listPrefix?: build.BuildOptions['listPrefix']
  /** Resolve the module at `url`. Defaults to its real path, following symbolic links. */
  resolveModule?: build.BuildOptions['resolveModule']
  /**
   * Extensions to type and store modules by in place of their own, such as `{ '.jsx': '.js' }`.
   * Used both to pack the application and to link its addons.
   */
  aliases?: build.BuildOptions['aliases']
  /**
   * Modules to run before `entry` inside the application, such as a refresh runtime that must see
   * the same modules as the application, as `bare-refresh-build` takes them.
   * Defaults to `[]`.
   */
  preload?: string[]
  /**
   * The modules to attach to the host, such as `bare-native/overlay`, each as a specifier or an
   * absolute path, or as one of those and options to pass after the host.
   */
  attach?: (string | [specifier: string, options: unknown])[]
  /** More options for `bare-build`, such as signing options. */
  build?: Record<string, unknown>
  /** Called before every pack, such as to run a compiler. */
  prepare?: (() => unknown) | null
  /** How to launch the app. Defaults to `bare-refresh-loop/launch`. */
  launch?: (opts: LaunchOptions) => Promise<DeviceProcess | null>
  /** The arguments to launch the app with, which `launch` is given. Defaults to `[]`. */
  args?: string[]
  /** More files to watch, such as the input of `prepare`, relative to `base`. */
  watching?: string[]
  /** How many milliseconds changes have to stop for before the application is updated. */
  delay?: number
  /**
   * Ends the loop once aborted, as returning from it does, even while it waits for the next event.
   */
  signal?: AbortSignal | null
}

type LoopEvent =
  /** The application is about to be packed for `host`. */
  | { type: 'pack'; host: string }
  /** The application is about to be built into `out`. */
  | { type: 'build'; out: string }
  /** The server is listening on `port`. */
  | { type: 'listen'; port: number }
  /** The application was launched, or, if `app` is `null`, is left in `out` to launch by hand. */
  | { type: 'launch'; app: DeviceProcess | null; out: string }
  /** The files that are watched for changes. */
  | { type: 'watch'; files: string[] }
  /** The application connected, running the bundle `id` if it has one. */
  | { type: 'connection'; id: string | null }
  /** The application was sent the bundle `id`. */
  | { type: 'update'; id: string | null }
  /**
   * Packing or serving the application failed. This includes a change that needs an addon the app
   * was not built with, which is not sent to the application and requires a restart.
   */
  | { type: 'error'; error: Error }
  /** The application reported a failure, which `message` describes with paths on disk. */
  | { type: 'report'; report: Report; message: string }
  /** The application printed `line` to its standard output. */
  | { type: 'stdout'; line: string }
  /** The application printed `line` to its standard error. */
  | { type: 'stderr'; line: string }

/**
 * Build the application, launch it, and update it whenever the files that went into it change,
 * yielding what happens along the way. Returning from the loop, such as by breaking out of a
 * `for await` loop, or aborting `signal`, stops watching and serving, and closes the application. Only JavaScript is
 * refreshed, so a rebuilt addon requires a restart.
 */
declare function loop(opts: LoopOptions): AsyncGenerator<LoopEvent, void, undefined>

declare namespace loop {
  export { type LoopEvent, type LoopOptions, type Transport }
}

export = loop
