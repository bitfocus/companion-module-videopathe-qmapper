# QMapper — Companion module 1.1.1

A [Bitfocus Companion](https://bitfocus.io/companion) module for **QMapper**, the
Android video mapping and playback application available on
[videopathe.com](https://videopathe.com).

See [HELP.md](./companion/HELP.md) for operator instructions,
[CHANGELOG.md](./CHANGELOG.md) for this release, and
[REVIEW-1.0.4.md](./REVIEW-1.0.4.md) for the earlier refusal fix and validation details.

## Connection

Use Companion 4.2 or later. Start QMapper on the Android device and enter its IP
address or hostname. The module's **host defaults to blank**. It sends no requests,
starts no poll/animation timers and logs no repeated errors until a valid host is
configured. Existing explicitly configured hosts are preserved on upgrade.

| Field         | Default | Meaning                                                     |
| ------------- | ------- | ----------------------------------------------------------- |
| Host / IP     | Blank   | Android device IP or hostname, without `http://` or `:port` |
| Port          | 2226    | QMapper HTTP port                                           |
| Admin PIN     | Blank   | Only if QMapper's web administration is PIN-protected       |
| Poll interval | 1000 ms | Main status/playback sampling, minimum 250 ms               |
| Animate       | On      | Interpolated primary progress bar and blackout pulse        |

IPv4, hostnames and IPv6 are supported. An invalid host/port produces an
explanation in Bad Configuration without starting requests. A configured offline
device is probed through `/api/status` alone, with retry delays increasing up to
60 seconds and one warning per outage. Recovery restores normal sampling.

The main status and playback endpoints supply the primary readouts. Mapping,
blackout, language, saved playlists, secondary sources and show catalogues are
sampled at a slower five-second cadence (with volume and hotspot state) and
refreshed after commands; the interface catalogue every 15 seconds. These
optional endpoints do not take the connection down if an older QMapper lacks
them. Variables are sent only when their values change, and animation stays idle
when there is nothing to animate.

## Controls

Existing action and feedback IDs remain unchanged.

| Area                       | Controls                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Primary playlist           | Play/pause/stop, next/previous, zero-based index, item enable toggle, reload, repeat/transition settings, shuffle, seek |
| Active source              | Playlist, NDI, OMT, SRT, RTSP, USB and HDMI; disconnect RTSP/USB/WebRTC inputs                                          |
| Output                     | Blackout, global mapping-grid switch, visibility, global colour correction                                              |
| Individual video surfaces  | Stable-ID selection, grid enable/colour, visibility, opacity and surface colour correction                              |
| Source copies              | Duplicate the same source without a decoder; quarter-turn rotation, mirrors, source crop and per-copy pattern override  |
| Saved playlists            | Save/update working playlist, load/play, rename, duplicate and return to previous playlist                              |
| Secondary playback         | Independent transport and cue, choose another saved/current playlist, capacity benchmark, add/remove source             |
| Show                       | Recall scene, arm cue, GO, test/cancel fallback and return to live                                                      |
| Calibration                | All 15 projection patterns and return to source                                                                         |
| App/control                | Sync mode, MQTT enable plus actual broker connection feedback, seven UI languages                                       |
| Audio (2026.12)            | Set volume, step up/down without an on-screen bar, mute/unmute; muted and level feedbacks                               |
| Interfaces (2026.12)       | Operate any interface button, switch, slider or playback block by stable ID; auto-black delay                           |
| Network (2026.12)          | Local Wi-Fi hotspot on/off with its name and password as variables; send an OSC message from QMapper                    |
| Advanced (2026.12)         | Play/pause toggle, blackout fade/cut, any command of QMapper's MQTT/interface vocabulary                                |
| Projector (2026.12)        | Rest (black, light source at its minimum) on/off/toggle, light source power eco to maximum; state feedbacks             |
| Transitions (2026.12)      | Next, previous or indexed media with a crossfade, a fade through black or a cut, for one change                         |
| Monitoring (2026.12)       | Frozen picture on this device, offline or frozen Slaves and fleet devices, per-device tallies, clear alerts             |
| Distribution (2026.12)     | Copy the playlist media (and optionally the playlist) to Slaves and fleet devices, with checks; cancel; progress        |
| DMX and schedule (2026.12) | DMX input signal and frame rate; schedule mode, next change, today's sunrise and sunset                                 |

Dynamic dropdowns and presets follow the device's surfaces, saved playlists,
secondary sources and scenes. New surface actions use IDs, so renaming a surface
does not redirect a stored button. Companion resolves variables in the text fields
that offer them (ID overrides, command values, OSC) before an action runs; the
module sends the result as it is. Presets reference variables through the
connection's label.

Surface, playlist, secondary-source and show functions use the **QMapper
2026.11.0 API**; audio, interfaces, hotspot, OSC, blackout and media transitions,
projector rest and light source, monitoring, media distribution, DMX and schedule
readouts and the admin PIN use **QMapper 2026.12.0**. An older QMapper answers 404
to these reads: their feedbacks stay off and their variables empty, without
warnings. Device-specific capture inputs remain subject
to the hardware's own support.

## Admin PIN

QMapper 2026.12 can protect its web administration with a PIN. Enter it in the
secret **Admin PIN** field. The module signs in once through `/api/auth/login` and
sends the 30-day session cookie afterwards, rather than the PIN on every poll
(QMapper checks a PIN with a deliberately slow hash). An expired session is
renewed automatically. A missing or rejected PIN is reported as a configuration
error and is never retried until the field changes, so polling cannot trigger
QMapper's lockout of this computer. Interface pages and their commands stay
public on QMapper and do not need the PIN.

## Independent playback and copies

A **copy** displays an existing source again; duplicating one does not allocate
another player. Its own mapping, grid, surface colour and opacity can differ.

A **secondary source** adds independent playback and its mapped surface. It can
play the current working playlist or a saved playlist at another cue. Secondary
surfaces are silent, matching QMapper. Source transport buttons identify that
source explicitly and never go through the primary `/api/playlist/play` route.

Use **Secondary source: Test capacity** from Companion for the selected playlist
and starting cue before using **Add independent playlist**. Creation requires a
completed `ok` or `limit` verdict for the same choices and current source set;
the result is consumed after one creation. An insufficient or blocked result
must be handled in QMapper's own interface. A new test is required after adding
or removing a source. A secondary cue number starts at **1**, counting enabled,
playable items; existing primary-index actions retain their **0-based** index.

## Feedbacks and variables

Alongside the original readouts, this release adds:

- Per-surface grid enabled / colour feedbacks and grid colour presets.
- Secondary playing/paused/stopped/error feedbacks, capacity-test progress and verdict.
- Active/modified saved playlist, scene-active, cue-armed, fallback and calibration feedbacks.
- Actual MQTT connection state, separate from the existing enabled setting.
- `source_1_…` through `source_4_…`: ID, name, state, item, cue, playlist ID and error.
- `saved_playlist_id`, `saved_playlist_modified`, `saved_playlist_count`,
  `saved_playlist_last_error`, `surface_ids`, `main_grid_color`.
- `active_scene`, `current_cue`, `armed_cue`, `show_busy`, `show_last_error`,
  `show_fallback_active`, `test_pattern`, `test_pattern_active`,
  `source_benchmark_running`, `source_benchmark_progress`,
  `source_benchmark_verdict`, `mqtt_state`, `mqtt_connected`.

Slots describe the current device catalogue order. Use the reported source ID
when pinning an action to a particular source. Removed sources clear their slot
values. No secondary playhead time is invented: that API exposes state and cue,
not a playback clock.

Version 1.1.0 adds `projector_rest`, `projector_rest_by_schedule`,
`projector_lamp`, `watchdog_local`, `watchdog_issue_count`, `watchdog_issues`,
`watchdog_last_alert`, `distribution_state`, `distribution_phase`,
`distribution_progress`, `distribution_devices`, `distribution_errors`,
`distribution_media`, `dmx_signal`, `dmx_fps`, `dmx_last_action`, `schedule_mode`,
`schedule_next_change`, `schedule_next_mode`, `sunrise` and `sunset`.

Playlist-library and show operations can finish asynchronously after HTTP
acknowledgement. Their busy/error fields and the device UI report completion.

## Mapping updates

QMapper's current HTTP API writes a complete layer list. The module fetches the
latest list, changes only the selected layer and serializes its own mapping
edits. Geometry, soft edges, source IDs, image data and unknown layer fields are
preserved. Concurrent edits from another controller are not atomic with this
read/modify/write operation.

## Development and validation

Use Node **22.20+** within the Node 22 series, and Yarn 4:

```sh
corepack enable
yarn install --immutable
yarn lint
yarn test
yarn package
```

The official Companion tooling produces `videopathe-qmapper-1.1.1.tgz` for local
installation. For the GitHub release, tag a commit containing the source
`package.json`, `yarn.lock`, `companion/` and `src/` at the repository root.
The build fills in the source manifest's placeholder version and writes its
generated files under `pkg/`.

Tests mock the Companion host and exercise the real module callbacks. Additional
HTTP tests use an isolated loopback protocol fixture; they do not contact Android
hardware. Live decoder capacity and rendering still depend on the target device.
