/**
 * Remembers which recommendation a tapped video came from, so Recombee can
 * tell which of its picks were watched. Kept in memory rather than in the
 * link, which people copy and share.
 */
const opened = new Map<string, string>();

export const rememberRecommendation = (videoId: string, recommId: string | null) => {
  if (recommId) opened.set(videoId, recommId);
  else opened.delete(videoId);
};

export const getRecommendation = (videoId: string) => opened.get(videoId);
