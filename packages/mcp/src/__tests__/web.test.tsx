// @feat:mcp-server
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RedirectPolicy } from "../index";
import { ConnectedAppsPanel, OAuthConsentPage, type ConsentAuthClient, type GrantsAuthClient } from "../web/index";

afterEach(cleanup);

const CALLBACK = "https://client.example/oauth/callback";
const policy: RedirectPolicy = { httpsRedirects: [CALLBACK], loopback: "any-port", mode: "enforce" };
const user = { id: "u1", email: "owner@example.test" };

function consentClient() {
  const oauth = {
    getAuthorizationDetails: vi.fn(async () => ({
      data: { authorization_id: "abc", client: { name: "Assistant" }, redirect_uri: CALLBACK } as unknown,
      error: null as { message: string } | null,
    })),
    approveAuthorization: vi.fn(async () => ({ data: { redirect_url: `${CALLBACK}?code=x` } as unknown, error: null as { message: string } | null })),
    denyAuthorization: vi.fn(async () => ({ data: { redirect_url: `${CALLBACK}?error=access_denied` } as unknown, error: null as { message: string } | null })),
  };
  const getUser = vi.fn(async () => ({ data: { user: user as { id: string; email: string } | null } }));
  const client: ConsentAuthClient = { auth: { getUser, oauth } };
  return { client, oauth, getUser };
}

function page(c: ReturnType<typeof consentClient>, over: Partial<Parameters<typeof OAuthConsentPage>[0]> = {}) {
  const onLeave = vi.fn();
  const onSignedOut = vi.fn();
  render(
    <OAuthConsentPage
      client={c.client}
      authorizationId="abc"
      appName="Acme"
      redirects={policy}
      onLeave={onLeave}
      onSignedOut={onSignedOut}
      {...over}
    />,
  );
  return { onLeave, onSignedOut };
}

