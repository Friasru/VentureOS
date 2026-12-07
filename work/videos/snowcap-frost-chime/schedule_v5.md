# Schedule draft: promo_v5 on YouTube Shorts (NOT approved, NOT scheduled)

Drafted 2026-12-05 by the orchestrator after the owner's QC approval of v5. Nothing has been uploaded or queued.
Approving this draft in chat is the go-ahead to upload it as a **private** video set to publish at the time below.

| Field | Value |
|---|---|
| Platform | youtube (Shorts: vertical, under 3 min) |
| File | `work/videos/snowcap-frost-chime/promo_v5.mp4` |
| sha256 | `b0032372a538db2ad4ccd71e44cbf9cd1f211f065244c19461519f026164cc77` (approval binds to this exact file) |
| Title (66/100 chars) | In this garden, it only snows when someone rings the lantern #Shorts |
| Publish time | 2026-12-06 18:00 UTC (14:00 America/La_Paz). Assumption, not based on channel analytics. |
| Visibility | private upload, auto-publishes at the time above |
| Altered/synthetic content flag | on (TTS narration) |
| Made for kids | no (assumed; the owner decides) |
| Cost | 0 |

Description:

```
In this garden, it only snows when someone rings the lantern. Would you ring it, or save it for someone new?

Made in Roblox Studio. The narration is a synthetic (text-to-speech) voice. Music and sound effects are original.

#roblox #robloxstory #shorts
```

## Owner decisions before it can go out
1. Channel: the YouTube account connected in the app is the one Quick Fix Shorts posts to (home-repair fixes; channel
   name not re-checked for this draft). A Roblox story there
   does not match that audience. Post there anyway, or connect a separate Garden Grove / Roblox channel first.
2. Game link: Snowcap Frost Chime only exists in the private test experience, so the video has no game to link and
   makes no claim that the game is playable. Keep it that way until a game is published (separate approval).
3. Time and "made for kids" setting above.

## Upload route
- The app's YouTube adapter uploads only approved `schedule_post` proposals that are bound to a file hash. This video was
  made outside the app's render pipeline, so it has no app proposal yet. Options: (a) add a small "import finished
  video for approval" action to the app, then approve it on the Approvals page; or (b) upload it by hand in YouTube Studio
  with the fields above.
- The 2 older pending YouTube proposals in the app (prp_389c6994..., prp_6d9ac075...) have publish times in the past
  (2026-12-03), so the adapter would refuse them. The second one is a pipeline test that can never upload. Reject both.

## Status 2026-12-05
Imported into the app as pending proposal prp_e7374a872ae940c5 (Approvals page, "Import finished videos" button, handoff `post_v5.json`). Bound to sha256 b0032372a538... Nothing uploaded; approving it there runs the YouTube upload as a private video scheduled for 2026-12-06 18:00 UTC.
