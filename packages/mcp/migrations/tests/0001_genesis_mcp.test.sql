-- @feat:mcp-server
-- pgTAP test for 0001_genesis_mcp.sql (with genesis-supabase 0020 to 0025, the settings).
-- Copy into your app's `supabase/tests/database/` and run `supabase test db`. It writes only its own
-- manifest and setting rows, and rolls everything back. In an app whose settings catalogue is
-- synced, or that has saved mcp.* settings, it replaces those rows inside this transaction only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.event(claims jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('user_id', '00000000-0000-4000-8000-00000000mc01', 'claims', claims, 'authentication_method', 'oauth_provider/authorization_code')
$$;
create function pg_temp.oauth_claims() returns jsonb language sql immutable as $$
  select '{"sub": "00000000-0000-4000-8000-00000000mc01", "aud": "authenticated", "role": "authenticated", "client_id": "c1", "email": "mcp@example.test"}'::jsonb
$$;
create function pg_temp.app_claims() returns jsonb language sql immutable as $$
  select '{"sub": "00000000-0000-4000-8000-00000000mc01", "aud": "authenticated", "role": "authenticated"}'::jsonb
$$;
create function pg_temp.hook(claims jsonb) returns jsonb language sql as $$
  select private.genesis_mcp_access_token_hook(pg_temp.event(claims)) -> 'claims'
$$;
grant execute on function pg_temp.event(jsonb), pg_temp.oauth_claims(), pg_temp.app_claims(), pg_temp.hook(jsonb) to supabase_auth_admin;

-- 1. The functions, and who may call them -----------------------------------------------------------

select has_function('private', 'genesis_mcp_claims', array['jsonb'], 'the composable claims function exists');
select has_function('private', 'genesis_mcp_access_token_hook', array['jsonb'], 'the default hook exists');
select ok(has_function_privilege('supabase_auth_admin', 'private.genesis_mcp_access_token_hook(jsonb)', 'execute'), 'Supabase Auth may run the hook');
select ok(has_function_privilege('supabase_auth_admin', 'private.genesis_mcp_claims(jsonb)', 'execute'), '... and call the claims function from a hook of its own');
select ok(not has_function_privilege('authenticated', 'private.genesis_mcp_claims(jsonb)', 'execute'), 'a signed-in person may not call it');
select ok(not has_function_privilege('anon', 'private.genesis_mcp_access_token_hook(jsonb)', 'execute'), 'nor may anyone signed out');

-- 2. Fails closed without settings ------------------------------------------------------------------

-- An app that already saved MCP settings (as a live app has): they would decide the results below
-- and collide with the inserts, so the test clears them inside this transaction.
insert into public.genesis_settings (key, value) values ('mcp.enabled', 'true'), ('mcp.resources', '["https://saved.example/mcp"]')
  on conflict (key) do nothing;
delete from public.genesis_app_manifest;
delete from public.genesis_settings where key like 'mcp.%';
select is(pg_temp.hook(pg_temp.oauth_claims()) ->> 'aud', 'authenticated', 'with no settings catalogue, nothing is stamped: the server accepts no token');

insert into public.genesis_app_manifest (app_id, preset, catalogue) values ('mcp-test', 'max', '{
  "mcp.enabled": {"type": "boolean", "applies": "runtime", "scope": "app", "defaults": {"max": false, "standard": false, "min": false}},
  "mcp.resources": {"type": "list", "applies": "runtime", "scope": "app", "defaults": {"max": [], "standard": [], "min": []}}
}');
insert into public.genesis_settings (key, value) values ('mcp.resources', '["https://acme.example/api/mcp"]');
select is(pg_temp.hook(pg_temp.oauth_claims()) ->> 'aud', 'authenticated', 'with mcp.enabled off (its default), nothing is stamped');

insert into public.genesis_settings (key, value) values ('mcp.enabled', 'true');
update public.genesis_settings set value = '[]' where key = 'mcp.resources';
select is(pg_temp.hook(pg_temp.oauth_claims()) ->> 'aud', 'authenticated', 'with no resources, nothing is stamped');

-- 3. Stamps an OAuth client's token -----------------------------------------------------------------

update public.genesis_settings set value = '["https://acme.example/api/mcp"]' where key = 'mcp.resources';
select is(pg_temp.hook(pg_temp.oauth_claims()) -> 'aud', '"https://acme.example/api/mcp"'::jsonb, 'an OAuth client''s token gets the server''s address as its audience');
select is(pg_temp.hook(pg_temp.oauth_claims()) - 'aud', pg_temp.oauth_claims() - 'aud', '... and keeps every other claim, its role included');
select is(private.genesis_mcp_access_token_hook(pg_temp.event(pg_temp.oauth_claims())) - 'claims', pg_temp.event(pg_temp.oauth_claims()) - 'claims', 'the hook keeps the rest of the event');

update public.genesis_settings set value = '["https://acme.example/api/mcp", "https://mcp.acme.example/api/mcp"]' where key = 'mcp.resources';
select is(pg_temp.hook(pg_temp.oauth_claims()) -> 'aud', '["https://acme.example/api/mcp", "https://mcp.acme.example/api/mcp"]'::jsonb, 'several resources: the audience is the list');

-- 4. Leaves every other token alone -----------------------------------------------------------------

select is(pg_temp.hook(pg_temp.app_claims()), pg_temp.app_claims(), 'an app sign-in (no client_id) is unchanged');
select is(pg_temp.hook(pg_temp.oauth_claims() || '{"client_id": ""}'), pg_temp.oauth_claims() || '{"client_id": ""}', 'an empty client_id is unchanged');

-- 5. As Supabase Auth runs it -----------------------------------------------------------------------

set local role supabase_auth_admin;
select is(pg_temp.hook(pg_temp.oauth_claims()) -> 'aud', '["https://acme.example/api/mcp", "https://mcp.acme.example/api/mcp"]'::jsonb, 'as supabase_auth_admin, the hook reads the settings and stamps the audience');
select is(private.genesis_mcp_claims(pg_temp.app_claims()), pg_temp.app_claims(), '... and an app''s own hook can call the claims function');
reset role;

select * from finish();
rollback;
