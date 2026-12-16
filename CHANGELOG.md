# 1.1.3

- Remove the generated root bundle from the source repository and ignore it
  so ESLint checks the module's source files.

# 1.1.1

- Restore the source manifest, the development dependencies and the complete
  source tree for Bitfocus CI. The v1.1.0 Git tag contained generated package files.

# 1.1.0

For QMapper 2026.12.0. Existing buttons keep working, also with older QMapper versions.

- Projector: rest on/off/toggle (black, light source at its minimum, playback
  continuing) and light source power from eco to maximum, with state feedbacks and
  `projector_rest`, `projector_rest_by_schedule`, `projector_lamp` variables.
- Playlist: change to the next, previous or an indexed media with a crossfade, a
  fade through black or a cut, for that change only.
- Monitoring: feedbacks for a frozen picture on this device and for offline or
  frozen Slaves and fleet devices, one tally preset per monitored device, an action
  to clear recent alerts, and `watchdog_*` variables.
- Media distribution: copy the playlist media to all Slaves and fleet devices, to
  one kind or to one device, optionally with the playlist; cancel; state feedback,
  progress and error variables.
- DMX input signal feedback and variables; schedule mode feedback, next change and
  today's sunrise and sunset as variables.
- The Advanced command list adds projector rest, light source power and media by
  name, and documents the optional transition of next, previous and play media.
- Text fields are no longer resolved a second time: Companion already resolves
  variables in fields that offer them, so a resolved value containing `$(` reaches
  QMapper unchanged.
- Presets reference variables through the connection's label instead of the module
  ID, so they work with any connection name.
- The progress bar and blackout pulse refresh 4 times a second instead of 12.5,
  still only while playing or blacked out.
- Slow reads (interfaces, schedule, distribution, DMX) every 15 s; a running
  distribution and an enabled DMX input every 5 s. An older QMapper without these
  endpoints stays connected, without warnings.
- Development files follow the module template: `.gitattributes`, the Companion
  module checks workflow and issue templates, the template's `.prettierignore`,
  `.yarnrc.yml` and `tsconfig.build.json`; `package-lock.json` removed (Yarn only);
  test-only ESLint override so `yarn lint` also passes on the tests.

- Admin PIN: new secret **Admin PIN** setting. The module signs in once and reuses
  QMapper's 30-day session instead of sending the PIN with every poll. A missing
  or rejected PIN is shown as a configuration error and is never retried, so
  polling cannot trigger QMapper's lockout of this computer.
- Audio: set the device volume, raise/lower it by a step (no volume bar on the
  projection), mute/unmute; muted and volume-comparison feedbacks; `volume_level`,
  `volume_muted` variables.
- Blackout: optional fade or cut transition and fade duration. Existing buttons
  keep the device's own transition.
- Playlist: play/pause toggle.
- Control interfaces: operate any button, switch, slider or playback block of an
  interface by stable ID (also on the devices that element targets); presets per
  element; set the auto-black delay; `interface_count`, `interface_ids`,
  `interface_url`, `auto_black_minutes`, `auto_black_remaining` variables.
- Local Wi-Fi hotspot: on/off/toggle, state feedback, `hotspot_state`,
  `hotspot_ssid`, `hotspot_password`, `hotspot_ip`, `hotspot_error` variables.
- OSC: ask QMapper to send a message to a host:port or to its configured
  destinations.
- Advanced: run any command of QMapper's shared vocabulary (the one MQTT and
  interface buttons use), e.g. `opacity` with `main=40`.
- Text fields that accept variables (ID overrides, values, OSC) are now resolved
  through Companion before sending.
- The interface catalogue is read every 15 s; volume and hotspot every 5 s and
  after commands.

- Default to a blank host and validate hostnames and IP addresses. Start HTTP
  polling and animation only after valid configuration.
- Probe status before auxiliary endpoints; exponential offline retry to 60 s,
  one warning per outage, recovery logging and a slower auxiliary cadence.
- Abort lifecycle-bound commands/reads; stale responses and queued edits cannot
  affect a new host. Keep an HTTP-rejected action separate from a network outage.
- Send changed variables only and stop idle animation. Correct global grid
  toggling to use the server's own toggle.
- Add stable-ID video-surface grid, colour, opacity, visibility, copy orientation,
  crop and duplication controls, preserving other mapping data.
- Add saved-playlist management and independent secondary-source transport,
  playlist/cue selection, benchmark, creation and removal.
- Add scenes/cues/GO/fallback, global and per-copy calibration patterns, primary
  shuffle/seek, actual MQTT connection feedback, HDMI and seven UI languages.
- Add dynamic presets, entity choices, feedbacks and variable readouts.
- Replace deprecated visibility callback with an expression; preserve existing
  action/feedback IDs and explicitly configured hosts.
- Restore the template development setup and add unit and isolated HTTP tests.
