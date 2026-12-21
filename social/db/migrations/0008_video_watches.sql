-- ============================================================================
-- Seidou Social — how much of each video a user has watched
-- ============================================================================
--
-- One row per user and video, written by POST /api/social/watch while a video
-- or Short plays. Used to keep videos someone has finished out of their
-- recommendations.
--
--   portion  the most of the video seen in a single viewing, 0 to 1
--   seconds  the longest single viewing, loops included
--
-- Run this in the Supabase SQL editor. Additive only. Until it is run, watch
-- time still reaches Recombee; it is only this copy that is missing.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS "video_watches" (
	"user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
	"video_id" uuid NOT NULL REFERENCES "public"."videos"("id") ON DELETE cascade,
	"portion" real DEFAULT 0 NOT NULL,
	"seconds" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_watches_pk" PRIMARY KEY ("user_id", "video_id")
);

-- Deleting a video looks its rows up by video_id
CREATE INDEX IF NOT EXISTS "video_watches_video_id_idx"
  ON "video_watches" USING btree ("video_id");

-- Server only, like the other social tables: no policies, so the browser is
-- denied, and the grants are revoked as well.
ALTER TABLE "video_watches" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "video_watches" FROM anon, authenticated;

COMMIT;
