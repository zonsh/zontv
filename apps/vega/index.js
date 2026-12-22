import { AppRegistry } from 'react-native'
import { name } from './app.json'
import { App } from './src/App.tsx'

// The component's id in manifest.toml, by which Vega starts it.
AppRegistry.registerComponent(name, () => App)
