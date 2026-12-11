# @marktiderman/genesis-ui-native

Genesis React Native components and screen layouts for Expo apps (NativeWind). Every component
is listed in the [component reference](https://github.com/marktiderman/genesis/blob/main/docs/component-reference.md).

## Optional native modules

Some components draw better with a native module your app may or may not have. This package never
`require()`s one itself: you import what you installed and pass it once, near the root, and every
component falls back to plain React Native for whatever you leave out. (`GenesisNativeApp` from
`@marktiderman/genesis-native` takes the same object as its `modules` prop.)

```tsx
import DateTimePicker from "@expo/ui/community/datetime-picker";
import { FlashList } from "@shopify/flash-list";
import * as GlassEffect from "expo-glass-effect";
import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import * as Reanimated from "react-native-reanimated";
import { GenesisModulesProvider } from "@marktiderman/genesis-ui-native";
import { lucideIcons } from "@marktiderman/genesis-ui-native/icons/lucide";

<GenesisModulesProvider
  modules={{ list: FlashList, image: Image, reanimated: Reanimated, glass: GlassEffect,
             symbol: SymbolView, icons: lucideIcons, datePicker: DateTimePicker }}
>
  {app}
</GenesisModulesProvider>;
```

| `modules.` | Package (`npx expo install …`) | Used by | Without it |
| --- | --- | --- | --- |
| `list` | `@shopify/flash-list` v2 (New Architecture only) | `NativeResourcePage`, `NotificationsPage` (sections become one list with sticky headers) | `FlatList` / `SectionList` |
| `image` | `expo-image` | `NativeAvatar`, `NativeImage`: memory and disk cache, `placeholder` (blurhash / thumbhash), `recyclingKey` (the URL by default) so recycled rows never flash the last picture, `NativeImage`'s `cacheKey` (a stable key for a signed URL that rotates; also a gallery item's `cacheKey` in `NativeGalleryGrid` and `NativeLightbox`), no cross-fade under Reduce Motion | React Native `Image` |
| `reanimated` | `react-native-reanimated` 4 (`import * as`) | `NativeToastProvider`, `NativeDrawer`, `NativeSkeleton`; all of them stay still under Reduce Motion | React Native `Animated` |
| `glass` | `expo-glass-effect` (`import * as`) | `NativeGlassSurface`: default toasts, the update banner, popovers and dropdown menus, as iOS 26 Liquid Glass | the solid surface |
| `symbol` | `expo-symbols` | `NativeIcon` on iOS (SF Symbols), and the drill-in chevron of `NativeListItem` | `icons` |
| `icons` | `lucide-react-native` 0.475+, through `lucideIcons` from `/icons/lucide` | `NativeIcon` on Android and web, and as the SF Symbol's fallback | an empty space of the icon's size, and a development warning |
| `datePicker` | `@expo/ui` (`@expo/ui/community/datetime-picker`) | `NativeDatePicker`, `NativeTimePicker`: SwiftUI on iOS, a Jetpack Compose dialog on Android | `@react-native-community/datetimepicker`, else a read-only label |
| `haptics` | `expo-haptics` (`import * as`) | `useHaptics`, `usePressFeedback`, `NativeButton haptic`, `NativeComposerBar` (a light tap on send) | no haptics |
| `router` | `expo-router`: `{ useFocusEffect, StackScreen: Stack.Screen }` | `useHideTabBar` and `ScreenContainer tabBar` (per focus), `ScreenContainer header` (sets the native header). Set once, at the root | a screen never hides the tab bar (a development warning says why); `header` does nothing |
| `menu` | `@expo/ui` 58: `NativeSystemMenu` from `@marktiderman/genesis-ui-native/menus/expo-ui` (on iOS it lifts the row as a rounded preview; elsewhere it is `MenuView`), or `MenuView` from `@expo/ui/community/menu` | `NativeRowActions`, `NativeListItem actions`, `NativeResourceView` rows, `InboxPage`: a long press opens the system context menu | `NativeContextMenu`'s sheet |
| `swipeable` | `react-native-gesture-handler` (`ReanimatedSwipeable`) | `NativeSwipeRow`, `NativeRowActions`, `InboxPage`, `NativeResourceView` rows | the actions on long press and as accessibility actions |
| `gesture` | `react-native-gesture-handler` (`{ Gesture, GestureDetector }`) | `NativeSlider`, `NativeRangeSlider`: the drag is a native pan, which takes a sideways drag before the stack's full-width swipe back can and leaves a vertical one to the page | a `PanResponder` that claims a mostly sideways move (a vertical one still scrolls the page); the stack's swipe back can take it |

