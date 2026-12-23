# Screenshots for visual acceptance

Source tests cannot show whether a screen looks right. These scripts capture the same screens from a
base checkout and a PR checkout and lay them side by side, so a person (or a reviewer that can read
images) can accept or reject the look against the exact commit.

- `capture.mjs` serves a checkout on a private port, builds test saves with that checkout's own engine
  (`fresh`, and `busy` = an active job, five reservations and large stock), and saves PNG files plus
  `report.json` (horizontal overflow and page errors per shot). It uses a fresh browser profile and never
  touches a player's save.
- `entry` is the screen a player lands on after the title, before any tab is touched. It is always captured
  with the in-game screens, and `report.json` names the tab that was open. `home` is the settlement tab opened
  on purpose, so a checkout without that tab has an `entry` shot but no `home` shot.
- `compare.mjs` turns two capture folders into "before | after" JPEG sheets. `pairs.mjs` works out which shots
  were expected and accepts only those both captures recorded and saved. Every other shot is listed in
  `comparison.json` with the side and the reason, and counted as failed. A shot counts as skipped only when
  neither side has that tab. With no complete comparison the command fails.
  If the two sides enter the game on different tabs, the `entry` sheet is marked `DIFFERENT SCREENS` and is
  never called identical (`same` is `null`).
- `validate-artifact.cjs` is the gate the publishing job applies to the untrusted capture output.

Locally:

```
node scripts/screenshots/capture.mjs --root ../base --out /tmp/before
node scripts/screenshots/capture.mjs --root . --out /tmp/after
node scripts/screenshots/compare.mjs --before /tmp/before --after /tmp/after --out /tmp/sheets
```

On GitHub: run the "PR screenshots" workflow from `main` with a PR number. It posts the sheets as a PR
comment and stores them on the `screenshots` branch under `pr-<number>/<sha>/`. That branch holds images
only and is never merged.

Limits: animation is frozen (reduced motion, paused), so motion is not judged. A byte difference between
two shots does not always mean a visible change. Add states to `fixtures()` when an Issue needs one that
is not covered, for example combat, a cleared run or another language.
