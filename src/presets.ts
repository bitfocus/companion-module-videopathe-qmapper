import {
	combineRgb,
	type CompanionButtonPresetDefinition,
	type CompanionOptionValues,
	type CompanionPresetDefinitions,
} from '@companion-module/base'
import { operableElements } from './extras.js'
import { TEST_PATTERN_CHOICES, videoSurface } from './state.js'
import type { ModuleInstance } from './main.js'

const BLACK = combineRgb(0, 0, 0)
const WHITE = combineRgb(255, 255, 255)
const PANEL = combineRgb(24, 32, 46)

export function UpdatePresets(self: ModuleInstance): void {
	const presets: CompanionPresetDefinitions = {}
	// Variables are published under the connection's label (e.g. "QMapper" or "QMapper_2").
	const variable = (name: string): string => `$(${self.label}:${name})`

	const disconnected = {
		feedbackId: 'connected',
		options: {},
		isInverted: true,
		style: { bgcolor: combineRgb(80, 20, 20), color: WHITE },
	}

	function button(
		id: string,
		category: string,
		name: string,
		style: CompanionButtonPresetDefinition['style'],
		actions: { actionId: string; options?: CompanionOptionValues }[],
		feedbacks: CompanionButtonPresetDefinition['feedbacks'] = [],
	): void {
		presets[id] = {
			type: 'button',
			category,
			name,
			style: { show_topbar: false, ...style },
			steps: actions.length
				? [{ down: actions.map((a) => ({ actionId: a.actionId, options: a.options ?? {} })), up: [] }]
				: [{ down: [], up: [] }],
			feedbacks: [disconnected, ...feedbacks],
		}
	}

	// ---- Transport ----
	button(
		'playlist_play',
		'Playlist',
		'Play',
		{ text: '▶ PLAY', size: '18', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'playlist_play' }],
		[{ feedbackId: 'playlist_playing', options: {}, style: { bgcolor: combineRgb(34, 197, 94), color: BLACK } }],
	)
	button('playlist_pause', 'Playlist', 'Pause', { text: '⏸ PAUSE', size: '18', color: WHITE, bgcolor: PANEL }, [
		{ actionId: 'playlist_pause' },
	])
	button('playlist_stop', 'Playlist', 'Stop', { text: '⏹ STOP', size: '18', color: WHITE, bgcolor: PANEL }, [
		{ actionId: 'playlist_stop' },
	])
	button('playlist_prev', 'Playlist', 'Previous', { text: '⏮ PREV', size: '18', color: WHITE, bgcolor: PANEL }, [
		{ actionId: 'playlist_prev' },
	])
	button('playlist_next', 'Playlist', 'Next', { text: '⏭ NEXT', size: '18', color: WHITE, bgcolor: PANEL }, [
		{ actionId: 'playlist_next' },
	])
	button(
		'playlist_shuffle',
		'Playlist',
		'Shuffle indicator',
		{ text: '🔀\\nSHUFFLE', size: '14', color: WHITE, bgcolor: PANEL },
		[],
		[{ feedbackId: 'playlist_shuffle', options: {}, style: { bgcolor: combineRgb(139, 92, 246), color: WHITE } }],
	)

	// ---- Now playing + progress bar (animated) ----
	button(
		'now_playing',
		'Now playing',
		'Now playing (name + index)',
		{
			text: `${variable('current_filename')}\\n${variable('enabled_index')}/${variable('enabled_count')}`,
			size: '14',
			color: WHITE,
			bgcolor: combineRgb(15, 23, 35),
		},
		[{ actionId: 'playlist_play' }],
		[{ feedbackId: 'playlist_playing', options: {}, style: { bgcolor: combineRgb(20, 60, 30), color: WHITE } }],
	)
	button(
		'progress_bar',
		'Now playing',
		'Progress bar + time (animated)',
		{ text: `${variable('position')}\\n${variable('remaining')}`, size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'playlist_play' }],
		[{ feedbackId: 'playlist_progress', options: {} }],
	)
	button(
		'progress_percent',
		'Now playing',
		'Progress percent readout',
		{
			text: `${variable('progress_percent')}%\\n${variable('position')}`,
			size: '18',
			color: WHITE,
			bgcolor: combineRgb(15, 23, 35),
		},
		[],
	)

	// ---- Source switch ----
	const sources: { id: string; label: string }[] = [
		{ id: 'playlist', label: 'PLAYLIST' },
		{ id: 'ndi', label: 'NDI' },
		{ id: 'omt', label: 'OMT' },
		{ id: 'srt', label: 'SRT' },
		{ id: 'rtsp', label: 'RTSP' },
		{ id: 'usb', label: 'USB' },
	]
	for (const source of sources) {
		button(
			`source_${source.id}`,
			'Sources',
			`Switch to ${source.label}`,
			{ text: source.label, size: '14', color: WHITE, bgcolor: PANEL },
			[
				{
					actionId: 'source_switch',
					options: { sourceMode: source.id, transition: 'fade', fadeMs: 800, usbDeviceKey: '' },
				},
			],
			[
				{
					feedbackId: 'source_mode',
					options: { mode: source.id },
					style: { bgcolor: combineRgb(16, 185, 129), color: BLACK },
				},
			],
		)
	}
	button(
		'source_webrtc_indicator',
		'Sources',
		'WebRTC active (indicator + disconnect)',
		{ text: 'WEBRTC', size: '18', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'source_disconnect', options: { input: 'webrtc' } }],
		[
			{
				feedbackId: 'source_mode',
				options: { mode: 'webrtc' },
				style: { bgcolor: combineRgb(16, 185, 129), color: BLACK },
			},
		],
	)
	button(
		'source_disconnect',
		'Sources',
		'Disconnect RTSP input',
		{ text: 'RTSP\\nDISC.', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'source_disconnect', options: { input: 'rtsp' } }],
	)

	// ---- Blackout (pulsing) ----
	button(
		'blackout',
		'Output',
		'Blackout (pulsing)',
		{ text: '⬛ BLACK\\nOUT', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'blackout', options: { state: 'toggle' } }],
		[{ feedbackId: 'blackout_pulse', options: {} }],
	)

	// ---- Warp ----
	button(
		'warp_grid',
		'Warp',
		'Toggle mapping grid',
		{ text: '# GRID', size: '18', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'warp_grid', options: { state: 'toggle' } }],
		[{ feedbackId: 'grid_visible', options: {}, style: { bgcolor: combineRgb(234, 179, 8), color: BLACK } }],
	)
	button(
		'warp_main',
		'Warp',
		'Main visibility (toggle)',
		{ text: 'MAIN\\nVISIB.', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'warp_visibility_main', options: { state: 'toggle' } }],
		[{ feedbackId: 'warp_main_visible', options: {}, style: { bgcolor: combineRgb(34, 197, 94), color: BLACK } }],
	)
	// One ready-made toggle button per named warp layer (rebuilt when they change).
	for (const layerName of self.getLayerNames()) {
		const slug = layerName.replace(/[^a-z0-9]+/gi, '_').toLowerCase()
		button(
			`layer_${slug}`,
			'Warp layers',
			`Layer: ${layerName}`,
			{ text: layerName, size: '14', color: WHITE, bgcolor: PANEL },
			[{ actionId: 'warp_visibility_layer', options: { name: layerName, state: 'toggle' } }],
			[
				{
					feedbackId: 'warp_layer_visible',
					options: { name: layerName },
					style: { bgcolor: combineRgb(34, 197, 94), color: BLACK },
				},
			],
		)
	}

	// ---- Sync ----
	const syncModes: { id: number; label: string }[] = [
		{ id: 0, label: 'SYNC\\nOFF' },
		{ id: 1, label: 'SYNC\\nMASTER' },
		{ id: 2, label: 'SYNC\\nSLAVE' },
	]
	for (const mode of syncModes) {
		button(
			`sync_${mode.id}`,
			'Sync',
			`Sync ${mode.label.replace('\\n', ' ')}`,
			{ text: mode.label, size: '14', color: WHITE, bgcolor: PANEL },
			[{ actionId: 'sync_mode', options: { syncMode: mode.id } }],
			[
				{
					feedbackId: 'sync_mode',
					options: { mode: mode.id },
					style: { bgcolor: combineRgb(59, 130, 246), color: WHITE },
				},
			],
		)
	}
	button(
		'mqtt_toggle',
		'Sync',
		'MQTT enable (transport)',
		{ text: 'MQTT', size: '18', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'mqtt_enable', options: { state: 'toggle' } }],
		[{ feedbackId: 'mqtt_enabled', options: {}, style: { bgcolor: combineRgb(16, 185, 129), color: BLACK } }],
	)

	// ---- Language ----
	button(
		'language_fr',
		'App',
		'Language FR',
		{ text: 'FR', size: '24', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'language', options: { language: 'fr' } }],
		[
			{
				feedbackId: 'language_matches',
				options: { value: 'fr' },
				style: { bgcolor: combineRgb(59, 130, 246), color: WHITE },
			},
		],
	)
	button(
		'language_en',
		'App',
		'Language EN',
		{ text: 'EN', size: '24', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'language', options: { language: 'en' } }],
		[
			{
				feedbackId: 'language_matches',
				options: { value: 'en' },
				style: { bgcolor: combineRgb(59, 130, 246), color: WHITE },
			},
		],
	)

	// ---- Readouts ----
	button(
		'readout_status',
		'Readouts',
		'Connection status',
		{
			text: `QMapper\\n${variable('connection_status')}\\n${variable('source_mode_label')}`,
			size: '14',
			color: WHITE,
			bgcolor: combineRgb(15, 23, 35),
		},
		[],
		[{ feedbackId: 'connected', options: {}, style: { bgcolor: combineRgb(20, 60, 30), color: WHITE } }],
	)
	button(
		'readout_system',
		'Readouts',
		'System (CPU / FPS / temp)',
		{
			text: `CPU ${variable('cpu_usage')}%\\nFPS ${variable('fps')}\\n${variable('cpu_temp')}°C`,
			size: '14',
			color: WHITE,
			bgcolor: combineRgb(15, 23, 35),
		},
		[],
	)

	const patternDefaults = {
		color: 0xffffff,
		level: 100,
		spacing: 32,
		direction: 'horizontal',
		guides: true,
		isolate: true,
	}
	for (const pattern of TEST_PATTERN_CHOICES)
		button(
			`pattern_${pattern.id}`,
			'Calibration',
			pattern.label,
			{ text: pattern.label, size: '14', color: WHITE, bgcolor: PANEL },
			[{ actionId: 'test_pattern', options: { ...patternDefaults, pattern: pattern.id } }],
			[{ feedbackId: 'test_pattern_active', options: {}, style: { bgcolor: combineRgb(245, 158, 11) } }],
		)
	button(
		'pattern_off',
		'Calibration',
		'Return to source',
		{ text: 'SOURCE', size: '18', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'test_pattern', options: { pattern: 'off' } }],
	)
	button('cue_go', 'Show', 'GO armed / next cue', { text: 'GO', size: '24', color: WHITE, bgcolor: PANEL }, [
		{ actionId: 'cue_go' },
	])
	button(
		'fallback_return',
		'Show',
		'Return from fallback',
		{ text: 'LIVE', size: '18', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'show_fallback', options: { operation: 'return' } }],
		[{ feedbackId: 'show_fallback_active', options: {}, style: { bgcolor: combineRgb(220, 38, 38) } }],
	)
	for (const layer of self.warpLayers.filter(videoSurface)) {
		const id = layer.type === 'main' ? '__main__' : layer.id
		if (!id) continue
		for (const [colour, value] of [
			['Red', 0xff0000],
			['Green', 0x00ff00],
			['Blue', 0x0000ff],
		] as const)
			button(
				`surface_${id}_${colour}`,
				'Surface grids',
				`${layer.name || 'Main'} · ${colour}`,
				{ text: `${layer.name || 'Main'}\n${colour}`, size: '14', color: WHITE, bgcolor: PANEL },
				[{ actionId: 'surface_grid_color', options: { surface: id, surfaceId: '', color: value } }],
			)
		button(
			`surface_${id}_grid`,
			'Surface grids',
			`${layer.name || 'Main'} · Grid`,
			{ text: `${layer.name || 'Main'}\nGRID`, size: '14', color: WHITE, bgcolor: PANEL },
			[{ actionId: 'surface_grid', options: { surface: id, surfaceId: '', state: 'toggle' } }],
			[{ feedbackId: 'surface_grid_enabled', options: { surface: id }, style: { bgcolor: combineRgb(245, 158, 11) } }],
		)
	}
	for (const source of self.sources?.sources || [])
		for (const operation of ['play', 'pause', 'stop', 'next', 'previous'])
			button(
				`secondary_${source.id}_${operation}`,
				'Secondary playback',
				`${source.name} · ${operation}`,
				{ text: `${source.name}\n${operation}`, size: '14', color: WHITE, bgcolor: PANEL },
				[{ actionId: 'secondary_control', options: { source: source.id, sourceId: '', operation, cue: 1 } }],
				[
					{
						feedbackId: 'secondary_state',
						options: { source: source.id, state: 'playing' },
						style: { bgcolor: combineRgb(34, 197, 94) },
					},
				],
			)
	for (const playlist of self.library?.playlists || [])
		button(
			`library_${playlist.id}`,
			'Saved playlists',
			`Load ${playlist.name}`,
			{ text: playlist.name, size: '14', color: WHITE, bgcolor: PANEL },
			[
				{
					actionId: 'playlist_library',
					options: { operation: 'load', playlist: playlist.id, playlistId: '', name: '' },
				},
			],
			[
				{
					feedbackId: 'saved_playlist_active',
					options: { playlist: playlist.id },
					style: { bgcolor: combineRgb(34, 197, 94) },
				},
			],
		)
	for (const scene of self.show?.config?.scenes || [])
		button(
			`scene_${scene.id}`,
			'Show scenes',
			scene.name,
			{ text: scene.name, size: '14', color: WHITE, bgcolor: PANEL },
			[{ actionId: 'scene_recall', options: { scene: scene.id, sceneId: '' } }],
			[{ feedbackId: 'show_scene_active', options: { scene: scene.id }, style: { bgcolor: combineRgb(34, 197, 94) } }],
		)

	// ---- QMapper 2026.12 ----
	button(
		'playlist_playpause',
		'Playlist',
		'Play / pause toggle',
		{ text: '⏯ PLAY\\nPAUSE', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'playlist_playpause' }],
		[{ feedbackId: 'playlist_playing', options: {}, style: { bgcolor: combineRgb(34, 197, 94), color: BLACK } }],
	)
	button(
		'blackout_fade',
		'Output',
		'Blackout with a 2 s fade (pulsing)',
		{ text: '⬛ FADE\\nBLACK', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'blackout', options: { state: 'toggle', transition: 'fade', fadeMs: 2000 } }],
		[{ feedbackId: 'blackout_pulse', options: {} }],
	)
	button(
		'blackout_cut',
		'Output',
		'Blackout with a cut (pulsing)',
		{ text: '⬛ CUT\\nBLACK', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'blackout', options: { state: 'toggle', transition: 'cut', fadeMs: 0 } }],
		[{ feedbackId: 'blackout_pulse', options: {} }],
	)
	button('volume_down', 'Audio', 'Volume −5 %', { text: '🔉 −', size: '18', color: WHITE, bgcolor: PANEL }, [
		{ actionId: 'volume_adjust', options: { step: -5 } },
	])
	button('volume_up', 'Audio', 'Volume +5 %', { text: '🔊 +', size: '18', color: WHITE, bgcolor: PANEL }, [
		{ actionId: 'volume_adjust', options: { step: 5 } },
	])
	button(
		'volume_mute',
		'Audio',
		'Mute / unmute + level',
		{ text: `🔇\\n${variable('volume_level')}%`, size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'volume_mute', options: { state: 'toggle' } }],
		[
			{
				feedbackId: 'volume_muted',
				options: {},
				style: { bgcolor: combineRgb(220, 38, 38), color: WHITE },
			},
		],
	)
	button(
		'hotspot',
		'Network',
		'Local Wi-Fi hotspot (toggle + name)',
		{ text: `Wi-Fi\\n${variable('hotspot_ssid')}`, size: '7', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'hotspot', options: { state: 'toggle' } }],
		[
			{
				feedbackId: 'hotspot_state',
				options: { state: 'active' },
				style: { bgcolor: combineRgb(34, 197, 94), color: BLACK },
			},
			{
				feedbackId: 'hotspot_state',
				options: { state: 'starting' },
				style: { bgcolor: combineRgb(245, 158, 11), color: BLACK },
			},
			{
				feedbackId: 'hotspot_state',
				options: { state: 'error' },
				style: { bgcolor: combineRgb(220, 38, 38), color: WHITE },
			},
		],
	)
	button(
		'auto_black_readout',
		'Interfaces',
		'Auto black countdown',
		{ text: `AUTO BLACK\\n${variable('auto_black_remaining')}`, size: '14', color: WHITE, bgcolor: PANEL },
		[],
		[{ feedbackId: 'auto_black_enabled', options: {}, style: { bgcolor: combineRgb(245, 158, 11), color: BLACK } }],
	)
	// ---- Projector, transitions, monitoring, distribution, DMX and schedule (QMapper 2026.12) ----
	const RED = combineRgb(220, 38, 38)
	const AMBER = combineRgb(245, 158, 11)
	const GREEN = combineRgb(34, 197, 94)
	button(
		'projector_rest',
		'Projector',
		'Rest: black and light source at its minimum (toggle)',
		{ text: 'REST', size: '18', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'projector_rest', options: { state: 'toggle' } }],
		[{ feedbackId: 'projector_rest', options: {}, style: { bgcolor: AMBER, color: BLACK } }],
	)
	for (const [level, caption] of [
		['eco', 'ECO'],
		['normal', 'NORMAL'],
		['high', 'HIGH'],
		['max', 'MAX'],
	] as const)
		button(
			`projector_lamp_${level}`,
			'Projector',
			`Light source power: ${caption.toLowerCase()}`,
			{ text: `LIGHT\\n${caption}`, size: '14', color: WHITE, bgcolor: PANEL },
			[{ actionId: 'projector_lamp', options: { level } }],
			[{ feedbackId: 'projector_lamp', options: { level }, style: { bgcolor: GREEN, color: BLACK } }],
		)
	for (const [target, mode, caption, name] of [
		['next', 'fade', '⏭ NEXT\\nFADE', 'Next media with a 1 s crossfade'],
		['previous', 'fade', '⏮ PREV\\nFADE', 'Previous media with a 1 s crossfade'],
		['next', 'black', '⏭ NEXT\\nVIA BLACK', 'Next media through black (1 s)'],
		['next', 'cut', '⏭ NEXT\\nCUT', 'Next media with a cut'],
	] as const)
		button(
			`transition_${target}_${mode}`,
			'Playlist',
			name,
			{ text: caption, size: '14', color: WHITE, bgcolor: PANEL },
			[{ actionId: 'playlist_transition', options: { target, index: 0, mode, durationMs: 1000 } }],
		)
	button(
		'watchdog_status',
		'Monitoring',
		'Devices offline or frozen',
		{ text: `ALERTS\\n${variable('watchdog_issue_count')}`, size: '14', color: WHITE, bgcolor: PANEL },
		[],
		[{ feedbackId: 'watchdog_problem', options: { scope: 'any' }, style: { bgcolor: RED, color: WHITE } }],
	)
	button(
		'watchdog_clear',
		'Monitoring',
		'Clear recent alerts',
		{ text: 'CLEAR\\nALERTS', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'watchdog_clear' }],
	)
	// One tally per monitored Slave or fleet device, capped like the interface presets.
	for (const device of (self.watchdog?.devices ?? []).slice(0, 100)) {
		if (typeof device?.key !== 'string' || !device.key) continue
		const label = String(device.label || device.key)
		button(
			`watchdog_device_${device.key.replace(/[^a-z0-9]+/gi, '_')}`,
			'Monitoring',
			`${label}: state`,
			{ text: label.slice(0, 24), size: '14', color: WHITE, bgcolor: PANEL },
			[],
			[
				{
					feedbackId: 'watchdog_device',
					options: { device: device.key, health: 'ok' },
					style: { bgcolor: GREEN, color: BLACK },
				},
				{
					feedbackId: 'watchdog_device',
					options: { device: device.key, health: 'frozen' },
					style: { bgcolor: AMBER, color: BLACK },
				},
				{
					feedbackId: 'watchdog_device',
					options: { device: device.key, health: 'offline' },
					style: { bgcolor: RED, color: WHITE },
				},
			],
		)
	}
	button(
		'distribution_start',
		'Distribution',
		'Copy the playlist media and playlist to every Slave and fleet device',
		{ text: `DISTRIBUTE\\n${variable('distribution_progress')}%`, size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'distribution', options: { mode: 'start', target: 'all', alignPlaylist: true } }],
		[
			{ feedbackId: 'distribution_state', options: { state: 'running' }, style: { bgcolor: AMBER, color: BLACK } },
			{ feedbackId: 'distribution_state', options: { state: 'done' }, style: { bgcolor: GREEN, color: BLACK } },
			{ feedbackId: 'distribution_state', options: { state: 'failed' }, style: { bgcolor: RED, color: WHITE } },
		],
	)
	button(
		'distribution_cancel',
		'Distribution',
		'Cancel the media distribution',
		{ text: 'CANCEL\\nCOPY', size: '14', color: WHITE, bgcolor: PANEL },
		[{ actionId: 'distribution', options: { mode: 'cancel', target: 'all', alignPlaylist: true } }],
	)
	button(
		'dmx_signal',
		'DMX',
		'DMX input signal and frame rate',
		{ text: `DMX\\n${variable('dmx_fps')} fps`, size: '14', color: WHITE, bgcolor: PANEL },
		[],
		[
			{ feedbackId: 'dmx_signal', options: { signal: 'ok' }, style: { bgcolor: GREEN, color: BLACK } },
			{ feedbackId: 'dmx_signal', options: { signal: 'none' }, style: { bgcolor: AMBER, color: BLACK } },
			{ feedbackId: 'dmx_signal', options: { signal: 'lost' }, style: { bgcolor: RED, color: WHITE } },
		],
	)
	button(
		'schedule_sun',
		'Schedule',
		'Sunrise and sunset today',
		{ text: `☀ ${variable('sunrise')}\\n☾ ${variable('sunset')}`, size: '14', color: WHITE, bgcolor: PANEL },
		[],
	)
	button(
		'schedule_mode',
		'Schedule',
		'Schedule mode now and next change',
		{
			text: `${variable('schedule_mode')}\\n→ ${variable('schedule_next_change')}`,
			size: '14',
			color: WHITE,
			bgcolor: PANEL,
		},
		[],
		[{ feedbackId: 'schedule_mode', options: { mode: 'rest' }, style: { bgcolor: AMBER, color: BLACK } }],
	)

	// One preset per interface element, capped so large interfaces do not flood the preset list.
	for (const { ref, page, element, label } of operableElements(self).slice(0, 200)) {
		const caption = (element.label || element.text || element.cmd || element.bind || element.type).slice(0, 24)
		const presetId = `interface_${ref.replace(/[^a-z0-9]+/gi, '_')}`
		const base = { element: ref, elementId: '', level: 50 }
		const style = { size: '14' as const, color: WHITE, bgcolor: PANEL }
		const category = `Interface: ${page.name || page.id}`
		if (element.type === 'toggle') {
			button(`${presetId}_on`, category, `${label} · on`, { ...style, text: `${caption}\\nON` }, [
				{ actionId: 'interface_element', options: { ...base, mode: 'on' } },
			])
			button(`${presetId}_off`, category, `${label} · off`, { ...style, text: `${caption}\\nOFF` }, [
				{ actionId: 'interface_element', options: { ...base, mode: 'off' } },
			])
		} else if (element.type === 'slider') {
			for (const level of [0, 50, 100])
				button(
					`${presetId}_${level}`,
					category,
					`${label} · ${level} %`,
					{ ...style, text: `${caption}\\n${level}%` },
					[{ actionId: 'interface_element', options: { ...base, mode: 'level', level } }],
				)
		} else {
			button(presetId, category, label, { ...style, text: caption }, [
				{ actionId: 'interface_element', options: { ...base, mode: 'press' } },
			])
		}
	}
	self.setPresetDefinitions(presets)
}
