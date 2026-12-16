# QMapper

Control QMapper on an Android device over its HTTP API. Module version **1.1.1**.

## Connect

Enter the Android device's IP address or hostname, and port **2226** unless you
changed it in QMapper. Leave out `http://` and `:port` from the Host field.

The Host starts **blank**. Nothing is fetched until it is configured. A device
that goes offline is retried with increasing delays, with one warning per outage.
A refused action is reported without turning a reachable connection red.

**Admin PIN**: only if a PIN protects QMapper's web administration (QMapper
2026.12, Control tab). Enter the same 4 to 8 digits. The module signs in once and
reuses the session. If the PIN is missing or wrong, the connection shows a
configuration error and the module does not retry until you change the PIN, so it
cannot lock your computer out of QMapper. The PIN is kept in Companion's secrets.

Main playback is sampled every **1000 ms** by default; the progress bar is
interpolated locally. Mapping/catalogues/secondary status, projector state and
monitoring refresh every five seconds and after commands. Interfaces, the schedule,
the media distribution and the DMX input are read every 15 seconds; a running
distribution and an enabled DMX input every five seconds. Lowering the poll
interval adds traffic to Android.

## Surface grids and colours

1. Turn on the global **Warp: Show mapping grid** switch.
2. Choose a surface in **Surface: Show or hide its output grid**.
3. Use **Surface: Grid colour**, or the generated red/green/blue presets.

Each video surface has its own grid flag and colour. A hidden surface does not
show its grid. The global switch gates all of them. Green is the default.

**Surface: Colour correction**, **Opacity** and **Visibility** address the chosen
surface by stable ID. Copies also offer rotation, mirrors and crop. Renaming a
surface keeps existing ID-based buttons valid. The older layer-name visibility
action remains available for existing buttons and shapes/images.

**Duplicate without adding a decoder** copies a video surface and keeps its source,
geometry and surface settings. Map the new copy in QMapper's Output tab.

## Several playlists at once

**Saved playlist** operates on the primary working playlist: save/update it, load
and play a stored one, rename/duplicate a bank, or return to the previous working
playlist. Switching a saved playlist by itself does not add another player.

**Secondary source** adds independent playback with its own mapped surface. It
can use the current or a saved playlist and another starting cue. Secondary
surfaces are silent. Its play/pause/stop/next/previous/goto controls address that
source only. Removing it also removes its mapped surfaces.

To add one:

1. Choose playlist and starting cue in **Test capacity**, then start the test.
2. Wait for the verdict (`source_benchmark_verdict` / capacity feedback).
3. Use **Add independent playlist** with the same playlist and cue.

`ok` and `limit` are accepted. Another addition requires a fresh test for the new
source configuration. Insufficient/blocked results remain a manual decision in
QMapper's UI. Changing a secondary source's playlist is also available.

New secondary cue numbers start at **1**, among enabled playable items. Existing
primary **Play item at index** buttons keep their **0-based** indexing.

## Scenes, cues and patterns

Recall a named scene, arm a cue and press **GO**. Fallback controls test the saved
fallback, return to live, or cancel it. Scene and cue references use stable IDs.

**Output: Show test pattern** offers the 15 patterns QMapper provides. **Return to
source** disables calibration. Media and audio continue behind the pattern.
Per-copy overrides apply while global calibration is enabled; **Use global
pattern** restores inheritance.

## Feedbacks, variables and presets

The module rebuilds choices and presets when names/IDs change, rather than on
every playback tick. Categories include Surface grids, Secondary playback, Saved
playlists, Show scenes and Calibration, alongside existing controls.

Useful variables include:

- `source_1_id` / `name` / `state` / `item` / `cue` / `playlist_id` / `error`,
  repeated through `source_4_…` for the current catalogue slots.
- `saved_playlist_id`, `saved_playlist_modified`, `saved_playlist_count`.
- `active_scene`, `armed_cue`, `current_cue`, `show_busy`, `show_last_error`.
- `source_benchmark_running`, `source_benchmark_progress`, `source_benchmark_verdict`.
- `test_pattern_active`, `test_pattern`, `main_grid_color`, `surface_ids`.
- `mqtt_connected` and `mqtt_state`, distinct from MQTT enabled.

ID override fields accept Companion variables. Pair action and feedback with the
same entity ID. The slot order can change after removing a source.

Variables are referenced with the connection's label, e.g.
`$(QMapper:remaining)` for a connection named "QMapper". The presets use the
label of the connection they are added from.

Saved-playlist and show responses acknowledge accepted operations. Check their
busy/error readouts for asynchronous completion.

## Audio, blackout and play/pause

**Audio: Set device volume** and **Raise or lower the volume by a step** change the
Android media volume without showing a volume bar on the projection (good for a
rotary encoder). **Mute or unmute** uses Android's mute key, which shows its volume
bar briefly. Variables: `volume_level`, `volume_muted`.

