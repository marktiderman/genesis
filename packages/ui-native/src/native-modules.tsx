/**
 * GenesisModulesProvider — the native modules an app opts in to, passed in
 * once near the root. Genesis never `require()`s these itself: an app that
 * has a module installed imports it and hands it over, and every component
 * that could use it falls back to plain React Native when it isn't here.
 *
 *   import { FlashList } from "@shopify/flash-list";
 *   import { Image } from "expo-image";
 *   import * as Reanimated from "react-native-reanimated";
 *   import * as GlassEffect from "expo-glass-effect";
 *   import { SymbolView } from "expo-symbols";
 *   import DateTimePicker from "@expo/ui/community/datetime-picker";
 *   import { lucideIcons } from "@marktiderman/genesis-ui-native/icons/lucide";
 *   import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router";
 *
 *   // At module scope, not inline:
 *   const modules = { list: FlashList, image: Image, reanimated: Reanimated, glass: GlassEffect,
 *                     symbol: SymbolView, icons: lucideIcons, datePicker: DateTimePicker,
 *                     navigation: { ThemeProvider, DefaultTheme, DarkTheme } };
 *   <GenesisModulesProvider modules={modules}>…</GenesisModulesProvider>
 *
 * (`GenesisNativeApp` from `@marktiderman/genesis-native` takes the same
 * object as its `modules` prop and mounts this for you.)
 *
 * | Module                         | Used by                                  | Without it                    |
 * | ------------------------------ | ---------------------------------------- | ----------------------------- |
 * | `list` (FlashList v2)          | NativeResourcePage, NotificationsPage    | FlatList / SectionList        |
 * | `image` (expo-image)           | NativeAvatar, NativeImage                | React Native `Image`          |
 * | `reanimated` (Reanimated 4)    | Toast, Drawer, Skeleton                  | React Native `Animated`       |
 * | `glass` (expo-glass-effect)    | Toast, NativeGlassSurface, update banner | the solid surface             |
 * | `symbol` (expo-symbols)        | NativeIcon on iOS                        | `icons` (lucide)              |
 * | `icons` (a lucide icon set)    | NativeIcon on Android, web, and as the SF Symbol fallback | a blank space of the icon's size |
 * | `datePicker` (@expo/ui)        | NativeDatePicker, NativeTimePicker       | @react-native-community/datetimepicker |
 * | `keyboardAvoidingView` (react-native-keyboard-controller's `KeyboardAvoidingView`) | ThreadPage: the composer follows the keyboard frame by frame (`translate-with-padding`) | React Native `KeyboardAvoidingView` |
 * | `haptics` (expo-haptics) | useHaptics, usePressFeedback, NativeComposerBar (send) | no haptics |
 * | `swipeable` (react-native-gesture-handler's `ReanimatedSwipeable`) | NativeSwipeRow, NativeRowActions, InboxPage, NativeResourceView list rows: the swipe to a row's actions | the actions on long press and as accessibility actions |
 * | `gesture` (react-native-gesture-handler's `Gesture` and `GestureDetector`) | NativeSlider, NativeRangeSlider: the thumb's drag is a native pan, so it wins over a ScrollView and the stack's swipe back | a JS PanResponder (a full-width swipe back can take a rightward drag) |
 * | `router` (expo-router's `useFocusEffect` and `Stack.Screen`) | useHideTabBar, ScreenContainer's `tabBar` and `header`: per-screen tab bar and the native header. Set once, at the root | a screen never hides the tab bar (a development warning says why); `header` does nothing (set `<Stack.Screen options>` yourself) |
 * | `menu` (`NativeSystemMenu` from `@marktiderman/genesis-ui-native/menus/expo-ui`, or @expo/ui's `MenuView`) | NativeRowActions, NativeListItem `actions`, NativeResourceView rows: the long press opens the system context menu (UIContextMenu, with the row lifted as its preview) | NativeContextMenu, a sheet of the actions |
 * | `navigation` (React Navigation's theming: from `expo-router` in an Expo Router app, which bundles its own copy; `@react-navigation/native` otherwise) | GenesisNativeApp: headers and tab bars in the brand's light and dark colors | React Navigation's default (light) theme |
 *
 * The props below are written structurally (no import of the optional
 * packages), so this package builds and type-checks without any of them.
 *
 * @stability Beta
 */
