/**
 * Components: real push notifications on this phone, with no backend. The workbench has no sign-in
 * and its push block is off (`starter.config.ts` `push: false`), so this screen uses the block's
 * standalone pieces: the permission store and its soft prompt sheet (genesis-native/push), chat's
 * push payload and its Reply and Mark read actions (genesis-chat/push), and the rich push payload
 * the Notification Service Extension reads (the sender's photo, an attached image). It asks for this
 * phone's Expo push token and sends to it through Expo's push service from the phone itself, so the
 * pushes arrive as a server's would: on the lock screen, in Notification Center, with their buttons.
 *
 * While the screen is open it shows banners in the foreground (its own notification handler, removed
 * when it closes) and reports what arrived and what was tapped, the action's id included.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState, Linking, Platform, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { chatPushPayload, registerChatNotificationActions } from "@marktiderman/genesis-chat/push";
import {
  canPush,
  createPermissionStore,
  notificationAction,
  notificationSettingsCopy,
  PushPromptSheet,
  richPushMessage,
  type NotificationResponseLike,
  type PushPermissionStatus,
} from "@marktiderman/genesis-native/push";
import { NativeButton, NativeText } from "@marktiderman/genesis-ui-native";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import starter from "../../../starter.config";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
/** A sample conversation: chat's payload files a message under its conversation (a uuid). */
const SAMPLE_CONVERSATION = "6f1c2a3e-8b4d-4e5f-9a7b-1c2d3e4f5a6b";
const ADA = { id: "sample-ada", name: "Ada Lovelace", avatarUrl: "https://i.pravatar.cc/200?img=47" };
const PHOTO_URL = "https://picsum.photos/600/400";
/** The category with buttons for the "With actions" push (device ids take no "-" or ":"). */
const ACTIONS_CATEGORY = "workbench_order";
const LOCK_HINT = "Lock your phone now to see it on the lock screen.";

const projectId = (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ?? Constants.easConfig?.projectId ?? null;

/** Registers the buttons each sample push names in its `categoryId`. Idempotent: the OS keeps the last one. */
function registerCategories(onError: (error: unknown) => void) {
  void registerChatNotificationActions(Notifications, undefined, onError);
  void Notifications.setNotificationCategoryAsync(ACTIONS_CATEGORY, [
    { identifier: "track", buttonTitle: "Track", options: { opensAppToForeground: true } },
    { identifier: "snooze", buttonTitle: "Remind me later", options: { opensAppToForeground: false } },
    { identifier: "cancel", buttonTitle: "Cancel order", options: { opensAppToForeground: false, isDestructive: true } },
  ]).catch(onError);
}

type PushMessage = { to: string } & Record<string, unknown>;

/** Sends one message through Expo's push service; resolves once it is accepted (a ticket "ok"). */
async function sendPush(message: PushMessage): Promise<void> {
  const res = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify(message),
  });
  type Ticket = { status?: string; message?: string };
  const json = (await res.json().catch(() => null)) as { data?: Ticket | Ticket[]; errors?: { message?: string }[] } | null;
  if (!res.ok) throw new Error(json?.errors?.[0]?.message ?? `Expo's push service answered ${res.status}`);
  const ticket = Array.isArray(json?.data) ? json?.data[0] : json?.data;
  if (ticket?.status !== "ok") throw new Error(ticket?.message ?? "Expo's push service didn't take it");
}

/** What each button sends, to this phone's token. */
const SAMPLES: { id: string; label: string; build: (to: string, n: number) => PushMessage }[] = [
  {
    id: "chat",
    label: "Chat message",
    // A Communication Notification: Ada's photo on the notification, Reply and Mark read on it.
    build: (to, n) => ({
      to,
      title: ADA.name,
      body: "Did the new build go out?",
      sound: "default",
      ...chatPushPayload({ conversationId: SAMPLE_CONVERSATION, messageId: `workbench-${Date.now()}`, seq: n, sender: ADA }),
    }),
  },
  {
    id: "photo",
    label: "Message with a photo",
    build: (to, n) => ({
      to,
      title: ADA.name,
      body: "Sent a photo",
      sound: "default",
      ...chatPushPayload({ conversationId: SAMPLE_CONVERSATION, messageId: `workbench-${Date.now()}`, seq: n, sender: ADA, imageUrl: PHOTO_URL }),
    }),
  },
  {
    id: "reminder",
    label: "Reminder",
    build: (to) => ({ to, title: "Reminder", body: "Review the Acme proposal before 3pm.", sound: "default", badge: 1 }),
  },
  {
    id: "actions",
    label: "With actions",
    // Not a message: the extension attaches the image, and the category puts three buttons on it.
    build: (to) =>
      richPushMessage(
        { to, title: "Acme order shipped", body: "Your order #1042 is on its way. Long-press for actions.", sound: "default", categoryId: ACTIONS_CATEGORY, data: { order: "1042" } },
        { image: PHOTO_URL },
      ),
  },
];

