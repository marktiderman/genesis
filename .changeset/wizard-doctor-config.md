---
"@marktiderman/genesis-cli": minor
"@marktiderman/genesis-config": minor
---

`genesis setup` gets a Doctor view and a Config view. The Doctor view groups every finding by rule and says what each rule is for. From a finding you can apply its fix, open its file in your editor, or accept an exception with a reason, which is planned as a change to `doctor.allow`. You can dismiss a recommendation, or every finding of its rule; that is kept on this computer only and never changes what the doctor reports. The app's exceptions are listed with stale ones flagged and can be removed. The view checks again when a file changes. The Config view lists every `genesis.config.json` setting with its value, default and description, read from the config types' doc comments; you edit a setting inline as a plan you review. When the doctor can't read the config, the view names the setting to fix. The settings protocol gains optional fields and client methods for these (`rules`, `exceptions`, `doctor`, `config`; `planException`, `planRemoveException`, `planConfig`, `dismiss`, `openFile`, `watch`), and `<GenesisSettings>` draws them where the host serves them.