Glass is drawn only on iOS when both `isLiquidGlassAvailable()` (built with the iOS 26 SDK, running
iOS 26) and `isGlassEffectAPIAvailable()` (the API exists at run time) are true, and Reduce
Transparency is off. Success and destructive toasts keep their solid color, which carries their
meaning.

`NativeIcon` takes a semantic name (`"settings"`, `"bell"`, `"trash"`: `NATIVE_ICON_NAMES`), never a
library's own. It is decorative (hidden from screen readers) unless you give it a `label`.

**Gesture handler.** Three things here need `react-native-gesture-handler`: `NativeSheet` when it
draws with `@gorhom/bottom-sheet`, swipe actions (`GenesisModules.swipeable`, its
`ReanimatedSwipeable`: NativeSwipeRow, NativeRowActions, InboxPage and NativeResourceView rows),
and the sliders' native pan (`GenesisModules.gesture`, its `{ Gesture, GestureDetector }`:
NativeSlider and NativeRangeSlider). If you use any of them, install `react-native-gesture-handler` (2.21 or later for swipe actions: earlier
versions name the open direction the other way, so a full swipe wouldn't run)
as a direct dependency of your app (`npx expo install react-native-gesture-handler`) and wrap the
root in its `GestureHandlerRootView`; don't rely on another package bringing it in. The drawer's
swipe uses React Native's `PanResponder`.

## Native screens follow iOS: the header, the tab bar, row actions

The rules are in [docs/FRAMEWORK.md](../../docs/FRAMEWORK.md#native-screens-follow-ios); these are
the pieces.

**The header.** `ScreenContainer`'s `header` sets the stack's native header from inside the screen
(pass `router.StackScreen`): a large title that collapses on scroll by default, `large: false` for a
drill-down, `search` for the system search field and `headerRightItems` for native bar buttons.

```tsx
import { useMemo } from "react";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";

export function InboxScreen({ onSearch }: { onSearch: (text: string) => void }) {
  // Stable, so the header is set once, not on every render (`header`'s objects are compared by reference).
  const header = useMemo(
    () => ({ headerTitle: "Inbox", search: { placeholder: "Search", onChangeText: (e: { nativeEvent: { text: string } }) => onSearch(e.nativeEvent.text) } }),
    [onSearch],
  );
  return <ScreenContainer header={header}>{null}</ScreenContainer>;
}
```

**The tab bar.** Wrap the tabs once; a screen then hides the bar while it's focused.

```tsx
import { ScreenContainer, TabBarVisibilityProvider } from "@marktiderman/genesis-ui-native/layouts";
import { NativeTabBar } from "@marktiderman/genesis-ui-native";

export function Tabs() {
  return (
    <TabBarVisibilityProvider>
      {(hidden) => <NativeTabBar hidden={hidden} items={[]} value="inbox" onChange={() => {}} />}
    </TabBarVisibilityProvider>
  );
}

export function ConversationScreen() {
  return <ScreenContainer tabBar="hidden" header={{ headerTitle: "Ada", large: false }}>{null}</ScreenContainer>;
}
```

A place with its own stack that hides the bar throughout (Messages) gets a back button on its
first screen to wherever the person came from: `createPlaceExit((path) => …)`, its
`useRememberOutside()` once in the root layout, and `exitPath(fallback)` for the button.

**Row actions** ([ADR 0028](../../docs/adr/0028-row-actions.md)). One list, in core's neutral
shape (`RowSwipeAction` from `@marktiderman/genesis-core/row-actions`), offered three ways: behind a
swipe (`swipe: { side, full? } | false`, an `icon`, a `tone` for what it means or an `accent` for a
system color by name, `indigo` among them; `appearance="round"` for iOS 26's round buttons, and
the circles icon only, as Messages and Mail draw them, each still named for VoiceOver, sized to a
short row, and `NativeSwipeRow roundLabels` for a label under each; one row is open at a time,
and a list closes it as it starts to scroll: NativeResourceView and InboxPage do, and an app's own
list calls `closeOpenSwipeRow()` from its `onScrollBeginDrag`; an inset grouped row clips its swipe
to the cell), in the long-press menu (the
system context menu with `GenesisModules.menu`, else a sheet), and as VoiceOver's actions, a
refused one with its `reason`. `NativeListItem` `actions`, `NativeRowActions`, InboxPage's rows and
NativeResourceView's rows all build them the same way. `preview` puts a peek above the long-press
menu; `InboxPage` takes `swipeAppearance` and `menuPreview` for the same, and gives a `row` slot of
your own `actionProps` to spread on its pressable. An `actionProps` in `slotProps.row` is laid over
the generated one key by key: give `accessibilityActions` and `onAccessibilityAction` together
(listing the row's own actions to keep them), and an `onLongPress` of your own replaces the menu's.
A long-press menu of a screen's own replaces the sheet and the system menu: `renderMenu` on
`NativeRowActions` (and `useRowActions`), InboxPage's `rowMenu` slot, and NativeResourceView's
`rowMenu` for its inbox rows. It gets `RowActionsMenuProps` (`open`, `onClose`, `actions`, `title`,
`preview`, `testID`); the swipe and VoiceOver's actions don't change.
`NativeSwipeRow` guards the row's press (the row, or the row inside the system menu): a press whose
touch became a drag, or any press while the row is open, doesn't fire, and a tap on an open row
closes it. A plain tap presses at once; only while a drag is still reported does a press wait a
frame. It reads the swipe's callbacks and the touch's start (a wrapper view, `<testID>-touch`) and
never takes the touch, so the swipe always gets its gesture. The row element must carry the
`onPress`: NativeSwipeRow's child, or the element a menu wrapper holds (InboxPage's `row` slot gets
it as `onPress`), within five levels; development warns when none is found. A row with nothing to
swipe, or without gesture-handler, is left as it is.

| Tone | iOS | | Accent |
| --- | --- | --- | --- |
| `tint` | the app's primary (`useThemeRoles().primary`) | | `blue`, `green`, `orange`, `purple`, `yellow`, `gray`, `red`: that system color |
| `danger` (the default when `destructive`) | systemRed | | |
| `success` / `warning` / `info` / `neutral` | systemGreen / systemOrange / systemBlue / systemGray | | |

```tsx
import { NativeListItem } from "@marktiderman/genesis-ui-native";

export function MessageRow({ onRead, onDelete }: { onRead: () => void; onDelete: () => void }) {
  return (
    <NativeListItem
      title="Ada"
      onPress={() => {}}
      actions={[
        { id: "read", label: "Read", icon: "mail-open", tone: "info", swipe: { side: "leading", full: true }, onPress: onRead },
        // Destructive: not on a full swipe (one gesture is easy to make by mistake), and onDelete confirms.
        { id: "delete", label: "Delete", icon: "trash", destructive: true, onPress: onDelete },
      ]}
    />
  );
}
```

A view's own actions take the same placement: `actions: [{ name: "archive", label: "Archive",
swipe: { side: "trailing", full: true }, icon: "archive", accent: "purple", confirm: "Archive it?" }]`
in `defineView` (a bare side, `swipe: "trailing"`, is shorthand there), and
`NativeResourceView`'s list rows swipe them, with Edit and Delete trailing, at most three a side.
An action without `swipe` stays in the long-press menu and VoiceOver's actions; grid cards and
`renderCard` rows swipe only with a `swipeable` of the screen's own (`swipeable={null}` turns the
swipe off). A destructive action on a full swipe must have a `confirm` (`defineView` refuses it
otherwise). Without `GenesisModules.router`, `useHideTabBar` never hides the bar: a tab keeps its
stack mounted, and the bar would stay hidden after a jump to another tab.

## Actions: one definition, run by core's runner (ADR 0030)

<!-- api: NativeResourceViewProps<any>, NativeRecordViewHeaderProps<any>, NativeConfirmOptions -->

`NativeResourceView` and the record header (`NativeRecordViewMenu`, `getNativeRecordViewStackOptions`)
run every action through genesis-core's `createActionRunner`: the view's defaults (create, update,
delete, from `resourceActions`), the view's own (`actionsOfView`) and the app's own, passed as
`actions` and merged over them (`withActions`: one with a default's or a view action's id replaces
it in its place, `tasks.delete` or `tasks.archive`; a new id is added).

```tsx
import { defineAction } from "@marktiderman/genesis-core/actions";