type TokenState = { status: "idle" | "loading" | "ready" | "error"; token: string | null; error: string | null };

function describeResponse(response: NotificationResponseLike) {
  const title = response.notification.request.content.title ?? "a notification";
  const action = notificationAction(response, Notifications.DEFAULT_ACTION_IDENTIFIER);
  if (!action) return `Tapped “${title}”`;
  return `Action “${action.actionId}” on “${title}”${action.text ? `: “${action.text}”` : ""}`;
}

/** A group under a small uppercase label. */
function Section({ title, footnote, children }: { title: string; footnote?: string; children: ReactNode }) {
  return (
    <View className="gap-3 px-5 pt-7">
      <NativeText preset="caption" className="font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </NativeText>
      {children}
      {footnote ? (
        <NativeText preset="caption" className="text-muted-foreground">
          {footnote}
        </NativeText>
      ) : null}
    </View>
  );
}

/** Rows on one rounded surface, as a grouped list draws them. */
function Group({ children }: { children: ReactNode }) {
  return <View className="gap-3 overflow-hidden rounded-xl border border-border bg-card p-4">{children}</View>;
}

function Push() {
  const header = useMemo(() => ({ headerTitle: "Push notifications", large: false }), []);
  // A tap that opened the app from a notification, as the first thing to report.
  const [last, setLast] = useState(() => {
    const launched = Notifications.getLastNotificationResponse();
    return launched ? describeResponse(launched) : "";
  });
  const [permission] = useState(() =>
    createPermissionStore({
      notifications: Notifications,
      // Android 13 asks only once a channel exists.
      beforeRequest: async () => {
        if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("default", { name: "Default", importance: 4 /* AndroidImportance.HIGH */ });
      },
      onError: (error) => setLast(`Permission: ${error.message}`),
    }),
  );
  const { status, requesting } = useSyncExternalStore(permission.subscribe, permission.getState, permission.getState);
  const [prompt, setPrompt] = useState(false);
  const [token, setToken] = useState<TokenState>({ status: "idle", token: null, error: null });
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState(0);
  const allowed = canPush(status);

  // The token, once notifications are allowed (called from callbacks, never during a render).
  const asked = useRef(false);
  const getToken = () => {
    // Once: coming back to the app reads the permission again, but keeps the token it has.
    if (asked.current) return;
    asked.current = true;
    if (!projectId) {
      setToken({ status: "error", token: null, error: "This build has no EAS project id, so it has no push token." });
      return;
    }
    setToken({ status: "loading", token: null, error: null });
    Notifications.getExpoPushTokenAsync({ projectId }).then(
      ({ data }) => setToken({ status: "ready", token: data, error: null }),
      (error: unknown) => {
        asked.current = false;
        setToken({ status: "error", token: null, error: error instanceof Error ? error.message : String(error) });
      },
    );
  };
  const tokenIfAllowed = (next: PushPermissionStatus) => {
    if (canPush(next)) getToken();
  };

  // Read the permission (again on coming back from Settings), register the buttons, show banners in
  // the foreground and report what arrives or is tapped, for as long as the screen is open.
  useEffect(() => {
    void permission.refresh().then(tokenIfAllowed);
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") void permission.refresh({ fresh: true }).then(tokenIfAllowed);
    });
    registerCategories((error) => setLast(`Categories: ${error instanceof Error ? error.message : String(error)}`));
    // With the push block on, its handler is the app's: leave it alone.
    const ownHandler = !starter.features.push;
    if (ownHandler) {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
      });
    }
    const received = Notifications.addNotificationReceivedListener((n) => setLast(`Received “${n.request.content.title ?? "a notification"}”`));
    const responded = Notifications.addNotificationResponseReceivedListener((r) => setLast(describeResponse(r)));
    return () => {
      if (ownHandler) Notifications.setNotificationHandler(null);
      app.remove();
      received.remove();
      responded.remove();
    };
    // Once per screen: the store is the screen's own, and tokenIfAllowed reads only a ref and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permission]);

  const allow = () => {
    if (status === "denied") void Linking.openSettings();
    else setPrompt(true);
  };

  const send = async (sample: (typeof SAMPLES)[number]) => {
    if (!token.token) return;
    setSending(sample.id);
    try {
      await sendPush(sample.build(token.token, sent + 1));
      setSent((n) => n + 1);
      setLast(`Sent “${sample.label}”. ${LOCK_HINT}`);
    } catch (error) {
      setLast(`Not sent: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setSending(null);
    }
  };

  const sendLocal = async () => {
    try {
      await Notifications.scheduleNotificationAsync({
        content: { title: "Acme", body: "A local notification, scheduled 10 seconds ago.", sound: true, data: { local: true } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 10 },
      });
      setLast(allowed ? `Scheduled for 10 seconds from now. ${LOCK_HINT}` : "Scheduled, but notifications aren't allowed: allow them first to see it.");
    } catch (error) {
      setLast(`Not scheduled: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const copyToken = async () => {
    if (!token.token) return;
    await Clipboard.setStringAsync(token.token);
    setLast("Copied the push token");
  };

  const clearBadge = async () => {
    await Notifications.setBadgeCountAsync(0).catch(() => false);
    setLast("Cleared the badge");
  };

  return (
    <ScreenContainer header={header} scroll testID="workbench-push">
      <WorkbenchTry last={last} lastTestID="workbench-push-last" reserve />

      <Section
        title="Permission"
        footnote="The app asks in its own sheet first, so a “Not now” there can be asked again later; iOS's own prompt shows only once."
      >
        <Group>
          <NativeText preset="body" testID="workbench-push-status">
            {notificationSettingsCopy.status[status]}
          </NativeText>
          {allowed ? null : (
            <NativeButton onPress={allow} loading={requesting} disabled={status === "unavailable"} testID="workbench-push-allow">
              {status === "denied" ? notificationSettingsCopy.openSettings : notificationSettingsCopy.allow}
            </NativeButton>
          )}
        </Group>
      </Section>

      <Section title="This phone's push token" footnote="Anything can send to this phone with it: Expo's push service needs no key for this project.">
        <Group>
          <NativeText preset="body-sm" selectable className={token.token ? "font-mono" : "text-muted-foreground"} testID="workbench-push-token">
            {token.token ?? token.error ?? (token.status === "loading" ? "Getting the token…" : "Allow notifications to get one.")}
          </NativeText>
          {token.token ? (
            <NativeButton size="sm" variant="outline" onPress={() => void copyToken()} testID="workbench-push-copy">
              Copy token
            </NativeButton>
          ) : null}
        </Group>
      </Section>

      <Section title="Send a real push" footnote={`Sent through Expo's push service now; it arrives in a few seconds. ${LOCK_HINT}`}>
        <Group>
          {SAMPLES.map((sample) => (
            <NativeButton
              key={sample.id}
              variant="outline"
              onPress={() => void send(sample)}
              disabled={!token.token || sending !== null}
              loading={sending === sample.id}
              testID={`workbench-push-send-${sample.id}`}
            >
              {sample.label}
            </NativeButton>
          ))}
        </Group>
      </Section>

      <Section title="Without a token" footnote="A local notification needs no network or token, only permission.">
        <Group>
          <NativeButton variant="outline" onPress={() => void sendLocal()} testID="workbench-push-local">
            Send in 10 s (local)
          </NativeButton>
          <NativeButton variant="ghost" onPress={() => void clearBadge()} testID="workbench-push-clear-badge">
            Clear the badge
          </NativeButton>
        </Group>
      </Section>
      <View style={{ height: 48 }} />

      {prompt ? (
        <PushPromptSheet
          reason="when a sample push arrives"
          accept={() => {
            setPrompt(false);
            void permission.request().then((next) => {
              setLast(`Permission: ${notificationSettingsCopy.status[next]}`);
              tokenIfAllowed(next);
            });
          }}
          decline={() => {
            setPrompt(false);
            setLast("Not now");
          }}
        />
      ) : null}
    </ScreenContainer>
  );
}

export const componentsPush: WorkbenchScreen = {
  id: "push",
  title: "Push notifications",
  summary: "Allow notifications, then send real pushes to this phone and lock it.",
  section: "Components",
  package: "genesis-native",
  covers: [
    "PushPromptSheet",
    "createPermissionStore",
    "canPush",
    "notificationAction",
    "notificationSettingsCopy",
    "richPushMessage",
    "chatPushPayload",
    "registerChatNotificationActions",
  ],
  screen: Push,
};
