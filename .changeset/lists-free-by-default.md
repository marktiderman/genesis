---
"@marktiderman/genesis-core": minor
"@marktiderman/genesis-ui": minor
---

Lists free by default: any resource contract is a working list with no view written. genesis-core's `toDefaultView(contract, definition?)` derives an all-items view (defineView's columns and form, tabs from its lifecycle enum, a choice filter per other enum and yes/no field, Export CSV), and `toDefaultRecordView(contractOrView, definition?)` a record page (every readable field to read, every in-place editable field in a Details form). genesis-ui's `<ResourceSettings view>` is the standard settings page on `ResourceSettingsPage`: General, Columns with each field type, Kinds, Views with saved views, Actions and Data, plus the app's `navigation`, `describeAccess`, `recycleBin`, `history` and `onOpenGrid`. An app's own view replaces the default.
