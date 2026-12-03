/**
 * @feat:chat
 * Every word the native chat screens say, in one catalog an app can override
 * (translate, rename "Message" to "Note"). `{name}` and `{count}` are filled in.
 */
import { defaultInboxActionLabels, type ChatInboxActionLabels } from "../react/inbox-actions";
import { chatOrganiseCopy, type ChatOrganiseCopy } from "./organise-copy";

/**
 * Topics, scheduled send, availability, broadcast, search and moderation are in `ChatOrganiseCopy`;
 * the inbox row actions' words in `ChatInboxActionLabels`, shared with the web inbox.
 */
export interface ChatNativeCopy extends ChatOrganiseCopy, ChatInboxActionLabels {
  inboxTitle: string;
  inboxEmptyTitle: string;
  inboxEmptyBody: string;
  inboxErrorTitle: string;
  startConversation: string;
  startConversationTitle: string;
  untitled: string;
  you: string;
  someone: string;
  youPrefix: string;
  mentionedYou: string;
  threadEmptyTitle: string;
  threadEmptyBody: string;
  /** The conversation or its first page couldn't be read, and there's nothing to show. */
  threadErrorTitle: string;
  threadErrorBody: string;
  /** The phone is offline (NetInfo), in the thread's status line. */
  waitingForNetwork: string;
  /** Online, but the live channel hasn't joined (yet, or again). */
  connecting: string;
  /** The pill over the composer when new messages came in below where you are. */
  newMessagesPillOne: string;
  newMessagesPill: string;
  /** VoiceOver's hint on the pill. */
  newMessagesPillHint: string;
  loadEarlier: string;
  newMessages: string;
  placeholder: string;
  send: string;
  attach: string;
  attachLibrary: string;
  attachCamera: string;
  attachPaste: string;
  removeAttachment: string;
  replyingTo: string;
  cancelReply: string;
  cantPost: string;
  /** Your role in a conversation couldn't be read (offline): with Retry. */
  accessError: string;
  cantPostAdmins: string;
  cantPostClosed: string;
  recordVoice: string;
  recordHint: string;
  slideToCancel: string;
  releaseToCancel: string;
  lockedHint: string;
  stopAndSend: string;
  cancelRecording: string;
  micDenied: string;
  tooShort: string;
  /** A recording whose stop failed or left no file. */
  recordingFailed: string;
  /** A recording ended by a call, Siri, another app or the app leaving the screen. */
  recordingInterrupted: string;
  play: string;
  /** The bubble's VoiceOver actions on a voice note. */
  playVoice: string;
  pauseVoice: string;
  changeSpeed: string;
  /** The bubble's VoiceOver action for the nth of several photos. */
  openPhotoN: string;
  pause: string;
  speed: string;
  voiceMessage: string;
  voice: string;
  photo: string;
  file: string;
  video: string;
  /** Video messages (recorder, upload, player), link previews and app attachment cards. */
  recordVideo: string;
  recordVideoHint: string;
  startVideo: string;
  stopVideo: string;
  flipCamera: string;
  closeRecorder: string;
  cameraDenied: string;
  openSettings: string;
  cameraFailed: string;
  videoTooShort: string;
  /** "0:12 of 2:00", the recorder's timer. */
  videoElapsed: string;
  videoUploading: string;
  videoUploadFailed: string;
  videoOffline: string;
  videoForbidden: string;
  videoCantPlay: string;
  /** A take that the camera didn't hand over. */
  videoTakeFailed: string;
  tryAgain: string;
  cancelUpload: string;
  videoProcessing: string;
  videoFailed: string;
  playVideo: string;
  pauseVideo: string;
  mute: string;
  unmute: string;
  fullScreen: string;
  /** "Video, 0:42". */
  videoMessage: string;
  /** A link preview card's label: "{title}, {site}". */
  linkPreview: string;
  openLink: string;
  /** The bubble's VoiceOver action for its link preview. */
  openLinkAction: string;
  attachmentCard: string;
  /** Under an attachment card whose action failed (ticking a task offline). */
  cardActionFailed: string;
  /** Under an attachment card whose action ran too long (`cardActionTimeoutMs`). */
  cardActionTimedOut: string;
  /** A voice note's transcript: still being made, its VoiceOver label, and the toggle for a long one. */
  transcribing: string;
  transcriptLabel: string;
  showMore: string;
  showLess: string;
  openImage: string;
  closeViewer: string;
  photoOf: string;
  sharePhoto: string;
  savePhoto: string;
  photoSaved: string;
  photosDenied: string;
  viewerHint: string;
  sending: string;
  notSent: string;
  /** Message status under the last message you sent (`ChatThreadScreen receipts`). */
  receiptSending: string;
  receiptSent: string;
  receiptDelivered: string;
  /** Read, when the server has no read time (a database before chat 0006). */
  receiptRead: string;
  receiptReadAt: string;
  receiptReadBy: string;
  receiptReadByEveryone: string;
  /** The hint on "Read by N", and the title of the sheet it opens. */
  receiptReadersHint: string;
  receiptReadersTitle: string;
  retry: string;
  /** On a message whose file didn't survive a relaunch: pick it again. */
  attachAgain: string;
  discard: string;
  deleted: string;
  edited: string;
  react: string;
  /** The long-press sheet's "+": every emoji. */
  moreReactions: string;
  addEmoji: string;
  emojiPicker: string;
  searchEmoji: string;
  noEmoji: string;
  recentEmoji: string;
  emojiSmileys: string;
  emojiPeople: string;
  emojiNature: string;
  emojiFood: string;
  emojiTravel: string;
  emojiActivities: string;
  emojiObjects: string;
  emojiSymbols: string;
  emojiFlags: string;
  reply: string;
  copy: string;
  copied: string;
  delete: string;
  deleteConfirm: string;
  cancel: string;
  actionFailed: string;
  messageActions: string;
  reactions: string;
  tooLarge: string;
  notAllowedType: string;
  tooMany: string;
  // The Messages look: the inbox's filters and search, the + list, tapbacks and the details screen.
  /** The inbox's filter menu: every conversation. */
  filterAll: string;
  filterUnread: string;
  filterGroups: string;
  /** VoiceOver's name for the filter menu's button. */
  filters: string;
  filterMenuTitle: string;
  /** The filter menu's link to the archived conversations. */
  archived: string;
  scheduledMessages: string;
  back: string;
  /** The inbox's search field. */
  search: string;
  searchMessagesFor: string;
  noMatchTitle: string;
  noMatchBody: string;
  noUnreadTitle: string;
  filteredEmptyTitle: string;
  pinnedConversation: string;
  unread: string;
  closeMenu: string;
  /** The composer's + button. */
  more: string;
  moreHint: string;
  /** The + list's items. */
  camera: string;
  photos: string;
  audio: string;
  sendLater: string;
  sendAudio: string;
  tapback: string;
  /** The thread header's hint: it opens the details. */
  conversationInfo: string;
  /** The details screen's buttons and rows. */
  searchInConversation: string;
  archiveConversation: string;
  moveToInbox: string;
  members: string;
  membersOne: string;
  /** Under the name of the conversation with yourself. */
  justYou: string;
  admin: string;
  member: string;
  settingsFailed: string;
  jumpToNewest: string;
  /** The thread's time separators: "**Today** 9:41 AM", "**Yesterday** …", "**Mon, Nov 3** at 9:41 AM". */
  today: string;
  yesterday: string;
  atTime: string;
  /** The "+N" chip after the first three tapbacks on a bubble. */
  moreReactionsCount: string;
  /** `reactions` and `moreReactionsCount` for one (`countText` picks it). Optional: without it the plural is used. */
  reactionsOne?: string;
  moreReactionsCountOne?: string;
  /** A tapback chip, to a screen reader: "🎉, 2 reactions, including you". */
  reactionChip?: string;
  /** Added to `reactionChip` when one of the reactions is yours. */
  includingYou?: string;
  /** A tapback chip's hint: what a tap does. */
  addReactionHint?: string;
  removeReactionHint?: string;
  /** The words under the details screen's round buttons; Pin and Unpin are `pin` and `unpin`. */
  searchCaption?: string;
  scheduledCaption?: string;
}

