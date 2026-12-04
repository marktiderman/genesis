---
"@marktiderman/genesis-cli": patch
---

The native starter hands Genesis react-native-gesture-handler's `{ Gesture, GestureDetector }` as `GenesisModules.gesture` (sliders drag on a native pan) and uses `NativeSystemMenu` from `@marktiderman/genesis-ui-native/menus/expo-ui` as `GenesisModules.menu`, so a new app needs genesis-ui-native's next minor. The iOS proof script (`prove-ios.mjs`, in the starter and the Maestro template) rebuilds when a package's source changes: its build key's pathspec now matches the packages' files. Its build key also takes the build stamp's identity (`version`, `commit`, `branch`, `channel` from `build-metadata.json`; not `builtAt`), so a cached app never carries an older commit's stamp.