const complete = defineAction({
  id: "tasks.complete",
  target: "one",
  resource: "tasks",
  label: "Complete",
  available: (task: Task) => (task.done ? "It's already done." : true),
  confirm: (task: Task) => ({ title: `Complete “${task.title}”?`, confirmLabel: "Complete" }),
  run: ({ target, provider }) => provider!.runAction!("tasks", { id: target.id, action: "complete" }),
});

<NativeResourceView view={tasksView} actions={[complete]} onActionEvent={track} />;
```

- A `one` action is on each row: the swipe (trailing; a view action where its `swipe` says), the
  long-press menu and the screen reader's actions. A `none` action is a button in the list's
  header, beside create. A `many` action waits on a selection bar the phone doesn't draw yet.
- `available` hides it (`{ hidden: true }`) or refuses it with the reason: the reason is read to
  screen readers, and pressing it says why.
- `confirm` asks with the system alert, `nativeConfirm(spec, action, { cancelLabel })`, which you
  can pass to your own runner or `useAction` too. It answers `false` for Cancel or a dismissal.
- Edit opens the form sheet, and the sheet's save runs the update action (the app's own of its id,
  when there is one) with the changes; the create button and its sheet run the create action the
  same way. Delete runs the delete action, still optimistic: the row leaves at once and comes back,
  with the refusal inline, if the server refuses.
- A failure is said in an alert, a success's `success` words read to screen readers, and
  `onActionEvent` hears each start, success and error for the app's analytics.
- `onAction` (a screen's own runner for the view's actions) still works; prefer an action of your
  own with the view action's id.

## Loading screens: `NativeLoadingState` and `ScreenContainer loading`

For a screen that is waiting (a redirect while the session loads, a first fetch), don't hand-roll
`<View><ActivityIndicator /></View>`. `NativeLoadingState` is a centred spinner in the theme tint,
read by screen readers as one "Loading" progress bar (or your `label`, which also shows under the
spinner). By default it fills the screen on the background, inside the safe area; `fullScreen={false}`
makes it a centred block for a screen body, a section or a list footer.

```tsx
import { NativeLoadingState, ScreenContainer } from "@marktiderman/genesis-ui-native";

