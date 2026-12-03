export { NativeText, textVariants } from "./text";
export type { NativeTextProps, TextPreset } from "./text";

export { NativeButton, buttonVariants, buttonTextVariants } from "./button";
export type { NativeButtonProps } from "./button";

export {
  NativeCard,
  NativeCardHeader,
  NativeCardTitle,
  NativeCardDescription,
  NativeCardContent,
  NativeCardFooter,
} from "./card";
export type { NativeCardProps, NativeCardTitleProps } from "./card";

export { NativeHeaderCard } from "./header-card";
export type { NativeHeaderCardProps } from "./header-card";

// --- C2 Tier-1 primitives (PRD-07 Phase C2) ---

export { NativeToastProvider, useToast } from "./toast";
export type {
  NativeToastOptions,
  NativeToastProviderProps,
  NativeToastVariant,
} from "./toast";

export { NativeSheet, NativeSheetProvider, NativeSheetScrollView } from "./sheet";
export type { NativeSheetLibrary, NativeSheetProps, NativeSheetProviderProps } from "./sheet";

export { NativeFullScreenModal, FULL_SCREEN_DARK } from "./full-screen-modal";
export type { NativeFullScreenModalProps } from "./full-screen-modal";

export {
  NativePopover,
  NativePopoverTrigger,
  NativePopoverContent,
} from "./popover";
export type {
  NativePopoverProps,
  NativePopoverTriggerProps,
  NativePopoverContentProps,
} from "./popover";

export { NativeDrawer } from "./drawer";
export type { NativeDrawerProps } from "./drawer";

export {
  NativeAccordion,
  NativeAccordionItem,
  NativeAccordionTrigger,
  NativeAccordionContent,
} from "./accordion";
export type {
  NativeAccordionProps,
  NativeAccordionItemProps,
  NativeAccordionTriggerProps,
  NativeAccordionContentProps,
  NativeAccordionType,
} from "./accordion";

export { NativeCombobox } from "./combobox";
export type { NativeComboboxProps, NativeComboboxOption } from "./combobox";

export { NativeDatePicker, NativeTimePicker } from "./date-time-picker";
export type {
  NativeDatePickerProps,
  NativeTimePickerProps,
} from "./date-time-picker";

export { NativeNumberInput } from "./number-input";
export type { NativeNumberInputProps } from "./number-input";

// --- C3 Tier-2 primitives (PRD-07 Phase C3) ---

export { NativeStepper } from "./stepper";
export type { NativeStepperProps, NativeStepperStep } from "./stepper";

export { NativeSlider, NativeRangeSlider } from "./slider";
export type {
  NativeSliderProps,
  NativeRangeSliderProps,
} from "./slider";

export { NativeSegmentedControl } from "./segmented-control";
export type {
  NativeSegmentedControlProps,
  NativeSegmentedControlOption,
} from "./segmented-control";

export { NativeChip, NativeChipGroup } from "./chip-group";
export type {
  NativeChipProps,
  NativeChipGroupProps,
  NativeChipGroupMode,
  NativeChipGroupValue,
} from "./chip-group";

export { NativePagination } from "./pagination";
export type { NativePaginationProps } from "./pagination";

export { NativeEmptyState } from "./empty-state";
export type {
  NativeEmptyStateProps,
  NativeEmptyStateVariant,
} from "./empty-state";

export { NativeInlineAlert, NativeBanner } from "./inline-alert";
export type {
  NativeInlineAlertProps,
  NativeBannerProps,
  NativeInlineAlertVariant,
} from "./inline-alert";

// --- C4 composite patterns (PRD-07 Phase C4) ---

export { NativeListItem, NativeListItemDivider } from "./list-item";
export type { NativeListItemProps } from "./list-item";

export { NativeSectionListHeader } from "./section-list";
export type { NativeSectionListHeaderProps } from "./section-list";

export { NativeSearchBar } from "./search-bar";
export type { NativeSearchBarProps } from "./search-bar";