export const chatNativeCopy: ChatNativeCopy = {
  ...chatOrganiseCopy,
  inboxTitle: "Messages",
  inboxEmptyTitle: "No conversations yet",
  inboxEmptyBody: "When someone messages you, or you start a conversation, it shows up here.",
  inboxErrorTitle: "Couldn't load your messages",
  startConversation: "New message",
  startConversationTitle: "Message someone",
  untitled: "Conversation",
  you: "You",
  someone: "Someone",
  youPrefix: "You: ",
  mentionedYou: "Mentioned you",
  ...defaultInboxActionLabels,
  threadEmptyTitle: "No messages yet",
  threadEmptyBody: "Say hello below.",
  threadErrorTitle: "Couldn't load messages",
  threadErrorBody: "Check your connection, then try again.",
  waitingForNetwork: "Waiting for network…",
  connecting: "Connecting…",
  newMessagesPillOne: "1 new message",
  newMessagesPill: "{count} new messages",
  newMessagesPillHint: "Goes to the newest message",
  loadEarlier: "Load earlier messages",
  newMessages: "New messages",
  placeholder: "Message",
  send: "Send",
  attach: "Add a photo or file",
  attachLibrary: "Photo library",
  attachCamera: "Take a photo",
  attachPaste: "Paste picture",
  removeAttachment: "Remove {name}",
  replyingTo: "Replying to {name}",
  cancelReply: "Cancel reply",
  cantPost: "You can't post in this conversation.",
  accessError: "This conversation couldn't be loaded. Check your connection and try again.",
  cantPostAdmins: "Only admins can post here.",
  cantPostClosed: "This conversation is closed.",
  recordVoice: "Record a voice message",
  recordHint: "Hold to record, slide left to cancel, slide up to lock.",
  slideToCancel: "‹ Slide to cancel",
  releaseToCancel: "Release to cancel",
  lockedHint: "Recording. Tap send when you're done.",
  stopAndSend: "Send voice message",
  cancelRecording: "Delete recording",
  micDenied: "Turn on the microphone for this app in Settings to record.",
  tooShort: "Hold to record a voice message.",
  recordingFailed: "The voice message couldn't be saved. Try recording it again.",
  recordingInterrupted: "Recording stopped, so it wasn't sent. Hold to record again.",
  play: "Play",
  playVoice: "Play voice message",
  pauseVoice: "Pause voice message",
  changeSpeed: "Change playback speed",
  openPhotoN: "Open photo {n}",
  pause: "Pause",
  speed: "Playback speed {rate}",
  voiceMessage: "Voice message, {duration}",
  voice: "Voice message",
  photo: "Photo",
  file: "File",
  video: "Video",
  recordVideo: "Record a video",
  recordVideoHint: "Tap to start and tap again to send, or hold and let go to send.",
  startVideo: "Start recording",
  stopVideo: "Stop and send",
  flipCamera: "Switch camera",
  closeRecorder: "Close the camera",
  cameraDenied: "Turn on the camera and microphone for this app in Settings to record a video.",
  openSettings: "Open Settings",
  cameraFailed: "The camera couldn't start.",
  videoTooShort: "That was too short to send. Hold longer, or tap to start and tap again to stop.",
  videoElapsed: "{elapsed} of {limit}",
  videoUploading: "Sending video, {percent}%",
  videoUploadFailed: "The video didn't send.",
  videoOffline: "The video didn't send. Check your connection and retry.",
  videoForbidden: "You can't post in this conversation.",
  videoCantPlay: "This video can't play right now.",
  videoTakeFailed: "That take didn't record. Try again.",
  tryAgain: "Try again",
  cancelUpload: "Cancel video",
  videoProcessing: "Processing video",
  videoFailed: "This video couldn't be processed.",
  playVideo: "Play video",
  pauseVideo: "Pause video",
  mute: "Mute",
  unmute: "Unmute",
  fullScreen: "Full screen",
  videoMessage: "Video, {duration}",
  linkPreview: "{title}, {site}",
  openLink: "Opens the link",
  openLinkAction: "Open link",
  attachmentCard: "{title}, {subtitle}",
  cardActionFailed: "That didn't work. Try again.",
  cardActionTimedOut: "That's taking too long. Try again.",
  transcribing: "Transcribing…",
  transcriptLabel: "Transcript: {text}",
  showMore: "Show more",
  showLess: "Show less",
  openImage: "Open photo",
  closeViewer: "Close",
  photoOf: "Photo {n} of {count}",
  sharePhoto: "Share photo",
  savePhoto: "Save to Photos",
  photoSaved: "Saved to Photos",
  photosDenied: "Allow this app to add to Photos in Settings to save.",
  viewerHint: "Swipe up or down for the next or previous photo.",
  sending: "Sending",
  notSent: "Not sent",
  receiptSending: "Sending…",
  receiptSent: "Sent",
  receiptDelivered: "Delivered",
  receiptRead: "Read",
  receiptReadAt: "Read {time}",
  receiptReadBy: "Read by {count}",
  receiptReadByEveryone: "Read by everyone",
  receiptReadersHint: "Shows who has read it",
  receiptReadersTitle: "Read by",
  retry: "Retry",
  attachAgain: "Attach again",
  discard: "Delete",
  deleted: "Message deleted",
  edited: "edited",
  react: "React with {emoji}",
  moreReactions: "More reactions",
  addEmoji: "Add emoji",
  emojiPicker: "Emoji",
  searchEmoji: "Search emoji",
  noEmoji: "No emoji found",
  recentEmoji: "Recent",
  emojiSmileys: "Smileys and emotion",
  emojiPeople: "People and body",
  emojiNature: "Animals and nature",
  emojiFood: "Food and drink",
  emojiTravel: "Travel and places",
  emojiActivities: "Activities",
  emojiObjects: "Objects",
  emojiSymbols: "Symbols",
  emojiFlags: "Flags",
  reply: "Reply",
  copy: "Copy",
  copied: "Copied",
  delete: "Delete",
  deleteConfirm: "Delete this message for everyone?",
  cancel: "Cancel",
  actionFailed: "That didn't work",
  messageActions: "Message actions",
  reactions: "{count} reactions",
  tooLarge: "{name} is too large to send.",
  notAllowedType: "{name} can't be sent.",
  tooMany: "At most {count} attachments in one message.",
  // The Messages look.
  filterAll: "All Messages",
  filterUnread: "Unread",
  filterGroups: "Groups",
  filters: "Filters",
  filterMenuTitle: "Show",
  archived: "Archived",
  scheduledMessages: "Scheduled Messages",
  back: "Back",
  search: "Search",
  searchMessagesFor: "Search messages for “{text}”",
  noMatchTitle: "No conversations match",
  noMatchBody: "Try searching the messages to look inside them.",
  noUnreadTitle: "You're all caught up",
  filteredEmptyTitle: "Nothing here",
  pinnedConversation: "{name}, pinned",
  unread: "Unread",
  closeMenu: "Close",
  more: "More",
  moreHint: "Camera, photos, audio and more",
  camera: "Camera",
  photos: "Photos",
  audio: "Audio",
  sendLater: "Send Later",
  sendAudio: "Send audio",
  tapback: "Tapback {emoji}",
  conversationInfo: "Conversation info",
  searchInConversation: "Search in conversation",
  archiveConversation: "Archive Conversation",
  moveToInbox: "Move to Inbox",
  members: "{count} members",
  membersOne: "1 member",
  justYou: "Just you",
  admin: "Admin",
  member: "Member",
  settingsFailed: "Couldn't save that",
  jumpToNewest: "Go to the newest message",
  today: "Today",
  yesterday: "Yesterday",
  atTime: "at {time}",
  moreReactionsCount: "{count} more reactions",
  reactionsOne: "1 reaction",
  moreReactionsCountOne: "1 more reaction",
  reactionChip: "{emoji}, {reactions}",
  includingYou: "including you",
  addReactionHint: "Adds your reaction.",
  removeReactionHint: "Removes your reaction.",
  searchCaption: "Search",
  scheduledCaption: "Scheduled",
};