if (!session) return <NativeLoadingState label="Signing you in" />;

<ScreenContainer scroll loading={isLoading} loadingLabel="Loading your plan">{body}</ScreenContainer>;
```

`ScreenContainer`'s `loading` puts the inline form in place of the body, keeping its safe area,
background and status bar. `InboxPage` uses it for its first load and "Loading more" footer. Use
`NativeSkeleton` for a placeholder shaped like the content, and `NativeProgress` for known progress.
`loading` is for a screen's first load: the body is unmounted while it's on, so don't use it to
cover a form the person is filling in (its state would be lost); show `NativeLoadingState
fullScreen={false}` or a button's busy state instead. `loadingLabel` is shown and read by
VoiceOver, so pass translated text; without it the screen reader hears `accessibilityLabel`
("Loading" by default) and nothing is shown.

`genesis doctor` (native pack) flags a raw `ActivityIndicator` from `react-native` and points here.
A route whose only screen is a full-screen `NativeLoadingState` (a redirect or loading bridge,
optionally with `Stack.Screen` options) counts as a screen for `native-screen-layout`; one that
also renders other content, imports it, or uses `fullScreen={false}` still needs a layout.

## Pull to refresh: `ScreenContainer onRefresh`

A screen that isn't a list (a dashboard, a profile) gets pull to refresh from its container, as
`InboxPage` and `NotificationsPage` have it. `onRefresh` puts a theme-tinted `NativeRefreshControl`
on the body; `refreshing` shows the spinner. Pulling needs a scroll view, so `onRefresh` makes the
body scroll (as `scroll` does). Without `onRefresh` nothing changes.

```tsx
import { ScreenContainer } from "@marktiderman/genesis-ui-native";

