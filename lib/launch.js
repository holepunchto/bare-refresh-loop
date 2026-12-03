module.exports = async function launch(opts = {}) {
  const { device, app } = opts

  if (typeof device.launch !== 'function') return null

  await device.install(app)

  return device.launch(app, { activate: true })
}
