/**
 * Patterns — the layer between primitives and layouts.
 *
 * Admission test (docs/FRAMEWORK.md): "Does it combine 2+ primitives into a
 * recurring shape?" Patterns may lean on primitives only. Banned from the
 * tier: data fetching and routing.
 *
 * Domain vocabulary is NOT banned here — it is banned from *primitives*, and
 * carrying it is one of the things that makes a component a pattern. Per the
 * contract's most load-bearing test: "A primitive that knows the words
 * `onTrack`, `atRisk`, `engagement` or `quarterlyGoal` is not a primitive — it is a
 * pattern." `StatusBadge` is exactly that case and lives here for that reason.
 *
 * Everything here previously lived in `components/ui/` (primitives) or
 * `components/data/` (data-bound), in both cases one layer away from where
 * the contract puts it. Rule 2 — downward dependencies only — is only
 * enforceable once each component sits in the folder its layer names.
 */

export { EmptyState, NoFeaturesFound, NoFeedbackFound, NoSearchResults, type EmptyStateProps } from "./empty-state";
export { FormField, FormLabel, FormError, FormDescription } from "./form-field";
export { PageLoading, pageLoadingVariants, type PageLoadingProps } from "./page-loading";
export { SettingsRow, type SettingsRowProps } from "./settings-row";
export {
  SortableList,
  type SortableListProps,
  type SortableListItemContext,
  type SortableListReorder,
} from "./sortable-list";
export {
  StatusBadge,
  statusBadgeVariants,
  type StatusBadgeProps,
  type StatusBadgeStatus,
} from "./status-badge";
export { ToggleRow, type ToggleRowProps } from "./toggle-row";
export { UserAvatar, userAvatarVariants, type UserAvatarProps } from "./user-avatar";
export { ViewToggle, type ViewMode } from "./view-toggle";
export { ViewSettings } from "./view-settings";
export {
  AuthForm,
  AUTH_PROVIDER_NAMES,
  type AuthFormClient,
  type AuthFormError,
  type AuthFormMode,
  type AuthFormNotice,
  type AuthFormNoticeKind,
  type AuthFormProps,
  type AuthFormProvider,
  type AuthFormResult,
  type AuthFormSuccess,
  type AuthSignInMethod,
} from "./auth-form";

// Messaging: ThreadPage, ThreadList, ComposerBar (and InboxPage, InboxLayout) on the shared conversation contract.
export * from "./messaging";

// Gallery / media patterns.
export { GALLERY_DEFAULTS, type GalleryItem, type GalleryTileAspect } from "./gallery-types";
export { Rating, nextRating, type RatingProps } from "./rating";
export { GalleryGrid, type GalleryGridProps, type GallerySelectionDetail } from "./gallery-grid";
export {
  justifyRows,
  galleryItemRatio,
  DEFAULT_GALLERY_RATIO,
  type JustifiedRow,
  type JustifiedTile,
} from "./gallery-layout";
export { Lightbox, defaultLightboxLabels, type LightboxProps, type LightboxLabels } from "./lightbox";
export { GalleryCard, type GalleryCardProps } from "./gallery-card";
export { LiveIndicator, type LiveIndicatorProps, type LiveIndicatorState } from "./live-indicator";

export { WhatsNewSheet, type WhatsNewSheetProps, type WhatsNewNote } from "./whats-new-sheet";
export { ConfirmDialog, useConfirm, type ConfirmDialogProps, type ConfirmOptions } from "./confirm-dialog";
export { CopyButton, type CopyButtonProps } from "./copy-button";
export { OutcomeList, outcomeCounts, type ItemOutcome, type OutcomeListProps } from "./outcome-list";
