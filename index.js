const os = require('os')
const path = require('path')
const build = require('bare-refresh-build')
const watch = require('bare-refresh-watch')
const RefreshServer = require('bare-refresh/server')
const { find } = require('bare-device')
const defaultLaunch = require('./lib/launch')

// Takes the place of the next event once the loop is aborted.
const ABORTED = Symbol('aborted')

module.exports = async function* loop(opts = {}) {
  const {
    entry,
    base = path.dirname(entry),
    host: requested = `${os.platform()}-${os.arch()}`,
    device: query = null,
    port = 9000,
    staging = path.join(base, '.refresh'),
    out = path.join(base, 'out-dev'),
    transport,
    builtins = [],
    transforms = [],
    readModule,
    listPrefix,
    resolveModule,
    aliases,
    preload = [],
    attach = [],
    prepare = null,
    launch = defaultLaunch,
    args = [],
    watching = [],
    delay,
    signal = null
  } = opts

  const device = await find({ platform: requested.split('-', 1)[0], name: query })

  // This machine can run more than its own host, such as `darwin-x64` under
  // Rosetta, so only another device decides what to build for.
  const host = device.kind === 'local' ? requested : device.host

  const inputs = watching.map((file) => path.resolve(base, file))

  const queued = []

  let waiting = null
  let watcher = null
  let sockets = null
  let app = null
  let sources = new Map()
  let linked = null

  function emit(event) {
    if (waiting === null) {
      queued.push(event)

      return
    }

    const resolve = waiting

    waiting = null

    resolve(event)
  }

  function next() {
    if (queued.length > 0) return Promise.resolve(queued.shift())

    return new Promise((resolve) => {
      waiting = resolve
    })
  }

  async function pack() {
    if (prepare !== null) await prepare()

    const packed = await build.pack({
      entry,
      preload,
      host,
      builtins,
      transforms,
      readModule,
      listPrefix,
      resolveModule,
      aliases
    })

    sources = packed.sources

    if (watcher !== null) watcher.update([...sources.values(), ...inputs])

    // Native code is only ever added by building the app, so a bundle that
    // needs an addon the app was not built with would fail to load it.
    if (linked === null) linked = new Set(packed.bundle.addons)

    const missing = packed.bundle.addons.filter((addon) => !linked.has(addon))

    if (missing.length > 0) {
      throw new Error(
        `The application needs addons it was not built with, so restart to build it again: ${missing.join(', ')}`
      )
    }

    return packed.bundle
  }

  const onabort = () => emit(ABORTED)

  if (signal !== null) signal.addEventListener('abort', onabort, { once: true })

  const aborted = () => signal !== null && signal.aborted

  try {
    if (aborted()) return

    yield { type: 'pack', host }

    const bundle = await pack()

    yield { type: 'build', out }

    // The address is built into the app, so it is settled before building.
    const address = opts.address || (await device.reverse(port))

    const built = await build(bundle, {
      base,
      entry,
      preload,
      staging,
      out,
      host,
      name: opts.name,
      identifier: opts.identifier,
      runtime: opts.runtime,
      client: transport.client,
      options: { port, host: address },
      attach,
      // The entry is linked, so the app is built from modules read the same way.
      build: { ...opts.build, readModule, listPrefix, resolveModule, aliases }
    })

    if (aborted()) return

    const server = new RefreshServer(pack)

    server
      .on('connection', (id) => emit({ type: 'connection', id }))
      .on('update', (id) => emit({ type: 'update', id }))
      .on('error', (error) => emit({ type: 'error', error }))
      .on('report', (report) => emit({ type: 'report', report, message: format(report) }))

    sockets = transport.listen(server, { port })

    yield { type: 'listen', port }

    app = await launch({
      device,
      host,
      out,
      app: built,
      name: opts.name,
      identifier: opts.identifier,
      port,
      args
    })

    if (app !== null) {
      app
        .on('stdout', (line) => emit({ type: 'stdout', line }))
        .on('stderr', (line) => emit({ type: 'stderr', line }))
    }

    if (aborted()) return

    while (queued.length > 0) {
      const event = queued.shift()

      if (event === ABORTED) return

      yield event
    }

    yield { type: 'launch', app, out }

    watcher = watch([...sources.values(), ...inputs], { delay }, () =>
      server.update().catch((error) => emit({ type: 'error', error }))
    )

    yield { type: 'watch', files: watcher.files }

    while (true) {
      const event = await next()

      if (event === ABORTED) return

      yield event
    }
  } finally {
    if (signal !== null) signal.removeEventListener('abort', onabort)

    if (watcher !== null) watcher.close()
    if (sockets !== null) sockets.close()
    if (app !== null) await app.close()
  }

  function locate(key) {
    return sources.get(key) || null
  }

  // The frames of the application with their paths on disk, leaving out the
  // frames of the module system and, when the application has frames of its
  // own, those of its dependencies.
  function frames(stack) {
    const kept = []

    let found = false
    let own = false

    for (const line of stack.split('\n')) {
      if (!/^\s*at /.test(line)) {
        kept.push([line, false])

        continue
      }

      const located = line.replace(/(^|[\s(])(\/[^\s():]+)/g, (match, before, key) => {
        const file = locate(key)

        if (file === null) return match

        found = true

        return before + file
      })

      if (located === line) continue

      const installed = /[/\\]node_modules[/\\]/.test(located)

      own = own || !installed

      kept.push([located, installed])
    }

    if (!found) return null

    return kept
      .filter(([, installed]) => !installed || !own)
      .map(([line]) => line)
      .join('\n')
  }

  function format(report) {
    const where = report.href === null ? '' : ' ' + (locate(report.href) || report.href)
    const stack = report.stack === null ? null : frames(report.stack)
    const body = stack || `${report.name}: ${report.message}`
    const after = report.intact ? '' : '\nthe graph was taken apart; the next edit builds it again'

    return `[${report.phase}]${where}\n${body}${after}`
  }
}