<ScreenContainer onRefresh={() => refetch()} refreshing={isRefetching}>{body}</ScreenContainer>;
```

Never use it around a list (`FlatList`, `SectionList`, `NativeResourceView`, `InboxPage`): a list
inside a ScrollView stops virtualizing and React Native warns. Those lists have their own pull to
refresh (`refreshControl`, or built in).

## Lists as cards: `NativeResourceView mode="grid"` and `renderCard`

`NativeResourceView` draws a view as cards with `mode="grid"` (`numColumns`, default 2), and an
app's own row or card with `renderCard(row, index, card)`; spread `card.pressableProps` on its
Pressable for the built-in press, long press and accessibility. Sections, paging, refresh and the
empty state stay; grid cards and `renderCard` rows swipe only when the screen passes its own
`swipeable` (the default swipe is for list rows). See docs/RESOURCE-VIEW.md, "Cards and custom rows".

## Keyboard toolbar

`KeyboardScrollProvider` (from `/layouts`) takes an optional `toolbar`: react-native-keyboard-controller's
`KeyboardToolbar`. With it, `AuthScreen` and `SettingsSubPage` show the previous / next / done bar
above the keyboard and keep the focused field clear of it. It needs the scroll view (`component`)
and the library's `KeyboardProvider`; `GenesisNativeApp` takes it as `keyboardToolbar`.

## Sign-in: `AuthScreen` and Sign in with Apple

`AuthScreen` (from `@marktiderman/genesis-ui-native/layouts`) is a whole sign-in screen: branding,
provider buttons, the email form and a footer, each a slot. In development on iOS it warns when it
offers a third-party provider without Sign in with Apple, which App Store Review Guideline 4.8
requires.

`appleProvider` adds Apple in one line, drawn with Apple's own `AppleAuthenticationButton` (Apple
requires its button; a look-alike is rejected). Pass `expo-apple-authentication` in; this package
doesn't import it.

```tsx
import * as AppleAuthentication from "expo-apple-authentication";
import { AuthScreen, appleProvider } from "@marktiderman/genesis-ui-native/layouts";

<AuthScreen
  branding={{ headline: "Welcome back" }}
  providers={[
    appleProvider({ apple: AppleAuthentication, onPress: onApple }),
    { id: "google", label: "Continue with Google", onPress: onGoogle },
  ]}
  form={{ onSubmit: signInWithEmail }}
/>;
```

- **`appleProvider({ apple, onPress, type?, appearance?, cornerRadius?, height?, label? })`**: a
  provider with id `"apple"`, or `null` off iOS or when `apple` is undefined. `AuthScreen` skips
  `null` entries, so the same list works on every platform. `type` is Apple's wording
  (`"continue"` by default, `"sign-in"`, `"sign-up"`); `appearance` `"auto"` is black in light mode
  and white in dark. `label` follows `type` and is used only by the dev warning and a custom
  `social` slot: Apple's button draws and announces its own localized text. `height` defaults to
  44, the recommended touch target (the HIG minimum for this button is 30pt).
- **`AppleSignInButton`**: the same button on its own, for a screen you compose yourself. While an
  `onPress` promise is pending it ignores further taps (so a double tap can't open a second sheet)
  and reports itself busy and disabled to accessibility; `disabled` does the same and dims it.
- **`googleProvider({ onPress, label?, icon?, disabled?, enabled? })`**: a provider with id
  `"google"` ("Continue with Google"), drawn as the row's outline button, or `null` when `enabled`
  is false. Pass Google's "G" mark as `icon` (Genesis ships no Google artwork). `onPress` is
  usually `signInWithGoogle` from `@marktiderman/genesis-supabase/native`.
- **`SocialAuthProvider.render`**: any provider can draw its own button this way.
- `onPress` is usually `signInWithApple` from `@marktiderman/genesis-supabase/native`, which
  returns the full name Apple shares on the first sign-in only; save it with
  `supabase.auth.updateUser({ data: { full_name } })`. See that package's README.

## Deleting the account

`SettingsPage`'s `dangerousActions` is where "Delete account" goes: pass an action whose `onPress`
asks with `Alert.alert` (a destructive button) and then calls `deleteMyAccount(supabase)` from
`@marktiderman/genesis-supabase`. The example and the SQL it needs are in that package's README.

## Motion

Motion is defined once, in `@marktiderman/genesis-design-system`'s motion tokens (`resolveMotion`):
durations (`press`, `fast`, `base`, `ui`, `pulse`, …), easings (`out`, `swift`, `inOut`, `decelerate`)
and springs (`snappy`, `smooth`, `bouncy`). Web reads them as the design system's `--ds-dur-*` and
`--ds-ease-*` variables; on the phone, `useMotion()` gives the same tokens with the OS's Reduce
Motion applied, and `animateMotion` turns them into a Reanimated animation on the JS thread. Under
Reduce Motion it returns the final value, so nothing moves. Inside a worklet (a gesture's `onEnd`),
or when you need a completion callback (a worklet), build the config with `motionSpring` or
`motionTiming(motion, duration, Easing)` and call Reanimated yourself. Under Reduce Motion the
springs are stiff and critically damped, so they settle in a few frames. Pass the
brand's level (`useMotion({ level })`) until a provider carries it; without it, `calm`. A repeating
animation checks `motion.reduced` first. Drawer, Toast and Skeleton read their durations from the
tokens.

```tsx
import { animateMotion, useGenesisModules, useMotion } from "@marktiderman/genesis-ui-native";