export { NativeRefreshControl } from "./refresh-control";
export type { NativeRefreshControlProps } from "./refresh-control";

export { NativeBadge, badgeVariants, badgeTextVariants } from "./badge";
export type { NativeBadgeProps } from "./badge";
export { NativeTierBadge } from "./tier-badge";
export type { NativeTierBadgeProps } from "./tier-badge";

export { NativeInput } from "./input";
export type { NativeInputProps } from "./input";

export { NativeSeparator } from "./separator";
export type { NativeSeparatorProps } from "./separator";

export { NativeSkeleton } from "./skeleton";
export type { NativeSkeletonProps } from "./skeleton";

export { NativeLoadingState } from "./loading-state";
export type { NativeLoadingStateProps, NativeLoadingStateEdge } from "./loading-state";

export {
  NativeAlert,
  NativeAlertTitle,
  NativeAlertDescription,
  alertVariants,
} from "./alert";
export type {
  NativeAlertProps,
  NativeAlertTitleProps,
  NativeAlertDescriptionProps,
} from "./alert";

export { NativeAvatar } from "./avatar";
export type { NativeAvatarProps } from "./avatar";

export { NativeProgress } from "./progress";
export type { NativeProgressProps } from "./progress";

// --- New components ---

export { NativeCheckbox } from "./checkbox";
export type { NativeCheckboxProps } from "./checkbox";

export {
  NativeDialog,
  NativeDialogContent,
  NativeDialogHeader,
  NativeDialogTitle,
  NativeDialogDescription,
  NativeDialogFooter,
} from "./dialog";
export type {
  NativeDialogProps,
  NativeDialogContentProps,
  NativeDialogHeaderProps,
  NativeDialogTitleProps,
  NativeDialogDescriptionProps,
  NativeDialogFooterProps,
} from "./dialog";

export {
  NativeDropdownMenu,
  NativeDropdownMenuTrigger,
  NativeDropdownMenuContent,
  NativeDropdownMenuItem,
} from "./dropdown-menu";
export type {
  NativeDropdownMenuProps,
  NativeDropdownMenuTriggerProps,
  NativeDropdownMenuContentProps,
  NativeDropdownMenuItemProps,
} from "./dropdown-menu";

export { NativeLabel } from "./label";
export type { NativeLabelProps } from "./label";

export { NativeChoiceCard } from "./choice-card";
export type { NativeChoiceCardProps, NativeChoiceCardRadioProps, NativeChoiceCardCheckboxProps, NativeChoiceCardPressProps } from "./choice-card";
export { NativeRadioGroup, NativeRadioGroupItem } from "./radio-group";
export type {
  NativeRadioGroupProps,
  NativeRadioGroupItemProps,
} from "./radio-group";

export {
  NativeSelect,
  NativeSelectTrigger,
  NativeSelectContent,
  NativeSelectItem,
} from "./select";
export type {
  NativeSelectProps,
  NativeSelectTriggerProps,
  NativeSelectContentProps,
  NativeSelectItemProps,
} from "./select";

export { NativeSwitch, NativeSwitchLabel } from "./switch";
export type { NativeSwitchProps, NativeSwitchLabelProps } from "./switch";

export {
  NativeTabs,
  NativeTabsList,
  NativeTabsTrigger,
  NativeTabsContent,
} from "./tabs";
export type {
  NativeTabsProps,
  NativeTabsListProps,
  NativeTabsTriggerProps,
  NativeTabsContentProps,
} from "./tabs";

export { NativeTextarea } from "./textarea";
export type { NativeTextareaProps } from "./textarea";

export { NativeToggle, toggleVariants } from "./toggle";
export type { NativeToggleProps } from "./toggle";

export {
  NativeTooltip,
  NativeTooltipTrigger,
  NativeTooltipContent,
} from "./tooltip";
export type {
  NativeTooltipProps,
  NativeTooltipTriggerProps,
  NativeTooltipContentProps,
} from "./tooltip";

