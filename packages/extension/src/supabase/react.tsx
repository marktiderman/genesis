import * as React from "react";
import type { Session } from "@supabase/supabase-js";
import type { AuthClient } from "./index";

export interface ExtensionSession {
  /** The signed-in session, or `null` when signed out. */
  session: Session | null;
  /** False until the saved session has been read. */
  ready: boolean;
}

/**
 * The extension's Supabase session in a React page (side panel, popup,
 * options), kept current as it's signed in, refreshed or signed out here or,
 * with `keepSessionSaved`, in any other page or the service worker.
 */
export function useExtensionSession(client: AuthClient): ExtensionSession {
  const [state, setState] = React.useState<ExtensionSession>({
    session: null,
    ready: false,
  });
  React.useEffect(() => {
    let live = true;
    client.auth
      .getSession()
      .then(
        ({ data }) => live && setState({ session: data.session, ready: true }),
      )
      .catch(() => live && setState({ session: null, ready: true }));
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (live) setState({ session, ready: true });
    });
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, [client]);
  return state;
}
