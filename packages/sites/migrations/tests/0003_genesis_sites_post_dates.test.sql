-- @feat:sites
-- pgTAP test for 0003_genesis_sites_post_dates.sql (after 0001 and 0002).
-- Copy into your app's `supabase/tests/database/` and run `supabase test db`.
-- It writes only its own user, site and hook versions, and rolls everything
-- back. If your app already replaced the hooks (genesis_sites.can_edit,
-- can_view), they are replaced again inside this transaction only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, aud, role, email, instance_id)
values ('00000000-0000-4000-8000-0000000003e1', 'authenticated', 'authenticated', 'genesis-sites-post-dates@example.test', '00000000-0000-0000-0000-000000000000');

create function pg_temp.sign_in() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000003e1', 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000003e1', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.post(title text) returns jsonb language sql immutable as $$
  select jsonb_build_object('schemaVersion', 1, 'title', title, 'excerpt', 'About ' || title,
    'body', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', title || ' body'))))))
$$;
grant execute on function pg_temp.sign_in(), pg_temp.post(text) to authenticated;

create temp table t (k text primary key, v uuid);
grant select on t to authenticated;
insert into t select 'a', genesis_sites.create_site('Hilltop Collective', 'hilltop-post-dates-test',
  '{"schemaVersion":1,"name":"Hilltop Collective","redirects":[]}'::jsonb,
  jsonb_build_array(jsonb_build_object('path', '/', 'doc', jsonb_build_object('schemaVersion', 1, 'root', jsonb_build_object('props', jsonb_build_object('title', 'Home')), 'content', '[]'::jsonb))));
create function pg_temp.site() returns uuid language sql stable as $$ select v from t where k = 'a' $$;
create function pg_temp.post_id(slug text) returns uuid language sql stable as $$
  select id from genesis_sites.site_posts where site_id = pg_temp.site() and site_posts.slug = post_id.slug
$$;
grant execute on function pg_temp.site(), pg_temp.post_id(text) to authenticated;

-- The app's hooks: the test login edits the site.
create or replace function genesis_sites.can_edit(site_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select auth.uid() = '00000000-0000-4000-8000-0000000003e1'::uuid $$;
create or replace function genesis_sites.can_view(site_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select auth.uid() = '00000000-0000-4000-8000-0000000003e1'::uuid $$;

select has_column('genesis_sites', 'site_posts', 'imported_published_at', 'a post keeps a draft import''s date');

select pg_temp.sign_in();

-- A date that isn't one: refused, infinity included (it was clamped to today before the check).
select is(
  (genesis_sites.import_posts(pg_temp.site(), jsonb_build_array(
    jsonb_build_object('slug', 'forever', 'doc', pg_temp.post('Forever'), 'status', 'published', 'publishedAt', 'infinity')
  ))) -> 'skipped' @> '[{"slug": "forever"}]'::jsonb,
  true,
  'an import refuses infinity, not only -infinity'
);

-- A dated draft keeps its date for its first publish.
select is(
  (genesis_sites.import_posts(pg_temp.site(), jsonb_build_array(
    jsonb_build_object('slug', 'dated-draft', 'doc', pg_temp.post('Dated draft'), 'publishedAt', '2022-05-01T08:00:00Z')
  ))) #>> '{imported,0,status}',
  'draft',
  'a dated post with no status comes in as a draft'
);
select is((select published_at from genesis_sites.site_posts where id = pg_temp.post_id('dated-draft')), null, '... with no publish date yet (its slug can still change)');
select genesis_sites.publish_post(pg_temp.post_id('dated-draft'), (select draft_rev from genesis_sites.site_posts where id = pg_temp.post_id('dated-draft')));
select is((select published_at from genesis_sites.site_posts where id = pg_temp.post_id('dated-draft')), '2022-05-01T08:00:00Z'::timestamptz, '... and its first publish keeps the old site''s date');

-- An undated draft keeps no date, and its first publish dates it.
select genesis_sites.import_posts(pg_temp.site(), jsonb_build_array(jsonb_build_object('slug', 'later', 'doc', pg_temp.post('Later'))));
select is((select imported_published_at from genesis_sites.site_posts where id = pg_temp.post_id('later')), null, 'an undated draft keeps no import date');
select genesis_sites.publish_post(pg_temp.post_id('later'), (select draft_rev from genesis_sites.site_posts where id = pg_temp.post_id('later')));
-- now() is the transaction's time, so the publish date is exactly it.
select is((select published_at from genesis_sites.site_posts where id = pg_temp.post_id('later')), now(), '... and its first publish dates it now');

select * from finish();
rollback;
