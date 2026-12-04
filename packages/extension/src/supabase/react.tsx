import * as React from "react";
import type { Session } from "@supabase/supabase-js";
import {
  onExtensionSession,
  type AuthClient,
  type ExtensionAuthOptions,
} from "./index";

export interface ExtensionSession {
  /** The signed-in session, or `null` when signed out. */
  session: Session | null;
  /** False until the saved session has been read. */
  ready: boolean;
}

/**
 * The extension's Supabase session in a React page (side panel, options),
 * kept current as it's signed in, refreshed or signed out here or in any
 * other page or the service worker; see `onExtensionSession`. Pass the same
 * `storageKey` and `area` as the client's `extensionAuthOptions`.
 */
export function useExtensionSession(
  client: AuthClient,
  options: ExtensionAuthOptions = {},
): ExtensionSession {
  const [state, setState] = React.useState<ExtensionSession>({
    session: null,
    ready: false,
  });
  const { storageKey, area } = options;
  React.useEffect(
    () =>
      onExtensionSession(
        client,
        (session) => setState({ session, ready: true }),
        { storageKey, area },
      ),
    [client, storageKey, area],
  );
  return state;
}
