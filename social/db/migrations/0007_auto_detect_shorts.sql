-- ============================================================================
-- Seidou Social — find YouTube Shorts automatically after every import
-- ============================================================================
--
-- The import app (seidou-youtube.vercel.app/import) stores shorts as
-- watch?v= links, so they land as long videos. When an import batch is
-- marked 'completed', this calls the Seidou app's
--   POST /api/social/detect-shorts  { "batch_id": "<batch id>" }
-- which asks YouTube about each video of that batch and moves the shorts to
-- /shorts (app/api/social/detect-shorts/route.ts). It works whichever tool
-- does the import, because it listens on video_import_batches itself.
--
-- The call goes out through pg_net after the import's transaction commits,
-- so a slow or failed call never holds up or breaks an import. If it fails,
-- `npm run social:detect-shorts` catches up by hand.
--
-- The endpoint address and its secret live in Supabase Vault, not in this
-- file. Set them once (same secret as SHORTS_WEBHOOK_SECRET in Vercel):
--
--   select vault.create_secret('https://<app domain>/api/social/detect-shorts', 'social_detect_shorts_url');
--   select vault.create_secret('<SHORTS_WEBHOOK_SECRET>', 'social_detect_shorts_secret');
--
-- Until both exist the trigger does nothing.
--
-- Run in the Supabase SQL editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.social_detect_shorts_after_import()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url    text;
  v_secret text;
BEGIN
  IF NEW.status = 'completed'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed') THEN
    SELECT decrypted_secret INTO v_url    FROM vault.decrypted_secrets WHERE name = 'social_detect_shorts_url';
    SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'social_detect_shorts_secret';

    IF v_url IS NOT NULL AND v_secret IS NOT NULL THEN
      PERFORM net.http_post(
        url                  := v_url,
        body                 := jsonb_build_object('batch_id', NEW.id),
        headers              := jsonb_build_object(
                                  'Content-Type', 'application/json',
                                  'Authorization', 'Bearer ' || v_secret),
        timeout_milliseconds := 60000
      );
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Never let this break an import.
  RAISE WARNING 'detect-shorts call for batch % failed: %', NEW.id, SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS social_detect_shorts_after_import ON public.video_import_batches;
CREATE TRIGGER social_detect_shorts_after_import
  AFTER INSERT OR UPDATE OF status ON public.video_import_batches
  FOR EACH ROW EXECUTE FUNCTION public.social_detect_shorts_after_import();
