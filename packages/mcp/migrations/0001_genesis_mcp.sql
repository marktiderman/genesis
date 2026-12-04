-- @feat:mcp-server
-- Genesis MCP 0001: the access-token hook an MCP server on Supabase Auth needs.
--
-- An MCP client signs the person in through Supabase Auth's OAuth 2.1 server, and the MCP server
-- (createMcpHandler with createSupabaseTokenVerifier, @marktiderman/genesis-mcp) accepts only a
-- token issued for it: one whose audience is the server's address (MCP authorization, RFC 8707).
-- Supabase gives every token the audience `authenticated`, so the project's access-token hook
-- stamps the server's address on a token issued to an OAuth client (its `client_id` claim). Its role
-- stays `authenticated`: it reaches exactly what the person reaches in the app, under row security.
-- Every other token is returned unchanged.
--
--   private.genesis_mcp_claims(claims jsonb) returns jsonb
--     The composable piece. A project has one access-token hook: an app with a hook of its own calls
--     this from it, on its claims, and returns the result.
--   private.genesis_mcp_access_token_hook(event jsonb) returns jsonb
--     A default hook that only does that, for an app with no hook of its own.
--
-- The address comes from Genesis settings (genesis-supabase 0020 to 0023's
-- private.genesis_setting): `mcp.resources`, a list with the production URL first, stamped only
-- while `mcp.enabled` is true. Without those settings (genesis-supabase's migrations not applied,
-- the catalogue not synced, the list empty, or the server off), nothing is stamped and the server
-- accepts no token: it fails closed.
--
-- The audience is stamped on every OAuth client's token, not only an MCP client's: Supabase's hook
-- event doesn't say which resource a client asked for. If the project has other OAuth clients,
-- restrict which may call with the verifier's `allowClient`.
--
-- Use: copy this file into your app's `supabase/migrations/` under a new timestamped name
-- (`genesis add mcp-server` does it). Never edit it once applied; change it with a new migration.
-- Then choose the hook in Authentication → Hooks → Customize Access Token (or call
-- private.genesis_mcp_claims from yours): the package README, "Install".
--
-- Verify: the pgTAP test beside this file (`tests/0001_genesis_mcp.test.sql`).

create schema if not exists private;

-- Supabase Auth runs the hook as supabase_auth_admin, which needs to reach the schema.
grant usage on schema private to supabase_auth_admin;

create or replace function private.genesis_mcp_claims(claims jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  enabled jsonb;
  resources jsonb;
begin
  if claims is null or nullif(claims ->> 'client_id', '') is null then
    return claims;
  end if;
  if to_regprocedure('private.genesis_setting(text,uuid)') is null then
    return claims;
  end if;
  enabled := private.genesis_setting('mcp.enabled');
  resources := private.genesis_setting('mcp.resources');
  if enabled is distinct from 'true'::jsonb
     or jsonb_typeof(resources) is distinct from 'array'
     or jsonb_array_length(resources) = 0 then
    return claims;
  end if;
  -- Only the strings: a list of anything else stamps nothing.
  select coalesce(jsonb_agg(r), '[]'::jsonb) into resources
  from jsonb_array_elements(resources) r
  where jsonb_typeof(r) = 'string' and r #>> '{}' <> '';
  if jsonb_array_length(resources) = 0 then
    return claims;
  end if;
  return jsonb_set(claims, '{aud}', case when jsonb_array_length(resources) = 1 then resources -> 0 else resources end);
end;
$$;

comment on function private.genesis_mcp_claims(jsonb) is
  'An OAuth client''s token claims with the MCP server''s address (mcp.resources) as their audience, while mcp.enabled is on; any other claims unchanged. Call it from the project''s access-token hook. Genesis MCP.';

create or replace function private.genesis_mcp_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  return jsonb_set(event, '{claims}', coalesce(private.genesis_mcp_claims(event -> 'claims'), event -> 'claims', '{}'::jsonb));
end;
$$;

comment on function private.genesis_mcp_access_token_hook(jsonb) is
  'A Supabase access-token hook that only applies private.genesis_mcp_claims. For a project with no hook of its own. Genesis MCP.';

-- Privileges by name: Supabase Auth calls them; nobody else does.
revoke execute on function private.genesis_mcp_claims(jsonb) from public, anon, authenticated;
revoke execute on function private.genesis_mcp_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function private.genesis_mcp_claims(jsonb) to supabase_auth_admin;
grant execute on function private.genesis_mcp_access_token_hook(jsonb) to supabase_auth_admin;
