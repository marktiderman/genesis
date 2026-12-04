-- Genesis Sites 0003: an imported post keeps its date
--
-- Two fixes to 0002's import_posts and publish_post:
--   1. A publishedAt of "infinity" was clamped to now() before the finite check,
--      so it was accepted as today. The date is now checked (finite, not before
--      1970) before it is clamped to now.
--   2. A post imported as a draft lost its publishedAt, so its first publish was
--      dated that day. A draft import now keeps the date in
--      site_posts.imported_published_at, and publish_post uses it when the post
--      has never been published.
--
-- This migration needs 0002. `add column if not exists`: an app that already
-- added the column under this name keeps it.
--
-- Use: `genesis add sites` copies this file into supabase/migrations under a
-- new timestamped name. Never edit it once applied; change it with a new migration.
--
-- Verify: the pgTAP test beside this file (`tests/0003_genesis_sites_post_dates.test.sql`).

alter table genesis_sites.site_posts add column if not exists imported_published_at timestamptz;
comment on column genesis_sites.site_posts.imported_published_at is
  'A draft import''s date from the old site: its first publish uses it as published_at, so the post keeps its date. Null otherwise.';

create or replace function genesis_sites.publish_post(post_id uuid, expected_rev integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  post genesis_sites.site_posts;
  site_status text;
begin
  perform genesis_sites.assert_can_edit((select p.site_id from genesis_sites.site_posts p where p.id = post_id));
  select s.status into site_status from genesis_sites.sites s where s.id = (select p.site_id from genesis_sites.site_posts p where p.id = post_id) for update;
  -- Archiving is a takedown: an editor can't put posts back up.
  if site_status = 'archived' then
    raise exception 'genesis_sites: an archived site can''t publish posts' using errcode = '22023';
  end if;
  select * into post from genesis_sites.site_posts p where p.id = post_id and p.deleted_at is null for update;
  if not found then
    raise exception 'genesis_sites: no post %', post_id using errcode = 'P0002';
  end if;
  if post.draft_rev is distinct from expected_rev then
    raise exception 'genesis_sites: the post changed since it was checked' using errcode = 'GS409', detail = post.draft_rev::text;
  end if;
  perform genesis_sites.assert_post(post.slug, post.draft);
  update genesis_sites.site_posts p
  set published = p.draft, status = 'published', published_at = coalesce(p.published_at, p.imported_published_at, now()), published_updated_at = now()
  where p.id = post_id
  returning * into post;
  return genesis_sites.post_json(post);
end;
$$;

create or replace function genesis_sites.import_posts(site_id uuid, posts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  item_slug text;
  item_status text;
  item_at timestamptz;
  new_id uuid;
  imported jsonb := '[]'::jsonb;
  skipped jsonb := '[]'::jsonb;
begin
  perform genesis_sites.assert_can_edit(site_id);
  if posts is null or jsonb_typeof(posts) <> 'array' or jsonb_array_length(posts) > 500 then
    raise exception 'genesis_sites: posts is an array of at most 500 posts' using errcode = '22023';
  end if;
  perform 1 from genesis_sites.sites s where s.id = import_posts.site_id and s.status <> 'archived' for update;
  if not found then
    raise exception 'genesis_sites: no site % to import into', site_id using errcode = 'P0002';
  end if;
  for item in select * from jsonb_array_elements(posts) loop
    item_slug := item ->> 'slug';
    begin
      perform genesis_sites.assert_post(item_slug, item -> 'doc');
      if exists (select 1 from genesis_sites.site_posts p where p.site_id = import_posts.site_id and p.slug = item_slug and p.deleted_at is null) then
        skipped := skipped || jsonb_build_array(jsonb_build_object('slug', item_slug, 'reason', 'The site already has a post at this slug.'));
        continue;
      end if;
      -- Published only when asked: a post with no status (or any other) comes in as a draft.
      item_status := case when item ->> 'status' = 'published' then 'published' else 'draft' end;
      item_at := (item ->> 'publishedAt')::timestamptz;
      -- A real date: not infinity, not before 1970 (the feeds and the sitemap print it). Checked
      -- before the clamp to now, which would turn infinity into now.
      if item_at is not null and (not isfinite(item_at) or item_at < '1970-01-01T00:00:00Z'::timestamptz) then
        raise exception 'genesis_sites: "%" isn''t a usable publish date', item ->> 'publishedAt' using errcode = '22008';
      end if;
      -- Never later than now (only a given date: least() skips a null, which would stamp an
      -- undated draft with the import time). A draft keeps the date given for its first publish.
      if item_at is not null then
        item_at := least(item_at, now());
      end if;
      insert into genesis_sites.site_posts (site_id, slug, draft, published, status, published_at, published_updated_at, imported_published_at)
      values (
        site_id, item_slug, item -> 'doc',
        case when item_status = 'published' then item -> 'doc' end,
        item_status,
        case when item_status = 'published' then coalesce(item_at, now()) end,
        case when item_status = 'published' then coalesce(item_at, now()) end,
        case when item_status = 'draft' then item_at end
      )
      returning id into new_id;
      imported := imported || jsonb_build_array(jsonb_build_object('slug', item_slug, 'id', new_id, 'status', item_status));
    exception when sqlstate '22023' or sqlstate '22007' or sqlstate '22008' or sqlstate '23514' or sqlstate '23505' then
      skipped := skipped || jsonb_build_array(jsonb_build_object('slug', coalesce(item_slug, '?'), 'reason', sqlerrm));
    end;
  end loop;
  return jsonb_build_object('imported', imported, 'skipped', skipped);
end;
$$;
