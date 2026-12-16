# QMapper 1.1.1 follow-up to the review of v1.0.4

## Reported refusal

The source at tag `v1.0.4` still used loopback by default and shipped the
original actions. The full source and the following corrections are included
in the `1.1.1` submission. The v1.1.0 tag used the generated package's
`package.json`, which omitted the Companion build tools. The source manifest
and complete source tree must be committed together.

### Resolution

- Host defaults to an empty string and has hostname and IP validation.
- Invalid/blank host or port starts no HTTP requests and no animation/poll timers.
- A blank host stays silent in the log. The configuration status explains what
  should be entered.
- A configured unreachable host is probed through status alone. Retry delays grow
  to 60 seconds, with one warning per outage, instead of polling all endpoints.
- Existing hosts, including an intentional loopback/ADB-forwarded setup, are not
  silently rewritten by an upgrade.

## Recent-feature coverage

| QMapper feature                   | Module 1.1.1                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------ |
| Global and individual grids       | Global toggle plus per-surface enable and colour; stable IDs and RGB presets.                    |
| Surface colour/opacity/visibility | Per-surface controls; fresh layer read preserves warp, soft edges and other fields.              |
| Source copies                     | Duplicate without another decoder; rotation, mirrors, crop and calibration overrides.            |
| Saved playlists                   | Save/update, load/play, rename, duplicate and return to previous working playlist.               |
| Independent secondary playlists   | Dedicated transport, cue and playlist controls; capacity test, add/remove.                       |
| Capacity protection               | Matching Companion-started test, `ok`/`limit` verdict, source-topology check and one-use result. |
| Scenes, cues and fallback         | Scene recall, cue arming, GO, test/cancel/return; feedbacks and variables.                       |
| 15 test patterns                  | Global enable/return to source and per-copy pattern inheritance.                                 |
| Primary shuffle and seek          | Explicit shuffle state and seek in seconds, serialized to API milliseconds.                      |
| MQTT                              | Configured state retained; actual broker connection feedback added.                              |
| HDMI and languages                | HDMI source and all seven supported UI languages.                                                |

The commands follow the Android handler and model contracts in this QMapper
2026.12.0 checkout. It is
an operator control surface; full mapping/project/planning editors remain in the
QMapper interface.

## Robustness and compatibility

- Abort controllers and async action contexts prevent late results or two-step
  edits from crossing a configuration change or destroy.
- HTTP command rejections are typed, reported and do not mark the device offline.
- Optional legacy endpoints can be absent; a malformed status is contained.
- Layer edits use stable IDs and serialize read/modify/write inside the module.
  QMapper's current API does not make them atomic against other controllers.
- Existing action/feedback identifiers are retained. Source slots are descriptive;
  source IDs, not slot positions or names, pin playback commands.
- Variable changes are filtered before IPC; animated feedbacks stop when idle.
- Development files match the template conventions: Husky postinstall/hook,
  lint-staged, standard ESLint config and checkout v4 workflow.

## Validation

The module includes unit tests for default startup, host/port validation,
backoff, optional endpoints, malformed responses, lifecycle cancellation,
independent source routing, stable IDs, mapping preservation, benchmark gating,
variables, feedbacks and compatibility of existing IDs.

A separate loopback HTTP fixture exercises the actual fetch/JSON/command path.
Connecting only reads state. Grid-colour changes preserve geometry and unrelated
layers; secondary Play leaves the primary playlist alone; HTTP rejection keeps
the connection online. The fixture never connects to Android hardware.

Release checks: Node 22, Yarn immutable install, TypeScript build, lint, tests and
the official Companion package builder. The generated manifest must identify
version 1.1.1. The archive excludes AppleDouble transport metadata.

This is a local validation report, not a Bitfocus acceptance or a claim of a new
physical projector/decoder-capacity test.
