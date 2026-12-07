const test = require('brittle')
const launch = require('bare-refresh-loop/launch')

test('a device that cannot launch apps is left to the user', async (t) => {
  t.is(await launch({ device: {}, app: '/tmp/out/App' }), null)
})

test('the app is launched with the arguments', async (t) => {
  const launched = []

  const device = {
    install() {
      return Promise.resolve()
    },
    launch(app, opts) {
      launched.push(opts.args)

      return Promise.resolve(null)
    }
  }

  await launch({ device, app: '/tmp/out/App', args: ['--flag', 'value'] })

  t.alike(launched, [['--flag', 'value']])
})
