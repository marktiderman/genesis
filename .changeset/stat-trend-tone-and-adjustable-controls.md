---
"@marktiderman/genesis-core": minor
"@marktiderman/genesis-ui-native": minor
"@marktiderman/genesis-ui": patch
---

A stat's trend is coloured by whether the change is good news, and the phone's sliders and number input work like iOS controls.

- genesis-core: `formatTrend` takes an optional `good: "up" | "down"` and also returns `tone` (`good`, `bad` or `neutral`) and `spoken` ("down 0.8% vs last month, better"). `TrendInput` and `TrendTone` are exported. `text` and `positive` are unchanged.
- genesis-ui-native: NativeStatCard colours its trend green when good, red when bad and grey when flat (`trend.good: "down"` for churn), says the direction to a screen reader, and groups a number value in the reader's locale ("1,284").
- genesis-ui-native: NativeSlider and NativeRangeSlider keep a drag that starts on them inside a ScrollView. The slider, and each range thumb, is one adjustable element with a value and increment and decrement actions. Range thumbs have a 44pt touch target. New optional props: `accessibilityLabel`, `formatValue`, and `thumbLabels` on the range.
- genesis-ui-native: NativeNumberInput keeps its own width (− value +) so it never runs past its row; `stretch` fills the width instead. To a screen reader it is one adjustable element named by the new `accessibilityLabel`, and its buttons are named "Decrease …" and "Increase …" (`labels` overrides them, as on the web).
- genesis-ui: StatCard colours its trend by whether the change is good news, as NativeStatCard does, and accepts `trend.good`.
- genesis-ui-native: a slider (and each range thumb) keeps one drag handler for its life, so a drag follows the finger the whole way instead of moving one step.
- genesis-ui-native: NativeSwitch is a `switch` to a screen reader with its on / off state, named by `accessibilityLabel` (or `aria-label`). In a SettingsPage row or a NativeSettingsRow it takes the row's title as its name, so it reads "Email digest, switch, off", not "1, button".
- genesis-ui-native: a new optional module, `GenesisModules.gesture` (react-native-gesture-handler's `{ Gesture, GestureDetector }`), makes a slider's drag a native pan. It takes a sideways drag before the stack's full-width swipe back can, and leaves a vertical one to the page. Without it, the PanResponder as before.
- genesis-ui-native: NativeToggleRow is one element to VoiceOver: the switch inside it is hidden. `NativeSwitchLabel` is exported, so an app's own row can name its switch, or own it (`owned`) when the row is the switch.
- genesis-ui-native: NativeCheckbox and NativeRadioGroupItem take an optional `label` and `description`: the box (or dot) and its words are then one 44pt row and one element to a screen reader, a checkbox or radio named by the label, with its state. A bare box takes `accessibilityLabel`.
- genesis-ui-native: NativeRangeSlider's thumbs stay one step apart both ways, so they never stack and neither gets trapped under the other.
- genesis-ui-native: a SettingsPage row or NativeSettingsRow whose control is a NativeSwitch is itself the switch, as NativeToggleRow is: a tap on the row flips it, and a screen reader gets one element with the row's name and on / off.
- genesis-ui-native: when NativeRangeSlider's thumbs are close enough that their touch targets overlap, a drag's direction picks the thumb (left the minimum, right the maximum), so the one underneath is never out of reach.
- genesis-ui-native: a SettingsPage row and NativeSettingsRow read their trailing value with their name ("Quiet hours, 10 PM – 7 AM"), and a read-only row with a value is one element. A new optional `value` sets the words.
- genesis-ui-native: a checked NativeCheckbox draws a checkmark.
- genesis-ui-native: NativeInlineAlert's and NativeBanner's dismiss buttons are named by what they dismiss ("Dismiss You're offline"; `dismissLabel` overrides it) and are 44pt targets.