describe("OAuthConsentPage", () => {
  let c: ReturnType<typeof consentClient>;
  beforeEach(() => {
    c = consentClient();
  });

  it("names the app, where it returns and the account, and grants nothing until Allow", async () => {
    const { onLeave } = page(c);
    expect(await screen.findByText("Connect Assistant to Acme?")).toBeTruthy();
    expect(screen.getByText("client.example")).toBeTruthy();
    expect(screen.getByText("owner@example.test")).toBeTruthy();
    expect(screen.queryByTestId("oauth-consent-loopback")).toBeNull();
    expect(c.oauth.approveAuthorization).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith(`${CALLBACK}?code=x`));
    expect(c.oauth.approveAuthorization).toHaveBeenCalledWith("abc", { skipBrowserRedirect: true });
  });

  it("refuses a callback outside the list: no Allow button and no redirect", async () => {
    c.oauth.getAuthorizationDetails.mockResolvedValue({ data: { authorization_id: "abc", client: { name: "Assistant" }, redirect_uri: "https://evil.example/cb" }, error: null });
    const { onLeave } = page(c);
    expect(await screen.findByText("This app can't be connected")).toBeTruthy();
    expect(screen.getByText("evil.example")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
    await waitFor(() => expect(c.oauth.denyAuthorization).toHaveBeenCalledWith("abc", { skipBrowserRedirect: true }));
    expect(onLeave).not.toHaveBeenCalled();
    expect(c.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it("warns about a loopback callback, and allows it", async () => {
    c.oauth.getAuthorizationDetails.mockResolvedValue({
      data: { authorization_id: "abc", client: { name: "Assistant" }, redirect_uri: "http://127.0.0.1:33418/callback" },
      error: null,
    });
    c.oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: "http://127.0.0.1:33418/callback?code=x" }, error: null });
    const { onLeave } = page(c);
    expect(await screen.findByTestId("oauth-consent-loopback")).toBeTruthy();
    expect(screen.getByText("a program on this computer")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith("http://127.0.0.1:33418/callback?code=x"));
  });

  it("refuses loopback when the policy turns it off", async () => {
    c.oauth.getAuthorizationDetails.mockResolvedValue({ data: { authorization_id: "abc", client: { name: "A" }, redirect_uri: "http://127.0.0.1:1/cb" }, error: null });
    page(c, { redirects: { ...policy, loopback: "off" } });
    expect(await screen.findByText("This app can't be connected")).toBeTruthy();
  });

  it("forwards an already-approved request straight back only to a listed https callback", async () => {
    c.oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: `${CALLBACK}?code=again` }, error: null });
    const { onLeave } = page(c);
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith(`${CALLBACK}?code=again`));
  });

  it("asks again before forwarding an already-approved loopback request", async () => {
    c.oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: "http://localhost:4000/callback?code=again" }, error: null });
    const { onLeave } = page(c);
    expect(await screen.findByTestId("oauth-consent-loopback")).toBeTruthy();
    expect(onLeave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith("http://localhost:4000/callback?code=again"));
    expect(c.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it("never forwards an already-approved request to an unlisted callback", async () => {
    c.oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: "https://evil.example/cb?code=x" }, error: null });
    const { onLeave } = page(c);
    expect(await screen.findByText("This app can't be connected")).toBeTruthy();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("shows an unlisted https callback with a warning in warn mode", async () => {
    c.oauth.getAuthorizationDetails.mockResolvedValue({ data: { authorization_id: "abc", client: { name: "A" }, redirect_uri: "https://other.example/cb" }, error: null });
    page(c, { redirects: { ...policy, mode: "warn" } });
    expect(await screen.findByTestId("oauth-consent-unlisted")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow" })).toBeTruthy();
  });

  it("refuses an answer that would send the browser somewhere unsafe", async () => {
    c.oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: "javascript:alert(1)" }, error: null });
    const { onLeave } = page(c);
    fireEvent.click(await screen.findByRole("button", { name: "Deny" }));
    expect(await screen.findByText(/That didn't work/)).toBeTruthy();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("refuses when the person signed in as someone else meanwhile", async () => {
    page(c);
    const allow = await screen.findByRole("button", { name: "Allow" });
    c.getUser.mockResolvedValue({ data: { user: { id: "u2", email: "other@example.test" } } });
    fireEvent.click(allow);
    expect(await screen.findByText(/signed in as someone else/)).toBeTruthy();
    expect(c.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it("sends a signed-out person to sign in and back", async () => {
    c.getUser.mockResolvedValue({ data: { user: null } });
    const { onSignedOut } = page(c);
    await waitFor(() => expect(onSignedOut).toHaveBeenCalled());
    expect(c.oauth.getAuthorizationDetails).not.toHaveBeenCalled();
  });

  it("says so for a link with no request", async () => {
    page(c, { authorizationId: undefined });
    expect(await screen.findByText("This link isn't from a connection request")).toBeTruthy();
    expect(c.getUser).not.toHaveBeenCalled();
  });

  it("never shows Allow in a frame, and reads nothing", async () => {
    const top = Object.getOwnPropertyDescriptor(window, "top");
    Object.defineProperty(window, "top", { configurable: true, get: () => ({}) });
    try {
      page(c);
      expect(await screen.findByText(/Open this page in its own tab/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
      expect(c.getUser).not.toHaveBeenCalled();
      expect(c.oauth.getAuthorizationDetails).not.toHaveBeenCalled();
    } finally {
      if (top) Object.defineProperty(window, "top", top);
    }
  });
});

describe("ConnectedAppsPanel", () => {
  function grantsClient() {
    const grants = [
      { client: { id: "c1", name: "Assistant", uri: "https://client.example" }, scopes: ["openid", "email"], granted_at: "2026-11-02T10:00:00Z" },
      { client: { id: "c2", name: "" }, scopes: [], granted_at: "2026-11-03T10:00:00Z" },
    ];
    const oauth = {
      listGrants: vi.fn(async () => ({ data: grants, error: null as { message: string } | null })),
      revokeGrant: vi.fn(async (_: { clientId: string }) => ({ error: null as { message: string } | null })),
    };
    const client: GrantsAuthClient = { auth: { oauth } };
    return { client, oauth };
  }
  const wrap = (ui: React.ReactNode) =>
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

  it("lists the person's connected apps, with where they're from and their scopes", async () => {
    const g = grantsClient();
    wrap(<ConnectedAppsPanel client={g.client} intro={<p>Connect at https://acme.example/api/mcp</p>} />);
    expect(await screen.findByText("Assistant")).toBeTruthy();
    expect(screen.getByText("An app")).toBeTruthy();
    expect(screen.getByText(/From client\.example\. Scopes: openid, email\./)).toBeTruthy();
    expect(screen.getByText(/Connect at/)).toBeTruthy();
  });

  it("disconnects an app by revoking its grant, then reads the list again", async () => {
    const g = grantsClient();
    const onRevoked = vi.fn();
    wrap(<ConnectedAppsPanel client={g.client} onRevoked={onRevoked} />);
    fireEvent.click(await screen.findByTestId("connected-apps-disconnect-c1"));
    await waitFor(() => expect(g.oauth.revokeGrant).toHaveBeenCalledWith({ clientId: "c1" }));
    await waitFor(() => expect(onRevoked).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(g.oauth.listGrants).toHaveBeenCalledTimes(2));
  });

  it("says when nothing is connected, and when the list can't be read", async () => {
    const g = grantsClient();
    g.oauth.listGrants.mockResolvedValue({ data: [], error: null });
    wrap(<ConnectedAppsPanel client={g.client} />);
    expect(await screen.findByText("No apps are connected.")).toBeTruthy();
    cleanup();
    g.oauth.listGrants.mockResolvedValue({ data: null as never, error: { message: "nope" } });
    wrap(<ConnectedAppsPanel client={g.client} />);
    expect(await screen.findByText("Your connected apps couldn't be read.")).toBeTruthy();
  });
});