import { createContext, createElement, useContext, useMemo, type ComponentType, type ReactNode } from "react";
import type { GenesisHapticsModule } from "./hooks/use-haptics";
import type { ColorValue } from "react-native";
import type { NativeIconName } from "./icon-names";

/** The FlatList props Genesis lists pass; FlashList v2 takes the same ones. */
export interface GenesisListProps<T> {
  data: readonly T[];
  renderItem: (info: { item: T; index: number }) => ReactNode;
  keyExtractor?: (item: T, index: number) => string;
  getItemType?: (item: T, index: number) => string | number | undefined;
  stickyHeaderIndices?: number[];
  /** FlashList v2's: `offset` moves sticky headers down from the list's top (under a native header). */
  stickyHeaderConfig?: { offset?: number };
  ListHeaderComponent?: ReactNode | ComponentType<unknown> | null;
  ListEmptyComponent?: ReactNode | ComponentType<unknown> | null;
  contentContainerStyle?: Record<string, unknown>;
  refreshing?: boolean;
  onRefresh?: () => void;
  refreshControl?: ReactNode;
  testID?: string;
}

/** `FlashList` from `@shopify/flash-list` v2 (New Architecture only; no `estimatedItemSize`). */
export type GenesisListComponent = ComponentType<GenesisListProps<any>>;

