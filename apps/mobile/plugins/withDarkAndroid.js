// Dark from the first moment on Android, whatever the phone's own setting: the app is dark only,
// and React Native picks the system bars' colours as its window opens, before app.json's
// userInterfaceStyle is applied. Without this the three buttons stand on a white bar.
const { withMainApplication } = require('expo/config-plugins')

const LINE = 'androidx.appcompat.app.AppCompatDelegate.setDefaultNightMode(androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES)'

module.exports = (config) =>
  withMainApplication(config, (config) => {
    const file = config.modResults
    if (file.contents.includes(LINE)) return config
    const changed = file.contents.replace(/(override fun onCreate\(\) \{\s*super\.onCreate\(\)\n)/, `$1    ${LINE}\n`)
    if (changed === file.contents) throw new Error('withDarkAndroid: MainApplication.onCreate not found')
    file.contents = changed
    return config
  })