function useSnapBack(offset: { value: number }) {
  const { reanimated } = useGenesisModules();
  const motion = useMotion();
  return (velocity: number) => {
    if (!reanimated) return;
    offset.value = animateMotion(reanimated, motion, 0, { spring: "snappy", velocity });
  };
}
```

The doctor's `motion-uses-tokens` rule warns on new code that writes a non-zero duration or spring as
a number literal in the config of `withTiming`, `withSpring`, `Animated.timing` or `Animated.spring`,
or in a Reanimated layout animation's `.duration()` / `.damping()` / `.stiffness()`. A named
constant, a config held in a variable, and a first argument containing parentheses aren't caught.

## Haptics and press feedback

Pass `expo-haptics` once (`import * as Haptics from "expo-haptics"`, as `modules.haptics`), then name
the feel you want: `light`, `medium`, `heavy` (a tap), `select` (a tick as a choice changes), or
`success`, `warning`, `error`. `useHaptics()` returns a function that plays one through the app's
module; it never throws or rejects, and without the module it does nothing. `NativeButton` takes a
`haptic` that plays when it's pressed (`select` on press-in), and `NativeComposerBar` taps `light` when a message sends.
Reduce Motion doesn't turn haptics off (it's about what moves on screen); iOS's own System Haptics
setting does.

`usePressFeedback({ haptic })` is how a pressable of your own answers a touch: it shrinks a little
while held (the motion tokens' `press` duration) and springs back on release (`snappy`), or dims
under Reduce Motion. `select` ticks on press-in; any other haptic plays when you call `confirm()`
from `onPress`, so a press cancelled by a scroll stays quiet.

```tsx
import type { ReactNode } from "react";
import { Animated, Pressable } from "react-native";
import { usePressFeedback } from "@marktiderman/genesis-ui-native";