**Output: Blackout** has an optional transition: device setting, fade (with a
duration) or cut. **Playlist: Play / pause toggle** resumes or pauses the current
media.

## Projector rest and light source

**Projector: Rest** fades to black and lowers the light source to its minimum while
playback continues underneath; the device stays reachable. Leaving rest brings back
the picture and the light source power. It applies to this device only: add a
connection per projector, or use an interface button that targets several devices.
**Projector: Light source power** sets eco, normal, high or maximum on projectors
QMapper can drive. Feedbacks: rest is active, light source power matches.
Variables: `projector_rest`, `projector_rest_by_schedule`, `projector_lamp`.

## Media changes with a transition

**Playlist: Change media with a transition** goes to the next, the previous or a
given media (0-based index) with a crossfade, a fade through black (with a
duration from 50 ms to 30 s) or a cut, for this change only. Slaves follow. The
**Advanced** command also accepts transitions, e.g. `next` with `black,2000`.

## Monitoring

QMapper restarts its own playback when the picture freezes, and follows its Slaves
and fleet devices. **Monitoring: A device needs attention** turns a button red when
this device's picture is frozen, or when a Slave or fleet device is offline or
frozen (choose which). **Monitoring: Device state matches** follows one device;
presets are generated for each monitored device. **Monitoring: Clear recent
alerts** empties the alert list. Variables: `watchdog_local`,
`watchdog_issue_count`, `watchdog_issues`, `watchdog_last_alert`.

## Media distribution

**Media distribution** copies the media of this device's playlist to all its Slaves
and fleet devices, to Slaves only, to fleet devices only or to one device. Only
missing or different files are sent, and each copy is checked (size and SHA-256).
Nothing is deleted on the other devices. With **Also copy the playlist**, each
chosen device gets the same playlist (order, names, per-media settings), replacing
its own: Slaves follow the Master by media number, so identical playlists play the
right file. Playback may slow down on the devices during the copy: distribute
outside performances. The same action cancels a running distribution. All devices
need the same admin PIN, or none.

Feedback: distribution state (running, finished, finished with errors,
cancelled). Variables: `distribution_state`, `distribution_phase`,
`distribution_progress`, `distribution_devices`, `distribution_errors`,
`distribution_media`.

## DMX input and schedule

QMapper's DMX input (Art-Net or sACN, set up in its Control tab) is shown by the
**DMX: Input signal matches** feedback (receiving, lost, waiting, off) and the
`dmx_signal`, `dmx_fps`, `dmx_last_action` variables.

The schedule (Schedule tab) can start or end slots at sunrise or sunset.
**Schedule: Mode now matches** follows the current mode (play, black, standby,
rest, no slot, schedule off). Variables: `schedule_mode`, `schedule_next_change`,
`schedule_next_mode`, `sunrise`, `sunset` (today, at the device's position).

## Control interfaces

**Interface: Operate an element** runs a button, a switch (on/off), a slider (level)
or a playback block (play/pause, previous, next, stop) of one of the interfaces
designed in QMapper's Interfaces tab, exactly as a tap on the page would, on every
device the element targets. Elements are chosen by stable ID; the override field
takes `interface-id/element-id`. Presets are generated for each element.

**Interfaces: Auto black after inactivity** sets the delay (minutes, 0 = never)
after which QMapper fades to black when nobody uses an interface, a trigger or
OSC. Variables: `auto_black_minutes`, `auto_black_remaining`, `interface_count`,
`interface_ids`, `interface_url`. The interface catalogue is read every 15 s.

## Network and OSC

**Network: Local Wi-Fi hotspot** starts or stops the hotspot QMapper creates
itself (Android 8 or later). Feedback: hotspot state (active, starting, error,
off). Variables: `hotspot_state`, `hotspot_ssid`, `hotspot_password`, `hotspot_ip`,
`hotspot_error`.

**OSC: Send a message from QMapper** sends an OSC message from the Android device,
to a `host:port` or to the destinations set in QMapper's Control tab. Arguments are
typed: `1 0.5 "two words" true`.

**Advanced: Run a QMapper command** uses the command vocabulary shared with MQTT
and interface buttons: for example `opacity` with `main=40`, `scene` with a scene
name, `sourcefade` with `ndi,1500`. Text fields accept Companion variables.

## Compatibility

Audio, interfaces, hotspot, OSC, the play/pause toggle, blackout and media
transitions, projector rest and light source, monitoring, media distribution, DMX
and the schedule readouts, and the admin PIN require QMapper **2026.12.0**; surfaces, saved playlists,
secondary sources, scenes and patterns require **2026.11.0**. Missing optional
endpoints on an older app do not interrupt the existing transport controls. Seven UI languages
and HDMI source selection are offered; input availability follows the device.
