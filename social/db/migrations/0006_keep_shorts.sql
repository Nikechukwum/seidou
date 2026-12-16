-- ============================================================================
-- Seidou Social — keep shorts as shorts
-- ============================================================================
--
-- The JSON import pipeline (catalogue_videos) stores every YouTube link as
-- watch?v=<id>, even for shorts. The sync from 0005 only marks a video
-- kind = 'short' when its link contains /shorts/, so the Burna Boy and
-- Adekunle Gold shorts imported on 15–16 Dec 2026 landed as long videos:
-- they were missing from /shorts and mixed in with the long videos.
--
-- 1. The shared upsert now never turns a short back into a long video. A row
--    marked 'short' (by a /shorts/ link, or by hand / by step 2 below) stays
--    'short' when the pipeline touches it again.
-- 2. Marks the two shorts batches as shorts:
--      ec7f1cac…  video-library-2026-12-16 (1).json  Adekunle Gold  266
--      580ed96c…  video-library-2026-12-16.json      Burna Boy      155
--    (their twins 06b37662… and 7992c340… are the long videos and are left
--    alone).
--
-- For future shorts imports: use /shorts/<id> links in the JSON, and they
-- are marked as shorts on their own. A batch imported with watch?v= links
-- can be fixed with the UPDATE in step 2 and its batch id.
--
-- Run in the Supabase SQL editor. Wrapped in a transaction.
-- ============================================================================

BEGIN;

-- 1 -------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.social_upsert_imported_video(p_external_id text, p_title text, p_url text, p_youtube_id text, p_category text, p_channel text, p_channel_name text, p_actual_channel_name text, p_is_unrelated boolean, p_import_batch_id uuid, p_avatar text, p_created_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  ts timestamp := date_trunc('milliseconds', p_created_at AT TIME ZONE 'UTC');
BEGIN
  INSERT INTO public.videos (
    external_id, title, source_url, video_url, youtube_id, thumbnail_url,
    kind, visibility, user_id, category_id, category,
    channel_name, actual_channel_name, is_unrelated_channel, import_batch_id,
    created_at, updated_at
  ) VALUES (
    p_external_id, p_title, p_url, p_url, p_youtube_id,
    CASE WHEN p_youtube_id IS NOT NULL
      THEN 'https://i.ytimg.com/vi/' || p_youtube_id || '/hqdefault.jpg' END,
    (CASE WHEN p_url ~* '/shorts/' THEN 'short' ELSE 'video' END)::video_kind,
    'public',
    public.social_channel_user(p_channel, p_avatar),
    public.social_category_id(p_category),
    p_category,
    p_channel_name, p_actual_channel_name, coalesce(p_is_unrelated, false), p_import_batch_id,
    ts, ts
  )
  ON CONFLICT (external_id) DO UPDATE SET
    title                = excluded.title,
    source_url           = excluded.source_url,
    video_url            = excluded.video_url,
    youtube_id           = excluded.youtube_id,
    thumbnail_url        = excluded.thumbnail_url,
    -- once a short, always a short (watch?v= links don't say either way)
    kind                 = CASE WHEN public.videos.kind = 'short' THEN 'short'::video_kind ELSE excluded.kind END,
    user_id              = excluded.user_id,
    category_id          = excluded.category_id,
    category             = excluded.category,
    channel_name         = excluded.channel_name,
    actual_channel_name  = excluded.actual_channel_name,
    is_unrelated_channel = excluded.is_unrelated_channel,
    import_batch_id      = excluded.import_batch_id;
END $function$;

-- 2 -------------------------------------------------------------------------

UPDATE public.videos v
   SET kind = 'short', updated_at = now()
  FROM public.catalogue_videos c
 WHERE c.import_batch_id IN (
         'ec7f1cac-a56c-4216-928a-5a4bd44c4f19',  -- Adekunle Gold shorts
         '580ed96c-197c-40e5-b08c-7a5ef1b94f3e'   -- Burna Boy shorts
       )
   AND v.external_id = coalesce('yt:' || coalesce(c.youtube_id, public.social_youtube_id(c.video_url)), 'catalogue:' || c.id)
   AND v.kind <> 'short';

COMMIT;
