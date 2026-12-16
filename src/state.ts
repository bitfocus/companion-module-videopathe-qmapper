// Mirrors QMapper's aggregated /api/status response (+ /api/blackout, /api/language).

export interface QMapperCurrent {
	currentIndex?: number
	filename?: string
	enabledIndex?: number
	enabledCount?: number
	sourceMode?: string
}

export interface QMapperPlaylist {
	isPlaying?: boolean
	currentPosition?: number
	duration?: number
	shuffleMode?: boolean
	current?: QMapperCurrent
}

export interface QMapperWarp {
	gridVisible?: boolean
	testPattern?: TestPattern
	color?: Record<string, number>
}

export interface WarpLayer {
	id?: string
	type?: string // 'main' | 'shape' | 'image'
	name?: string
	visible?: boolean
	sourceId?: string | null
	gridOnOutput?: boolean
	gridColor?: string
	surfaceColor?: Record<string, number>
	[key: string]: unknown
}

export function mainLayer(layers: WarpLayer[] | undefined): WarpLayer | undefined {
	return (layers ?? []).find((layer) => String(layer.type ?? '').toLowerCase() === 'main')
}

// Non-main layers that have a usable name (the ones worth listing per-layer).
export function namedLayers(layers: WarpLayer[] | undefined): WarpLayer[] {
	return (layers ?? []).filter((layer) => {
		const type = String(layer.type ?? '').toLowerCase()
		return type !== 'main' && !!String(layer.name ?? '').trim()
	})
}

export function findLayerByName(layers: WarpLayer[] | undefined, name: string): WarpLayer | undefined {
	const target = String(name ?? '')
		.trim()
		.toLowerCase()
	return (layers ?? []).find(
		(layer) =>
			String(layer.name ?? '')
				.trim()
				.toLowerCase() === target,
	)
}

export interface QMapperControl {
	deviceName?: string
	syncMode?: number
	apiPort?: number
	enableMqtt?: boolean
	mqtt?: { state?: string; connected?: boolean; lastError?: string }
	mqttBroker?: string
}

export interface QMapperSystem {
	deviceModel?: string
	androidVersion?: string
	displayResolution?: string
	refreshRate?: number
	cpuUsage?: number
	ramUsed?: number
	ramTotal?: number
	cpuTemperature?: number
	fps?: number
	uptime?: string | number
	ipAddress?: string
	appVersion?: string
	loadedMedia?: number
	activeLayers?: number
	connectionType?: string
}

export interface QMapperStatus {
	status?: string
	timestamp?: string
	playlist?: QMapperPlaylist
	warp?: QMapperWarp
	control?: QMapperControl
	system?: QMapperSystem
}

export function safeNumber(value: unknown, fallback = 0): number {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : fallback
}

export function clampNumber(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value))
}

export function formatDuration(ms: number): string {
	const totalSeconds = Math.max(0, Math.floor(safeNumber(ms) / 1000))
	const hours = Math.floor(totalSeconds / 3600)
	const minutes = Math.floor((totalSeconds % 3600) / 60)
	const seconds = totalSeconds % 60
	const pad = (value: number): string => String(value).padStart(2, '0')
	return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}

export function progressRatio(status: QMapperStatus | undefined): number {
	const duration = safeNumber(status?.playlist?.duration)
	if (duration <= 0) return 0
	return clampNumber(safeNumber(status?.playlist?.currentPosition) / duration, 0, 1)
}

export function remainingMs(status: QMapperStatus | undefined): number {
	const duration = safeNumber(status?.playlist?.duration)
	const position = safeNumber(status?.playlist?.currentPosition)
	return Math.max(0, duration - position)
}

// resolveSourceMode values from QMapper, normalised to short labels.
const SOURCE_MODE_LABELS: Record<string, string> = {
	playlist: 'Playlist',
	'ndi-input': 'NDI',
	'omt-input': 'OMT',
	'srt-input': 'SRT',
	'rtsp-input': 'RTSP',
	'webrtc-input': 'WebRTC',
	'usb-input': 'USB',
	'hdmi-input': 'HDMI',
}

export function sourceModeLabel(mode: string | undefined): string {
	const key = String(mode ?? '').toLowerCase()
	return SOURCE_MODE_LABELS[key] ?? (key || 'Playlist')
}

// The source-switch action normalises everything down to these four targets.
export function sourceModeGroup(mode: string | undefined): string {
	const key = String(mode ?? '').toLowerCase()
	if (key.startsWith('ndi')) return 'ndi'
	if (key.startsWith('omt')) return 'omt'
	if (key.startsWith('srt')) return 'srt'
	if (key.startsWith('playlist')) return 'playlist'
	return key.replace('-input', '')
}

export function syncModeLabel(mode: number | undefined): string {
	switch (safeNumber(mode, 0)) {
		case 1:
			return 'Master'
		case 2:
			return 'Slave'
		default:
			return 'Off'
	}
}