// --- Layout primitives (promoted from Acme incubator, PRD-46 WC-A4) ---

export { Stack, Inline, Box, Grid, spaceScale, spacingClass } from "./layout";
export type {
  StackProps,
  InlineProps,
  BoxProps,
  BoxBackground,
  GridProps,
  SpaceToken,
  SpacingPrefix,
  FlexAlign,
  FlexJustify,
} from "./layout";

// --- Optional native modules (FlashList, expo-image, Reanimated, Liquid Glass, SF Symbols, @expo/ui) ---

export { GenesisModulesProvider, useGenesisModules } from "../native-modules";
export type {
  GenesisModules,
  GenesisModulesProviderProps,
  GenesisListComponent,
  GenesisListProps,
  GenesisImageComponent,
  GenesisImageProps,
  GenesisReanimatedModule,
  GenesisLayoutAnimation,
  GenesisSwipeableComponent,
  GenesisGestureModule,
  GenesisPanGesture,
  GenesisRouterModule,
  GenesisMenuComponent,
  GenesisMenuAction,
  GenesisGlassModule,
  GenesisSymbolComponent,
  GenesisSymbolProps,
  GenesisIconComponent,
  GenesisIconSet,
  GenesisDatePickerComponent,
  GenesisDatePickerProps,
  GenesisNavigationModule,
  GenesisNavigationTheme,
  GenesisSvgModule,
  GenesisFilePicker,
  NativePickedFile,
  KeyboardAvoidingLike,
} from "../native-modules";

export { NativeIcon } from "./icon";
export type { NativeIconProps } from "./icon";
export { NATIVE_ICON_NAMES, SF_SYMBOLS, isNativeIconName } from "../icon-names";
export type { NativeIconName } from "../icon-names";

export { NativeImage } from "./image";
export type { NativeImageProps } from "./image";

export { NativeGlassSurface, useLiquidGlass, useReduceTransparency } from "./glass-surface";
export type { NativeGlassSurfaceProps } from "./glass-surface";

export {
  NativeThreadList,
  threadListMode,
  threadNearBottom,
  THREAD_AT_BOTTOM_POINTS,
} from "./thread-list";
export type { NativeThreadListProps, NativeThreadListHandle, ThreadRowInfo } from "./thread-list";
export { NativeComposerBar } from "./composer-bar";
export type { NativeComposerBarProps, ComposerMode, ComposerTone, ComposerSendAction } from "./composer-bar";
export { NativeSwipeRow, closeOpenSwipeRow } from "./swipe-row";
export type { NativeSwipeRowProps } from "./swipe-row";
export { NativeRowActions } from "./row-actions";
export type { NativeRowActionsProps } from "./row-actions";
export type { RowActionsMenuProps } from "./use-row-actions";
export { NativeContextMenu } from "./context-menu";
export type { NativeContextMenuProps, NativeContextMenuAction } from "./context-menu";

// --- Gallery and media primitives ---

export { GALLERY_DEFAULTS, type GalleryItem, type GalleryTileAspect } from "./gallery-types";
export { justifyRows, galleryItemRatio, DEFAULT_GALLERY_RATIO } from "./gallery-layout";
export type { JustifiedRow, JustifiedTile } from "./gallery-layout";

export { NativeRating, nextRating } from "./rating";
export type { NativeRatingProps, NativeRatingSize, NativeRatingTone } from "./rating";

export { NativeGalleryGrid } from "./gallery-grid";
export type { NativeGalleryGridProps, NativeGalleryLayout } from "./gallery-grid";