/** The expo-image `Image` props Genesis passes. */
export interface GenesisImageProps {
  /** `cacheKey` keys the cache in place of the URL. */
  source: { uri: string; cacheKey?: string } | number | null;
  style?: unknown;
  contentFit?: "cover" | "contain" | "fill" | "none" | "scale-down";
  cachePolicy?: "none" | "disk" | "memory" | "memory-disk";
  placeholder?: unknown;
  placeholderContentFit?: "cover" | "contain" | "fill" | "none" | "scale-down";
  transition?: number | null;
  recyclingKey?: string | null;
  priority?: "low" | "normal" | "high" | null;
  onError?: (event: unknown) => void;
  onLoad?: (event: unknown) => void;
  accessible?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/** `Image` from `expo-image`. */
export type GenesisImageComponent = ComponentType<GenesisImageProps>;

/** `import * as Reanimated from "react-native-reanimated"` (v4). Only what Genesis calls is listed. */
export interface GenesisReanimatedModule {
  default: { View: ComponentType<any> };
  useSharedValue: <V>(initial: V) => { value: V };
  useAnimatedStyle: (updater: () => Record<string, unknown>, deps?: unknown[]) => Record<string, unknown>;
  withTiming: (toValue: number, config?: { duration?: number; easing?: unknown; reduceMotion?: unknown }, callback?: (finished?: boolean) => void) => number;
  /** Optional so older injected modules and test fakes still fit; `animateMotion` falls back to `withTiming`. */
  withSpring?: (toValue: number, config?: { damping?: number; stiffness?: number; mass?: number; velocity?: number; reduceMotion?: unknown }, callback?: (finished?: boolean) => void) => number;
  withRepeat: (animation: number, numberOfReps?: number, reverse?: boolean, callback?: unknown, reduceMotion?: unknown) => number;
  cancelAnimation: (value: { value: unknown }) => void;
  Easing: { inOut: (easing: unknown) => unknown; ease: unknown; out: (easing: unknown) => unknown; cubic: unknown; bezier?: (x1: number, y1: number, x2: number, y2: number) => unknown };
  ReduceMotion?: { System: unknown; Always: unknown; Never: unknown };
  /**
   * A layout animation for `entering` (a message rising into the thread as it's sent). Optional:
   * without it, nothing animates in.
   */
  FadeInDown?: GenesisLayoutAnimation;
}

/** A Reanimated layout animation builder (`FadeInDown`), as far as Genesis chains it. */
export interface GenesisLayoutAnimation {
  duration(ms: number): GenesisLayoutAnimation;
  reduceMotion?(mode: unknown): GenesisLayoutAnimation;
}

/** `import * as GlassEffect from "expo-glass-effect"`. */
export interface GenesisGlassModule {
  GlassView: ComponentType<{
    style?: unknown;
    glassEffectStyle?: "regular" | "clear" | "none";
    tintColor?: string;
    isInteractive?: boolean;
    colorScheme?: "auto" | "light" | "dark";
    children?: ReactNode;
    testID?: string;
    pointerEvents?: "box-none" | "none" | "box-only" | "auto";
  }>;
  isLiquidGlassAvailable: () => boolean;
  isGlassEffectAPIAvailable: () => boolean;
}

/** The expo-symbols `SymbolView` props Genesis passes. */
export interface GenesisSymbolProps {
  name: string;
  size?: number;
  tintColor?: ColorValue;
  type?: "monochrome" | "hierarchical" | "palette" | "multicolor";
  weight?: string;
  fallback?: ReactNode;
  style?: unknown;
  accessible?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/** `SymbolView` from `expo-symbols`. */
export type GenesisSymbolComponent = ComponentType<GenesisSymbolProps>;

/** A lucide-style icon component: `size`, `color`, `strokeWidth`. */
export type GenesisIconComponent = ComponentType<{ size?: number; color?: ColorValue; fill?: ColorValue; strokeWidth?: number; testID?: string }>;

/** Icon components by semantic name (`lucideIcons` from `/icons/lucide` is one). Missing names draw nothing. */
export type GenesisIconSet = Partial<Record<NativeIconName, GenesisIconComponent>>;

/** The `@expo/ui/community/datetime-picker` props Genesis passes (a drop-in for the community picker). */
export interface GenesisDatePickerProps {
  value: Date;
  mode: "date" | "time";
  display?: "default" | "compact" | "spinner" | "inline";
  presentation?: "inline" | "dialog";
  disabled?: boolean;
  onValueChange?: (event: unknown, date: Date) => void;
  onDismiss?: () => void;
  style?: unknown;
  testID?: string;
}

/** The default export of `@expo/ui/community/datetime-picker`. */
export type GenesisDatePickerComponent = ComponentType<GenesisDatePickerProps>;

/** A React Navigation theme (`ReactNavigation.Theme`): the colors Genesis sets, and the fonts it keeps. */
export interface GenesisNavigationTheme {
  dark: boolean;
  colors: { primary: ColorValue; background: ColorValue; card: ColorValue; text: ColorValue; border: ColorValue; notification: ColorValue };
  fonts?: unknown;
}

/**
 * React Navigation's theming. In an Expo Router app take it from `expo-router`: it bundles its own
 * React Navigation, and its navigators read that copy's theme, not `@react-navigation/native`'s.
 */
export interface GenesisNavigationModule {
  ThemeProvider: ComponentType<{ value: any; children: ReactNode }>;
  DefaultTheme: GenesisNavigationTheme;
  DarkTheme: GenesisNavigationTheme;
}

/** Every optional native module Genesis components can use. Each is optional on its own. */
/** react-native-keyboard-controller's `KeyboardAvoidingView`, written structurally (the same shape as genesis-chat's). */
export type KeyboardAvoidingLike = ComponentType<{
  behavior?: "height" | "padding" | "position" | "translate-with-padding";
  keyboardVerticalOffset?: number;
  automaticOffset?: boolean;
  children?: ReactNode;
  testID?: string;
}>;

/**
 * The router pieces per-screen chrome needs. In an Expo Router app pass
 * `{ useFocusEffect, StackScreen: Stack.Screen }` from `expo-router`.
 */
export interface GenesisRouterModule {
  /** Runs an effect while the screen is focused (its cleanup on blur): `useFocusEffect(useCallback(…))`. */
  useFocusEffect?: (effect: () => void | (() => void)) => void;
  /** `usePathname`: the current path, for `createPlaceExit`'s memory of where the person came from. */
  usePathname?: () => string;
  /** `Stack.Screen`: sets the current screen's native header options from inside the screen. */
  StackScreen?: ComponentType<{ options?: Record<string, unknown> }>;
}

/** One action in the system menu, as `@expo/ui/community/menu`'s MenuView takes it (react-native-menu's shape). */
export interface GenesisMenuAction {
  id: string;
  title: string;
  /** An SF Symbol name on iOS. */
  image?: string;
  attributes?: { destructive?: boolean; disabled?: boolean };
}

/** `NativeSystemMenu` from `@marktiderman/genesis-ui-native/menus/expo-ui` (or `MenuView` from `@expo/ui/community/menu`): a system menu, opened on long press with `shouldOpenOnLongPress`. */
export type GenesisMenuComponent = ComponentType<{
  title?: string;
  actions: GenesisMenuAction[];
  onPressAction?: (event: { nativeEvent: { event: string } }) => void;
  shouldOpenOnLongPress?: boolean;
  /**
   * The corner radius of the row lifted as the menu's preview, as iOS rounds a list cell's preview.
   * `NativeSystemMenu` (`@marktiderman/genesis-ui-native/menus/expo-ui`) applies it on iOS;
   * `MenuView` from `@expo/ui/community/menu` has no way to shape the preview and ignores it.
   */
  previewCornerRadius?: number;
  style?: unknown;
  testID?: string;
  children?: ReactNode;
}>;

export interface GenesisModules {
  /** expo-router's `useFocusEffect` and `Stack.Screen`: per-screen tab bar visibility and the native header from ScreenContainer. */
  router?: GenesisRouterModule;
  /** `NativeSystemMenu` from `@marktiderman/genesis-ui-native/menus/expo-ui` (or @expo/ui's `MenuView`): a row's long press opens the system context menu. Without it, NativeContextMenu's sheet. */
  menu?: GenesisMenuComponent;
  list?: GenesisListComponent;
  image?: GenesisImageComponent;
  reanimated?: GenesisReanimatedModule;
  glass?: GenesisGlassModule;
  symbol?: GenesisSymbolComponent;
  icons?: GenesisIconSet;
  datePicker?: GenesisDatePickerComponent;
  navigation?: GenesisNavigationModule;
  /** react-native-keyboard-controller's `KeyboardAvoidingView` (it takes `behavior: "translate-with-padding"`). */
  keyboardAvoidingView?: KeyboardAvoidingLike;
  /** expo-haptics (`import * as Haptics from "expo-haptics"`): `useHaptics`, `usePressFeedback`, and the primitives that answer a touch. Without it, no haptics. */
  haptics?: GenesisHapticsModule;
  /** react-native-gesture-handler's `ReanimatedSwipeable`: NativeSwipeRow and InboxPage's rows. Without it, no swipe; the actions stay on long press. */
  swipeable?: GenesisSwipeableComponent;
  /**
   * react-native-gesture-handler's `Gesture` and `GestureDetector` (`{ Gesture, GestureDetector }`):
   * a slider's drag is a native pan that the navigation stack's swipe back and a ScrollView don't
   * take over. Without it, a JS PanResponder.
   */
  gesture?: GenesisGestureModule;
  /**
   * react-native-svg (`import * as Svg from "react-native-svg"`): NativeChartContainer draws line
   * and area charts with it. Without it, bars still draw (they're views) and a line chart shows its
   * points only.
   */
  svg?: GenesisSvgModule;
  /**
   * Picks files for NativeFileUploadField (and a form's file and image fields): wrap
   * expo-document-picker's `getDocumentAsync` or expo-image-picker's `launchImageLibraryAsync`
   * and return the picked files, or `[]` when the person cancelled.
   */
  filePicker?: GenesisFilePicker;
}

/** A file a person picked on the phone: where it is, its name, and its type and size when known. */
export interface NativePickedFile {
  uri: string;
  name: string;
  /** MIME type, e.g. "image/jpeg". */
  type?: string | undefined;
  /** Bytes. */
  size?: number | undefined;
}

/**
 * Opens the system's picker; resolves to what was picked, `[]` when the person cancelled. Reject
 * when it can't pick (a permission denied, an iCloud download that failed): the field shows its
 * `labels.pickFailed` sentence, never the raw error. If your app explains a denial itself (with a
 * link to Settings, say), do that and resolve `[]`.
 */
export type GenesisFilePicker = (options: { multiple: boolean; accept?: string | undefined }) => Promise<NativePickedFile[]>;

/** The react-native-svg parts NativeChartContainer draws with. */
export interface GenesisSvgModule {
  default?: ComponentType<{ width?: number; height?: number; children?: ReactNode; testID?: string }>;
  Svg?: ComponentType<{ width?: number; height?: number; children?: ReactNode; testID?: string }>;
  Path: ComponentType<{ d: string; stroke?: ColorValue; strokeWidth?: number; fill?: ColorValue; fillOpacity?: number; testID?: string }>;
}

/** The pan gesture builder calls a slider makes (react-native-gesture-handler's `Gesture.Pan()`). */
export interface GenesisPanGesture {
  /** Points of horizontal travel before the pan takes the touch. */
  activeOffsetX(offset: number | number[]): GenesisPanGesture;
  /** Points of vertical travel that hand the touch back (to a ScrollView). */
  failOffsetY(offset: number | number[]): GenesisPanGesture;
  shouldCancelWhenOutside(value: boolean): GenesisPanGesture;
  /** Run the callbacks on the JS thread (they call React state setters). */
  runOnJS(value: boolean): GenesisPanGesture;
  onStart(callback: (event: { translationX: number }) => void): GenesisPanGesture;
  onUpdate(callback: (event: { translationX: number }) => void): GenesisPanGesture;
}

/** react-native-gesture-handler's `Gesture` (its `Pan` builder) and `GestureDetector`. */
export interface GenesisGestureModule {
  Gesture: { Pan(): GenesisPanGesture };
  GestureDetector: ComponentType<{ gesture: GenesisPanGesture; children: ReactNode }>;
}

/** The props NativeSwipeRow (and chat's swipe to reply) pass; `ReanimatedSwipeable` takes them, and its ref has `close()`. */
export type GenesisSwipeableComponent = ComponentType<{
  ref?: unknown;
  testID?: string;
  friction?: number;
  overshootLeft?: boolean;
  overshootRight?: boolean;
  /** Points from the left edge past which a release opens the left actions. */
  leftThreshold?: number;
  /** How far a drag from the right must go before it counts (a large number: never, so the list's own leftward pan wins). */
  dragOffsetFromRightEdge?: number;
  /** How hard the row drags past its actions (1: with the finger). */
  overshootFriction?: number;
  onSwipeableWillOpen?: (direction?: "left" | "right") => void;
  /** Called once the row has opened (the finger is up). */
  onSwipeableOpen?: (direction?: "left" | "right") => void;
  /** Called as the row starts to close. */
  onSwipeableWillClose?: (direction?: "left" | "right") => void;
  /** Called once the row has closed. */
  onSwipeableClose?: (direction?: "left" | "right") => void;
  /** Called when a drag to open starts. */
  onSwipeableOpenStartDrag?: (direction?: "left" | "right") => void;
  /** `translation` is Reanimated's shared value of the row's offset; its `.value` is read on the JS thread. */
  renderLeftActions?: (progress?: unknown, translation?: { value: number }) => ReactNode;
  renderRightActions?: (progress?: unknown, translation?: { value: number }) => ReactNode;
  children?: ReactNode;
}>;

const EMPTY: GenesisModules = Object.freeze({});
const GenesisModulesContext = createContext<GenesisModules>(EMPTY);

export interface GenesisModulesProviderProps {
  modules: GenesisModules;
  children: ReactNode;
}

/**
 * Pass the optional native modules the app has installed. Nested providers
 * merge: an inner one adds to or replaces what an outer one gave. Define the
 * `modules` object once at module scope (as the starter's
 * `src/lib/native-modules.ts` does): a new inline object on every render
 * re-renders every component that reads it.
 */
export function GenesisModulesProvider({ modules, children }: GenesisModulesProviderProps) {
  const outer = useContext(GenesisModulesContext);
  const value = useMemo(() => (outer === EMPTY ? modules : { ...outer, ...modules }), [outer, modules]);
  return createElement(GenesisModulesContext.Provider, { value }, children);
}

/** The modules given to the nearest `GenesisModulesProvider`; `{}` without one. */
export function useGenesisModules(): GenesisModules {
  return useContext(GenesisModulesContext);
}