export type ChatNativeCopyOverrides = Partial<ChatNativeCopy>;

// Optional keys whose English default is a variant of another key (a singular, a short caption).
// When an app overrides the main key but not its variant, the variant falls back to the app's
// words (the key itself), not the English default beside them.
const VARIANT_OF = [
  ["reactionsOne", "reactions"],
  ["moreReactionsCountOne", "moreReactionsCount"],
  ["searchCaption", "search"],
  ["scheduledCaption", "scheduledMessages"],
] as const satisfies readonly (readonly [keyof ChatNativeCopy, keyof ChatNativeCopy])[];

export function resolveChatCopy(overrides?: ChatNativeCopyOverrides): ChatNativeCopy {
  if (!overrides) return chatNativeCopy;
  const copy: ChatNativeCopy = { ...chatNativeCopy, ...overrides };
  for (const [variant, main] of VARIANT_OF) {
    if (overrides[main] !== undefined && overrides[variant] === undefined) delete copy[variant];
  }
  return copy;
}

/**
 * A `{count}` phrase with its singular: `countText(copy.reactions, copy.reactionsOne, 1)` is "1 reaction".
 * Without a singular the plural is used.
 */
export function countText(other: string, one: string | undefined, count: number): string {
  return fill(count === 1 && one ? one : other, { count });
}

/** `fill("Replying to {name}", { name: "Sam" })`. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}