export { NativeLightbox, defaultNativeLightboxLabels } from "./lightbox";
export type { NativeLightboxProps, NativeLightboxLabels } from "./lightbox";
export {
  NativeZoomablePhoto,
  lightboxShouldDismiss,
  lightboxPinchScale,
  lightboxTouchDistance,
  lightboxPanLimit,
  LIGHTBOX_DISMISS_DISTANCE,
  LIGHTBOX_DISMISS_VELOCITY,
  LIGHTBOX_MAX_ZOOM,
  LIGHTBOX_DOUBLE_TAP_MS,
} from "./lightbox-zoom";
export type { NativeZoomablePhotoProps } from "./lightbox-zoom";

export { NativeGalleryCard } from "./gallery-card";
export type { NativeGalleryCardProps } from "./gallery-card";

export { NativeLiveIndicator } from "./live-indicator";
export type { NativeLiveIndicatorProps, NativeLiveIndicatorState, NativeLiveIndicatorVariant } from "./live-indicator";

export { NativeTabBar } from "./tab-bar";
export type { NativeTabBarItem, NativeTabBarProps } from "./tab-bar";
export { NativeBulkBar } from "./bulk-bar";
export type { NativeBulkAction, NativeBulkBarProps } from "./bulk-bar";
export { NativeShareSheet } from "./share-sheet";
export type { NativeShareSheetProps } from "./share-sheet";
export { NativeWhatsNewSheet } from "./whats-new-sheet";
export type { NativeWhatsNewNote, NativeWhatsNewSheetProps } from "./whats-new-sheet";

// --- Web parity twins (ui-parity.json): the genesis-ui components' phone counterparts ---

export { NativeButtonGroup } from "./button-group";
export type { NativeButtonGroupProps } from "./button-group";
export { NativeInputGroup } from "./input-group";
export type { NativeInputGroupProps } from "./input-group";
export { NativePasswordToggleField } from "./input-group";
export type { NativePasswordToggleFieldProps } from "./input-group";
export { NativeInputOTP } from "./input-otp";
export type { NativeInputOTPProps } from "./input-otp";
export { NativeCalendar } from "./calendar";
export type { NativeCalendarProps, NativeCalendarRange } from "./calendar";
export { NativeCarousel } from "./carousel";
export type { NativeCarouselProps } from "./carousel";
export { NativeChartContainer } from "./chart";
export type { NativeChartContainerProps, NativeChartConfig } from "./chart";
export { NativeSortableList } from "./sortable-list";
export type { NativeSortableListProps, NativeSortableListItemContext, NativeSortableListLabels } from "./sortable-list";
export { NativeStatCard } from "./stat-card";
export type { NativeStatCardProps, NativeStatCardColor } from "./stat-card";
export { NativeStatusBadge } from "./stat-card";
export type { NativeStatusBadgeProps } from "./stat-card";
export { NativeUserAvatar } from "./stat-card";
export type { NativeUserAvatarProps } from "./stat-card";
export { NativeReadinessChip } from "./resource";
export type { NativeReadinessChipProps } from "./resource";
export { NativeHeadlineNumbers } from "./resource";
export type { NativeHeadlineNumbersProps } from "./resource";
export { NativeSummaryCard } from "./resource";
export type { NativeSummaryCardProps } from "./resource";
export { NativeFollowUpList } from "./resource";
export type { NativeFollowUpListProps, NativeFollowUpEntry } from "./resource";
export { NativeResponsesToolbar } from "./resource";
export type { NativeResponsesToolbarProps, NativeResponsesView } from "./resource";
export { NativeSettingsRow } from "./settings-row";
export type { NativeSettingsRowProps } from "./settings-row";
export { NativeToggleRow } from "./settings-row";
export type { NativeToggleRowProps } from "./settings-row";
export { NativeResourceSettingsPage } from "./settings-row";
export type { NativeResourceSettingsPageProps, NativeResourceSettingsSection } from "./settings-row";
export { NativeNoFeaturesFound, NativeNoFeedbackFound, NativeNoSearchResults } from "./empty-state";
export { NativeWorkspaceSwitcher } from "./workspace-switcher";
export type { NativeWorkspaceSwitcherProps } from "./workspace-switcher";