function Card({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  const press = usePressFeedback({ haptic: "light" });
  return (
    <Pressable
      accessibilityRole="button"
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onPress={() => {
        press.confirm();
        onOpen();
      }}
    >
      <Animated.View style={press.style}>{children}</Animated.View>
    </Pressable>
  );
}
```

The doctor's `haptics-use-genesis` rule warns on new code that calls `impactAsync`,
`selectionAsync` or `notificationAsync` itself: on its `expo-haptics` namespace import (`Haptics.`,
or whatever it's named), or imported by name. Handing the module to `GenesisModules` is fine, and
tests are left alone.

## Component tokens: an app style on the phone

`NativeButton`, `NativeInput`, `NativeCard` and `NativeBadge` read design-system's component
tokens (`COMPONENT_TOKENS`: `--control-height`, `--control-radius`, `--card-radius`,
`--card-shadow`, `--badge-radius`, …), the same names genesis-ui reads on the web. Each read falls
back to its default, so an app that sets none draws the defaults. The corners take the app's own
`--radius-md` and `--radius-xl` first, then the token's default.

To change them, declare the tokens in a scope and put that scope's class on a view (on
NativeWind 4, Tailwind 3, write the scope as a plain `.app-style-arena { … }` rule):

```css
@import "@marktiderman/genesis-ui-native/tokens.css";

@utility app-style-arena {
  --control-height: 3.5rem;
  --card-radius: 0px;
}
```

Import `tokens.css` first: it's required once your app declares any of these tokens. NativeWind inlines a variable it sees declared once, everywhere, at
compile time; `tokens.css` declares each token at `:root`, so the app style's declaration is the
second one and stays inside its scope.

## Web parity twins

Every genesis-ui component has a phone twin here, or a reason in `ui-parity.json`. The twins take the web component's props, and the
behaviour both share lives once in genesis-core's `@marktiderman/genesis-core/headless`: clamping
and stepping a number, matching typed text, moving an item in a list, reading a time, a chart's
axis and colours, a one-time code, a form's repeat and upload limits, a trend line, a status's
tone, a step's state and the notification day groups. Only the drawing differs.

| Web | Phone |
| --- | --- |
| ButtonGroup, InputGroup, PasswordToggleField, InputOTP | `NativeButtonGroup`, `NativeInputGroup` (NativeInput's `leading` / `trailing`), `NativePasswordToggleField`, `NativeInputOTP` (system code autofill) |
| Calendar, Carousel | `NativeCalendar` (single, multiple or range), `NativeCarousel` (paging, dots, screen-reader adjustable) |
| ChartContainer | `NativeChartContainer` (bar, line, area; lines with react-native-svg as `GenesisModules.svg`) |
| SortableList | `NativeSortableList` (drag handle, long-press Move menu, screen-reader actions) |
| StatCard, StatusBadge, UserAvatar | `NativeStatCard`, `NativeStatusBadge`, `NativeUserAvatar` |
| ReadinessChip, HeadlineNumbers, SummaryCard, FollowUpList, ResponsesToolbar | `NativeReadinessChip`, `NativeHeadlineNumbers`, `NativeSummaryCard`, `NativeFollowUpList`, `NativeResponsesToolbar` |
| SettingsRow, ToggleRow, ResourceSettingsPage | `NativeSettingsRow`, `NativeToggleRow` (the row is the switch), `NativeResourceSettingsPage` |
| NoFeaturesFound, NoFeedbackFound, NoSearchResults | `NativeNoFeaturesFound`, `NativeNoFeedbackFound`, `NativeNoSearchResults` |
| WorkspaceSwitcher | `NativeWorkspaceSwitcher` (a sheet, under a `WorkspaceScope`) |
| DashboardPage, DetailPage, DocumentPage, FormPage | the same names in `/layouts`, on ScreenContainer |
| FieldArrayRenderer, FileUploadField, RelationField, WizardForm | `NativeFieldArrayRenderer`, `NativeFileUploadField` (`GenesisModules.filePicker`), `NativeRelationField`, `NativeWizardForm` in `/data`; NativeResourceFormFieldRenderer draws array, file, image and relation fields with them |
| CustomView, RecordPeek | `NativeCustomView` / `useNativeCustomView` (list type) and `NativeRecordPeek` (with `onEdit` / `onDelete`) in `/data` |

```tsx
import { View } from "react-native";
import { NativeChartContainer, NativeStatCard, NativeToggleRow } from "@marktiderman/genesis-ui-native";
import { DashboardPage } from "@marktiderman/genesis-ui-native/layouts";

export function Today({ visits }: { visits: { day: string; count: number }[] }) {
  return (
    <DashboardPage
      title="Today"
      stats={[<NativeStatCard key="m" label="Members" value={42} trend={{ value: 4, label: "this week" }} />]}
    >
      <NativeChartContainer config={{ count: { label: "Check-ins", color: "var(--chart-1)" } }} data={visits} xKey="day" />
      <View>
        <NativeToggleRow label="Email me a summary" description="Every Monday" defaultChecked />
      </View>
    </DashboardPage>
  );
}
```

Where an older native component already shipped with its own props, its twin keeps them working
and adds the web's, so these differ from the web on purpose:

- `NativeChipGroup`: `onChange` follows `mode` as the web's ChipGroup's does, but `value` still
  takes a string or a list in either mode (the web takes a string in `single` and a list in
  `multiple`), so a screen's `string | string[]` state keeps compiling. In `single` mode, pressing
  the chosen chip again calls `onChange` with its value, as it always has; the web's sends
  nothing. Both clear it with `allowEmpty`.
- `NativeChoiceCard`: `selected` with `onPress` still works, deprecated, beside the web's `value`
  in a NativeRadioGroup and `multiple` with `onSelectedChange`.

A file or image field needs a picker: pass one function, once, wrapping the picker the app installed.

```tsx
import * as DocumentPicker from "expo-document-picker";
import type { GenesisModules } from "@marktiderman/genesis-ui-native";

export const modules: GenesisModules = {
  filePicker: async ({ multiple }) => {
    const res = await DocumentPicker.getDocumentAsync({ multiple });
    return res.canceled ? [] : res.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType, size: a.size }));
  },
};
```

## Inbox and thread: `InboxPage` and `ThreadPage`

Two generic layouts for conversations (support tickets, direct messages, comment threads), in
`SettingsPage`'s iOS inset grouped style.

- **`InboxPage`**: rows with an unread dot or count, a short time (`9:41`, `Yesterday`, a
  weekday, a date), a two-line preview and a status line; pull to refresh, `onEndReached` paging
  and an empty state with an optional action. Each row's `swipeActions` are always reachable as
  VoiceOver / TalkBack custom actions and on long press (a menu); for the swipe gesture itself,
  pass react-native-gesture-handler's `ReanimatedSwipeable` as `GenesisModules.swipeable` (each action's
  `side` picks where it sits), or fill the `swipeable` slot with your own. Slots:
  `row`, `swipeable`, `header`, `footer`, `empty`. A row's `muted` draws a bell-slash beside the
  time and grays its count or dot; `pinned` draws a pin there. Both are read to VoiceOver
  (`mutedLabel`, default "Alerts off"; `pinnedLabel`, default "Pinned"). The pin is a row mark, as
  Mail, WhatsApp and Telegram show one, not Messages' pinned tiles above the list; the web
  `InboxPage` draws both the same way.
  `variant="plain"` draws full-width rows on the page with no inset group, as Messages and Mail
  list theirs (`background` sets the page; the default stays `"grouped"`).
- **`ThreadPage`**: one conversation, built from the two atoms below.
  - **The list:**
    - messages oldest first (mine trailing in the tint, theirs leading on `surface`), and
      `kind: "event"` rows as centred, muted lines;
    - attachments, and a read receipt under my newest message the other side has read (`readAt`);
    - holds its place while earlier messages load (by themselves near the top, and with the
      "Load earlier" button, which VoiceOver needs);
    - follows the newest only when you're at the bottom, with a "Jump to latest" pill when you
      aren't;
    - `firstUnreadId` (a "New messages" divider), and `jumpTo` with `onLoadUntil` (go to a
      message: it waits for `loading`, highlights the message for two seconds and announces it;
      one that can't be found is announced and the list goes back to the newest);
    - `loading` (a skeleton, not the empty state) and `updating` (a quiet "Updating…" line under
      the header region while fresher rows arrive, announced once).
  - **Send states** are data: `sending`, `pending` (queued offline), `paused` (sign in to send),
    `failed` and `conflict`, with `onRetry` and `onDiscard` (also VoiceOver actions; Discard only
    on a message that hasn't gone). An internal note (`tone: "internal"`) says so to VoiceOver. Keep each
    message's `id` the same across refreshes (a cache, then the server), or the list jumps.
  - **The composer** grows as you type, has a 44pt send button, stays editable while sending, and
    takes `modes` with a tone: an `internal` mode ("Internal note") edges the bar and the note it
    sends in the `warning` role. `above` and `trailing` take a reply preview and a mic.
  - **Keyboard:** with `GenesisModules.keyboardAvoidingView` (react-native-keyboard-controller's,
    1.21 or later) the composer follows the keyboard frame by frame and the page finds its own
    offset (`automaticOffset`); without it, React Native's `KeyboardAvoidingView` with
    `keyboardVerticalOffset` (100 on iOS by default; `height` on Android). Dragging the list
    dismisses the keyboard. The header region stays put. **Upgrading:** an app that already sets
    up keyboard-controller for forms (`keyboardScroll`) passes its `KeyboardAvoidingView` as
    `keyboardAvoidingView` too; a development warning says when it's missing.
  - **Read-only:** `composer={null}`, with a `closedNotice`.
  - **Slots:** `message`, `event`, `attachment`, `readReceipt`, `unreadDivider`, `composer`,
    `composerAccessory`, `headerRegion` (pinned above the list: a ticket's status and assignee),
    `header` (scrolls with the messages), `earlier`, `empty`.
- **`NativeThreadList`**: the list on its own, for a thread of your own. It renders the rows it's
  given and never fetches. FlashList v2's chat mode when the app passed `list`, else FlatList.
  `useThreadJump` is its jump on its own. The doctor's `threads-use-thread-list` rule warns on a
  hand-built inverted or bottom-started list.
- **`NativeSwipeRow`** and **`NativeContextMenu`**: a row's actions behind a swipe, and what a long
  press opens (a sheet with Cancel, not the system alert). `InboxPage` uses both. Rows take the
  same `swipe`, `icon`, `tone` and `accent` as any row action (ADR 0028).
- **`NativeComposerBar`**: the composer on its own. It takes `leading`, `trailing` and `above`
  slots, and `modes`.

`getInboxPageStackOptions()` and `getThreadPageStackOptions()` compose the header.
`@marktiderman/genesis-support/native` feeds both for a person's support reports.

Part of the [Genesis framework](https://github.com/marktiderman/genesis).
