# Recombee in Seidou Social

Recombee picks the videos on Home and in Shorts. Our server sends it users,
videos and what people do, and asks it what to show. The private token never
reaches the browser.

## Settings

Add these to the Seidou project in Vercel, and to `.env.local` for local work:

| Name | What it is |
|---|---|
| `RECOMBEE_DATABASE_ID`, `RECOMBEE_PRIVATE_TOKEN`, `RECOMBEE_REGION` | From the Recombee settings page |
| `CRON_SECRET` | Any long random text. Lets the daily video sync run |
| `YOUTUBE_API_KEY` | Supplies tags, language, length and publish date |

## Recombee dashboard

Create two scenarios. For both: type **Ranked List**, endpoint **Items to User**.

| | Home | Shorts |
|---|---|---|
| Name (exactly) | `home` | `shorts` |
| Logic | `recombee:homepage` | `recombee:swiping-feed` |
| Logic settings | None | `creationTimestamp`: `published_at` (required) |
| Filters and boosters | None: the app sends them | None: the app sends them |

Then add this constraint to both:

| Setting | Value |
|---|---|
| Constraint | Maximum Items per Segment |
| Segmentation | Creator (already created) |
| Maximum items | 2 |
| Window size | 3 |
| Weight | 1 (hard) |

The app also keeps creators apart by itself, so the feed is mixed even without
the constraint. With it, Recombee does the mixing and fewer requests are needed.

### What the app sends

For reference. Do not paste these, or they may apply twice.

Filter (Shorts uses `"short"`):

```
not 'deleted' and 'type' == "video" and 'itemId' not in {"<watched or disliked>", ...}
```

Booster:

```
(if 'category' in context_user["interests"] then 2 else 1)
* (if 'creator_key' in context_user["followed_creators"] then 1.5 else 1)
* (if now() - 'published_at' < 2592000 then 1.3 else 1)
```

## What is sent

| In Seidou | In Recombee |
|---|---|
| Finishing onboarding | User: gender, country, interests, language, platform |
| Subscribing | User: `followed_creators`, and a bookmark on the video |
| Public video or Short | Item |
| Opening a video | Detail view |
| Watching | View portion: share seen, and seconds |
| Like, dislike | Rating 1, -1 |
| Comment, share, save to playlist | Bookmark, with the action attached |

No name, email, phone or date of birth is sent.

## Rules to adjust

| Rule | Now | Where |
|---|---|---|
| Counts as watched, so hidden | 85% seen | `WATCHED_PORTION` in `social/constants.ts` |
| Most in a row from one creator | 2 | `MAX_IN_A_ROW` in `social/modules/feed/server/variety.ts` |
| Strength of interests, follows, new videos | 2, 1.5, 1.3 | `BOOSTER` in `recommend.ts` |

## Commands

| Command | Use |
|---|---|
| `npm run social:recombee-users` | Upload all users again |
| `npm run social:recombee-items` | Upload all videos again |

Both are safe to repeat, and `-- --dry` only reports. The app keeps both up to
date by itself, with a daily check at 3:00 UTC.

## Test checklist

Use a new test account. To see what Recombee stored, open **Users** and find the
account by its id (`users.id` in Supabase).

| # | Test | Do this | Expect in the app | Expect in Recombee |
|---|---|---|---|---|
| 1 | Cold start | Sign up, choose Music | Home shows music from several artists | The user, with `interests` containing `music` |
| 2 | Complete view | Watch a video to the end | It is gone from Home after a refresh | View portion of 0.85 or more |
| 3 | Partial view | Watch about 30%, then leave | It can still appear | View portion near 0.3, with the seconds |
| 4 | Pause | Pause for a minute | Nothing changes | The paused minute is not in the seconds |
| 5 | Like | Like a video | The thumb fills | Rating of 1 |
| 6 | Dislike | Dislike a video | It is gone from Home after a refresh | Rating of -1 |
| 7 | Subscribe | Subscribe to a creator from a video | More of them over time | They are in `followed_creators` |
| 8 | Comment and share | Do both on a Short | Both work | Two bookmarks |
| 9 | Next session | Come back later and refresh | Different videos, still mostly music | A new request on the `home` scenario |
| 10 | Creator variety | Watch several Burna Boy videos, refresh | Never more than 2 in a row, others mixed in | |
| 11 | Shorts | Swipe through ten, let one loop | Smooth, no repeats | View portions with `autoPresented` |
| 12 | Recombee down | Put a wrong token in `.env.local`, restart | Home and Shorts still show videos | |

If a category has only one creator, their videos do follow each other. If someone
has watched everything, watched videos come back rather than an empty page.

When Home shows the fallback, the server log says `feed fell back` and why.