export interface TestPattern {
	enabled?: boolean
	pattern?: string
	color?: string
	level?: number
	spacing?: number
	direction?: string
	guides?: boolean
	isolate?: boolean
}
export interface PlaylistLibrary {
	playlists?: { id: string; name: string; count?: number }[]
	activeId?: string | null
	lastError?: string
	modified?: boolean
	canUndo?: boolean
}
export interface SecondarySource {
	id: string
	name: string
	state?: string
	index?: number
	count?: number
	item?: string
	lastError?: string
	playlist?: { kind: string; id?: string }
}
export interface SourceBenchmark {
	running?: boolean
	phase?: string
	progress?: number
	request?: { playlist?: { kind: string; id?: string }; startIndex?: number }
	result?: { verdict?: string }
}
export interface SourcesState {
	sources?: SecondarySource[]
	max?: number
	benchmark?: SourceBenchmark
}
export interface ShowState {
	config?: { scenes?: { id: string; name: string }[]; cues?: { id: string; sceneId: string; enabled?: boolean }[] }
	status?: {
		busy?: boolean
		activeScene?: string | null
		currentCue?: string | null
		armedCue?: string | null
		fallbackActive?: boolean
		lastError?: string
	}
}
// ---- QMapper 2026.12: device volume, local hotspot and control interfaces ----
export interface VolumeState {
	level?: number
	muted?: boolean
}
export interface HotspotState {
	supported?: boolean
	enabled?: boolean
	active?: boolean
	starting?: boolean
	ssid?: string | null
	password?: string | null
	error?: string | null
	ip?: string | null
}
export interface InterfaceElement {
	id: string
	/** button, toggle, slider, transport, nowplaying, title, text, spacer */
	type: string
	label?: string
	cmd?: string
	value?: string
	bind?: string
	target?: string
	text?: string
}
export interface InterfacePage {
	id: string
	name: string
	title?: string
	widgets?: InterfaceElement[]
}
export interface InterfacesState {
	config?: { panels?: InterfacePage[]; defaultId?: string }
	access?: Record<string, unknown> & { autoBlackMinutes?: number }
	status?: {
		panelUrl?: string
		idle?: { minutes?: number; idleSeconds?: number; done?: boolean; remainingSeconds?: number | null }
	}
}
/** Interface elements Companion can operate (the others only display information). */
/** /api/panel/state-local: this device as the control interfaces see it (QMapper 2026.12). */
export interface DeviceState {
	/** Projector rest: black, light source at its minimum, playback continuing underneath. */
	rest?: boolean
	/** Light source power, 0 (eco) to 3 (maximum); null when the projector cannot be driven. */
	lamp?: number | null
	watchdog?: { frozen?: boolean; level?: number; guard?: boolean }
}
export interface WatchdogDevice {
	key?: string
	label?: string
	/** ok, offline, frozen or unknown */
	health?: string
	forMs?: number | null
}
export interface WatchdogEvent {
	/** Wall-clock time in ms. */
	at?: number
	device?: string
	key?: string
	/** offline, online, frozen, recovered or remedy */
	kind?: string
	remedy?: string | null
}
/** /api/watchdog: frozen-picture guard of this device and monitoring of its Slaves and fleet. */
export interface WatchdogState {
	local?: { frozen?: boolean; level?: number; guard?: boolean }
	devices?: WatchdogDevice[]
	/** e.g. "Hall projector: offline" */
	issues?: string[]
	/** Most recent first. */
	history?: WatchdogEvent[]
}
export interface DistributionTarget {
	key?: string
	label?: string
	/** waiting, checking, sending, playlist, verifying, done, failed or cancelled */
	state?: string
	error?: string | null
	bytesTotal?: number
	bytesDone?: number
}
export interface DistributionJob {
	/** preparing, hashing, sending, done, failed or cancelled */
	phase?: string
	error?: string | null
	running?: boolean
	align?: boolean
	current?: string | null
	targets?: DistributionTarget[]
}
/** /api/distribute: copy of this device's playlist media to its Slaves and fleet devices. */
export interface DistributionState {
	candidates?: { key?: string; label?: string; kind?: string }[]
	media?: { entries?: number; files?: number; bytes?: number; missing?: number }
	job?: DistributionJob | null
}
/** /api/dmx: Art-Net / sACN input from a lighting console. */
export interface DmxState {
	config?: { enabled?: boolean; protocol?: string; universe?: number; address?: number }
	status?: {
		listening?: boolean
		/** none, ok or lost */
		signal?: string
		source?: string | null
		fps?: number
		lastAction?: string | null
		error?: string | null
	}
}
/** /api/schedule: weekly show schedule, including slots tied to sunrise and sunset. */
export interface ScheduleState {
	status?: {
		/** Device local time, ISO (e.g. 2026-12-10T18:05:00). */
		now?: string
		enabled?: boolean
		/** none, play, black, standby or rest */
		mode?: string
		rest?: boolean
		restBySchedule?: boolean
		sun?: { sunrise?: string | null; sunset?: string | null; polar?: string | null } | null
		next?: { at?: string; mode?: string } | null
	}
}

export const OPERABLE_ELEMENTS = ['button', 'toggle', 'slider', 'transport']

export const TEST_PATTERN_CHOICES = [
	'alignment',
	'focus',
	'softedge',
	'solid',
	'gradient',
	'radial',
	'checkerboard',
	'colorbars',
	'grayscale',
	'nearblack',
	'nearwhite',
	'convergence',
	'uniformity',
	'framing',
	'orientation',
].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }))
export const isObject = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === 'object' && !Array.isArray(value)
export const videoSurface = (layer: WarpLayer): boolean => layer.type === 'main' || layer.type === 'clone'
