// QMapper 2026.12 show operations: projector rest and light source, media changes with a chosen
// transition, monitoring (frozen picture, offline devices), media distribution to Slaves and fleet
// devices, DMX input and the show schedule. Older QMapper versions answer 404 to these reads: the
// matching feedbacks then stay false and the variables empty, and every other control keeps working.
import {
	combineRgb,
	type CompanionActionDefinitions,
	type CompanionFeedbackDefinitions,
	type DropdownChoice,
} from '@companion-module/base'
import { HttpStatusError } from './api.js'
import { STATE_CHOICES } from './choices.js'
import { numeric, text } from './features.js'
import type { ModuleInstance } from './main.js'
import {
	isObject,
	safeNumber,
	type DeviceState,
	type DistributionJob,
	type DistributionState,
	type DmxState,
	type ScheduleState,
	type WatchdogDevice,
	type WatchdogState,
} from './state.js'

export const LAMP_CHOICES: DropdownChoice[] = [
	{ id: 'eco', label: 'Eco (minimum)' },
	{ id: 'normal', label: 'Normal' },
	{ id: 'high', label: 'High' },
	{ id: 'max', label: 'Maximum' },
]
/** Light source positions as QMapper numbers them, 0 (eco) to 3 (maximum). */
const LAMP_KEYS = ['eco', 'normal', 'high', 'max']

const TRANSITION_TARGETS: DropdownChoice[] = [
	{ id: 'next', label: 'Next media' },
	{ id: 'previous', label: 'Previous media' },
	{ id: 'index', label: 'Media at an index' },
]
const TRANSITION_CHOICES: DropdownChoice[] = [
	{ id: 'fade', label: 'Crossfade' },
	{ id: 'black', label: 'Fade through black' },
	{ id: 'cut', label: 'Cut' },
]
const HEALTH_CHOICES: DropdownChoice[] = [
	{ id: 'offline', label: 'Offline' },
	{ id: 'frozen', label: 'Frozen picture' },
	{ id: 'ok', label: 'OK' },
]
const DISTRIBUTION_STATES: DropdownChoice[] = [
	{ id: 'running', label: 'Running' },
	{ id: 'done', label: 'Finished, every copy checked' },
	{ id: 'failed', label: 'Finished with errors' },
	{ id: 'cancelled', label: 'Cancelled' },
]
const DMX_SIGNALS: DropdownChoice[] = [
	{ id: 'ok', label: 'Receiving' },
	{ id: 'lost', label: 'Signal lost' },
	{ id: 'none', label: 'Waiting for a console' },
	{ id: 'off', label: 'DMX input off' },
]
const SCHEDULE_MODES: DropdownChoice[] = [
	{ id: 'play', label: 'Play' },
	{ id: 'black', label: 'Black' },
	{ id: 'standby', label: 'Standby' },
	{ id: 'rest', label: 'Rest' },
	{ id: 'none', label: 'No slot now' },
	{ id: 'off', label: 'Schedule off' },
]

/** QMapper's distribution error codes, as the operator should read them. */
const DISTRIBUTION_ERRORS: Record<string, string> = {
	dist_no_space: 'not enough free space',
	dist_checksum: 'a copy did not match the original',
	dist_verify_failed: 'files differ after the copy',
	dist_missing_file: 'a playlist file is missing on this device',
	dist_invalid_playlist: 'the playlist could not be copied',
	dist_cancelled: 'cancelled',
	auth_required: 'the device has a different admin PIN',
	incompatible: 'the device runs an older QMapper',
	offline: 'unreachable',
}

/** Light source power as eco, normal, high or max; blank when the projector cannot be driven. */
export function lampKey(device: DeviceState | undefined): string {
	const position = device?.lamp
	return typeof position === 'number' && Number.isInteger(position) ? (LAMP_KEYS[position] ?? '') : ''
}

/** HH:MM from an ISO time or date-time, blank otherwise. */
export function clockTime(value: unknown): string {
	const match = typeof value === 'string' ? /(\d{2}):(\d{2})/.exec(value) : null
	return match ? `${match[1]}:${match[2]}` : ''
}

function watchedDevices(watchdog: WatchdogState | undefined): WatchdogDevice[] {
	return (Array.isArray(watchdog?.devices) ? watchdog.devices : []).filter(
		(device) => isObject(device) && typeof device.key === 'string' && !!device.key,
	)
}

/** This device's picture guard: ok, frozen or off; blank when QMapper does not report it. */
export function watchdogLocal(self: ModuleInstance): string {
	const local = isObject(self.watchdog?.local) ? self.watchdog.local : self.device?.watchdog
	if (!isObject(local)) return ''
	if (local.frozen === true) return 'frozen'
	return local.guard === false ? 'off' : 'ok'
}

/** Slaves and fleet devices that are offline or show a frozen picture. */
export function watchdogTroubled(self: ModuleInstance): WatchdogDevice[] {
	return watchedDevices(self.watchdog).filter((device) => device.health === 'offline' || device.health === 'frozen')
}

function watchdogLastAlert(watchdog: WatchdogState | undefined): string {
	const last = Array.isArray(watchdog?.history) ? watchdog.history.find(isObject) : undefined
	if (!last) return ''
	const at = safeNumber(last.at)
	const time = at > 0 ? new Date(at).toTimeString().slice(0, 5) : ''
	return [time, text(last.device), text(last.kind)].filter(Boolean).join(' ')
}

/** running, done, failed or cancelled; blank before the first distribution. */
export function distributionResult(job: DistributionJob | null | undefined): string {
	if (!isObject(job)) return ''
	if (job.running === true) return 'running'
	if (job.phase === 'cancelled') return 'cancelled'
	const targets = Array.isArray(job.targets) ? job.targets : []
	if (job.phase === 'failed' || targets.some((target) => target.state !== 'done')) return 'failed'
	return 'done'
}

/** Share of the chosen devices already handled, each counted by the bytes copied to it (0–100). */
export function distributionProgress(job: DistributionJob | null | undefined): number {
	const targets = isObject(job) && Array.isArray(job.targets) ? job.targets.filter(isObject) : []
	if (!targets.length) return 0
	const share = targets.reduce((sum, target) => {
		if (target.state === 'done' || target.state === 'failed' || target.state === 'cancelled') return sum + 1
		const total = safeNumber(target.bytesTotal)
		return total > 0 ? sum + Math.min(1, safeNumber(target.bytesDone) / total) : sum
	}, 0)
	return Math.round((100 * share) / targets.length)
}

function distributionErrors(job: DistributionJob | null | undefined): string {
	if (!isObject(job)) return ''
	const reason = (code: unknown): string => DISTRIBUTION_ERRORS[text(code)] ?? text(code)
	const failed = (Array.isArray(job.targets) ? job.targets : [])
		.filter((target) => isObject(target) && target.state === 'failed')
		.map((target) => `${text(target.label) || text(target.key)}: ${reason(target.error) || 'failed'}`)
	if (!failed.length && job.phase === 'failed') failed.push(reason(job.error) || 'failed')
	return failed.join('; ')
}

function byteSize(bytes: number): string {
	if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
	if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`
	return `${Math.round(bytes / 1e3)} kB`
}

/** DMX input: ok, lost, none (waiting for a console) or off; blank when QMapper does not report it. */
export function dmxSignal(dmx: DmxState | undefined): string {
	if (!dmx) return ''
	if (dmx.config?.enabled !== true) return 'off'
	return text(dmx.status?.signal) || 'none'
}

/** Schedule mode now: play, black, standby, rest, none or off; blank when QMapper does not report it. */
export function scheduleMode(schedule: ScheduleState | undefined): string {
	const status = schedule?.status
	if (!isObject(status)) return ''
	if (status.enabled === false) return 'off'
	return text(status.mode) || 'none'
}

/** HH:MM of the next schedule change, with its date when it is not today. */
function scheduleNextChange(schedule: ScheduleState | undefined): string {
	const at = text(schedule?.status?.next?.at)
	if (!at) return ''
	const day = at.slice(0, 10)
	const today = text(schedule?.status?.now).slice(0, 10)
	return day && today && day !== today ? `${day} ${clockTime(at)}` : clockTime(at)
}

export function addOperationActions(self: ModuleInstance, actions: CompanionActionDefinitions): void {
	const candidates = (Array.isArray(self.distribution?.candidates) ? self.distribution.candidates : []).filter(
		(candidate) => isObject(candidate) && typeof candidate.key === 'string' && !!candidate.key,
	)
	const deviceChoices: DropdownChoice[] = [
		{ id: 'all', label: 'All Slaves and fleet devices' },
		{ id: 'slaves', label: 'Slaves only' },
		{ id: 'fleet', label: 'Fleet devices only' },
		...candidates.map((candidate) => ({
			id: String(candidate.key),
			label: `${candidate.label || candidate.key} (${candidate.kind === 'slave' ? 'Slave' : 'fleet'})`,
		})),
	]

	const additions: CompanionActionDefinitions = {
		projector_rest: {
			name: 'Projector: Rest (black, light source at its minimum)',
			description:
				'Playback continues underneath, and the device stays reachable. Leaving rest brings back the picture and the light source power. Applies to this device only.',
			options: [{ id: 'state', type: 'dropdown', label: 'Rest', default: 'toggle', choices: STATE_CHOICES }],
			callback: async (event) => {
				const state = text(event.options.state)
				await self.postCmd('/api/panel/exec', {
					command: 'rest',
					...(state === 'on' || state === 'off' ? { value: state } : {}),
				})
			},
		},
		projector_lamp: {
			name: 'Projector: Light source power',
			options: [{ id: 'level', type: 'dropdown', label: 'Power', default: 'eco', choices: LAMP_CHOICES }],
			callback: async (event) => {
				const level = text(event.options.level)
				if (!LAMP_KEYS.includes(level)) throw new Error('Select a power level')
				await self.postCmd('/api/panel/exec', { command: 'lamp', value: level })
			},
		},
		playlist_transition: {
			name: 'Playlist: Change media with a transition',
			description: 'Overrides the transition set for the media, for this change only. Slaves follow.',
			options: [
				{ id: 'target', type: 'dropdown', label: 'Media', default: 'next', choices: TRANSITION_TARGETS },
				{
					id: 'index',
					type: 'number',
					label: 'Index (0-based)',
					default: 0,
					min: 0,
					max: 9999,
					isVisibleExpression: "$(options:target) == 'index'",
				},
				{ id: 'mode', type: 'dropdown', label: 'Transition', default: 'fade', choices: TRANSITION_CHOICES },
				{
					id: 'durationMs',
					type: 'number',
					label: 'Duration (ms)',
					default: 1000,
					min: 50,
					max: 30000,
					isVisibleExpression: "$(options:mode) != 'cut'",
				},
			],
			callback: async (event) => {
				const target = text(event.options.target)
				if (!TRANSITION_TARGETS.some((choice) => choice.id === target)) throw new Error('Select the media')
				const mode = text(event.options.mode)
				if (!TRANSITION_CHOICES.some((choice) => choice.id === mode)) throw new Error('Select a transition')
				await self.postCmd('/api/playlist/transition', {
					target: target === 'index' ? Math.round(numeric(event.options.index, 0, 9999)) : target,
					mode,
					durationMs: mode === 'cut' ? 0 : Math.round(numeric(event.options.durationMs, 50, 30000)),
				})
			},
		},
		watchdog_clear: {
			name: 'Monitoring: Clear recent alerts',
			options: [],
			callback: async () => self.postCmd('/api/watchdog/clear'),
		},
		distribution: {
			name: 'Media distribution: Copy the playlist media to other devices, or cancel',
			description:
				'Sends only missing or different files, then checks each copy (size and SHA-256). Nothing is deleted on the other devices. Playback may slow down on them during the copy.',
			options: [
				{
					id: 'mode',
					type: 'dropdown',
					label: 'Action',
					default: 'start',
					choices: [
						{ id: 'start', label: 'Start' },
						{ id: 'cancel', label: 'Cancel the running distribution' },
					],
				},
				{
					id: 'target',
					type: 'dropdown',
					label: 'Devices',
					default: 'all',
					choices: deviceChoices,
					isVisibleExpression: "$(options:mode) == 'start'",
				},
				{
					id: 'alignPlaylist',
					type: 'checkbox',
					label: 'Also copy the playlist (order, names, per-media settings), replacing the playlist of each device',
					default: true,
					isVisibleExpression: "$(options:mode) == 'start'",
				},
			],
			callback: async (event) => {
				if (text(event.options.mode) === 'cancel') {
					await self.postCmd('/api/distribute/cancel', undefined, 'POST', { slow: true })
					return
				}
				// Read the devices now: Slaves and fleet devices may have changed since the last poll.
				const state = await self.read<DistributionState>('/api/distribute')
				const scope = text(event.options.target)
				const keys = (isObject(state) && Array.isArray(state.candidates) ? state.candidates : [])
					.filter((candidate) => isObject(candidate) && typeof candidate.key === 'string' && !!candidate.key)
					.filter(
						(candidate) =>
							scope === 'all' ||
							candidate.key === scope ||
							(scope === 'slaves' && candidate.kind === 'slave') ||
							(scope === 'fleet' && candidate.kind === 'fleet'),
					)
					.map((candidate) => String(candidate.key))
				if (!keys.length)
					throw new Error(
						['all', 'slaves', 'fleet'].includes(scope)
							? 'This QMapper has no matching Slave or fleet device to send to'
							: 'This device is no longer a Slave or fleet device of this QMapper',
					)
				try {
					await self.postCmd(
						'/api/distribute/start',
						{ targets: keys, alignPlaylist: event.options.alignPlaylist !== false },
						'POST',
						{ slow: true },
					)
				} catch (error) {
					if (error instanceof HttpStatusError && error.code === 'dist_busy')
						throw new Error('A media distribution is already running')
					throw error
				}
			},
		},
	}
	Object.assign(actions, additions)
}

export function addOperationFeedbacks(self: ModuleInstance, feedbacks: CompanionFeedbackDefinitions): void {
	const red = { bgcolor: combineRgb(220, 38, 38), color: combineRgb(255, 255, 255) }
	const amber = { bgcolor: combineRgb(245, 158, 11), color: combineRgb(0, 0, 0) }
	const green = { bgcolor: combineRgb(34, 197, 94), color: combineRgb(0, 0, 0) }
	const deviceChoices: DropdownChoice[] = [
		{ id: '', label: 'Select a device' },
		...watchedDevices(self.watchdog).map((device) => ({
			id: String(device.key),
			label: String(device.label || device.key),
		})),
	]

	const additions: CompanionFeedbackDefinitions = {
		projector_rest: {
			name: 'Projector: Rest is active',
			type: 'boolean',
			defaultStyle: amber,
			options: [],
			callback: () => self.isConnected && self.device?.rest === true,
		},
		projector_lamp: {
			name: 'Projector: Light source power matches',
			type: 'boolean',
			defaultStyle: green,
			options: [{ id: 'level', type: 'dropdown', label: 'Power', default: 'eco', choices: LAMP_CHOICES }],
			callback: (event) => self.isConnected && lampKey(self.device) === String(event.options.level),
		},
		watchdog_problem: {
			name: 'Monitoring: A device needs attention',
			type: 'boolean',
			defaultStyle: red,
			options: [
				{
					id: 'scope',
					type: 'dropdown',
					label: 'Devices',
					default: 'any',
					choices: [
						{ id: 'any', label: 'This device or a monitored device' },
						{ id: 'local', label: 'This device: frozen picture' },
						{ id: 'devices', label: 'Slaves and fleet devices: offline or frozen' },
					],
				},
			],
			callback: (event) => {
				if (!self.isConnected) return false
				const local = watchdogLocal(self) === 'frozen'
				const devices = watchdogTroubled(self).length > 0
				const scope = String(event.options.scope)
				return scope === 'local' ? local : scope === 'devices' ? devices : local || devices
			},
		},
		watchdog_device: {
			name: 'Monitoring: Device state matches',
			type: 'boolean',
			defaultStyle: red,
			options: [
				{ id: 'device', type: 'dropdown', label: 'Device', default: '', choices: deviceChoices },
				{ id: 'health', type: 'dropdown', label: 'State', default: 'offline', choices: HEALTH_CHOICES },
			],
			callback: (event) =>
				self.isConnected &&
				watchedDevices(self.watchdog).some(
					(device) => device.key === String(event.options.device) && device.health === String(event.options.health),
				),
		},
		distribution_state: {
			name: 'Media distribution: State matches',
			type: 'boolean',
			defaultStyle: amber,
			options: [{ id: 'state', type: 'dropdown', label: 'State', default: 'running', choices: DISTRIBUTION_STATES }],
			callback: (event) =>
				self.isConnected && distributionResult(self.distribution?.job) === String(event.options.state),
		},
		dmx_signal: {
			name: 'DMX: Input signal matches',
			type: 'boolean',
			defaultStyle: green,
			options: [{ id: 'signal', type: 'dropdown', label: 'Signal', default: 'ok', choices: DMX_SIGNALS }],
			callback: (event) => self.isConnected && dmxSignal(self.dmx) === String(event.options.signal),
		},
		schedule_mode: {
			name: 'Schedule: Mode now matches',
			type: 'boolean',
			defaultStyle: green,
			options: [{ id: 'mode', type: 'dropdown', label: 'Mode', default: 'play', choices: SCHEDULE_MODES }],
			callback: (event) => self.isConnected && scheduleMode(self.schedule) === String(event.options.mode),
		},
	}
	Object.assign(feedbacks, additions)
}

/** Names shown in Companion for the variables below. */
export const OPERATION_VARIABLES: Record<string, string> = {
	projector_rest: 'Projector rest is active (true/false)',
	projector_rest_by_schedule: 'Projector rest was set by the schedule (true/false)',
	projector_lamp: 'Light source power (eco, normal, high, max)',
	watchdog_local: 'Picture guard of this device (ok, frozen, off)',
	watchdog_issue_count: 'Monitored devices offline or frozen',
	watchdog_issues: 'Monitored devices offline or frozen (list)',
	watchdog_last_alert: 'Last monitoring alert',
	distribution_state: 'Media distribution (running, done, failed, cancelled)',
	distribution_phase: 'Media distribution step',
	distribution_progress: 'Media distribution progress (%)',
	distribution_devices: 'Media distribution: devices finished',
	distribution_errors: 'Media distribution errors',
	distribution_media: 'Playlist media to distribute',
	dmx_signal: 'DMX input (ok, lost, none, off)',
	dmx_fps: 'DMX frames per second',
	dmx_last_action: 'Last DMX action',
	schedule_mode: 'Schedule mode now (play, black, standby, rest, none, off)',
	schedule_next_change: 'Next schedule change',
	schedule_next_mode: 'Schedule mode after the next change',
	sunrise: 'Sunrise today',
	sunset: 'Sunset today',
}

export function operationVariables(self: ModuleInstance): Record<string, string | number | boolean> {
	const job = self.distribution?.job
	const targets = isObject(job) && Array.isArray(job.targets) ? job.targets.filter(isObject) : []
	const media = self.distribution?.media
	const troubled = watchdogTroubled(self)
	const schedule = self.schedule?.status
	return {
		projector_rest: self.device?.rest === true,
		projector_rest_by_schedule: schedule?.restBySchedule === true,
		projector_lamp: lampKey(self.device),
		watchdog_local: watchdogLocal(self),
		watchdog_issue_count: troubled.length + (watchdogLocal(self) === 'frozen' ? 1 : 0),
		watchdog_issues: (Array.isArray(self.watchdog?.issues) ? self.watchdog.issues : [])
			.filter((issue) => typeof issue === 'string')
			.join('; '),
		watchdog_last_alert: watchdogLastAlert(self.watchdog),
		distribution_state: distributionResult(job),
		distribution_phase: isObject(job) ? text(job.phase) : '',
		distribution_progress: distributionProgress(job),
		distribution_devices: targets.length
			? `${targets.filter((target) => target.state === 'done').length}/${targets.length}`
			: '',
		distribution_errors: distributionErrors(job),
		distribution_media: isObject(media) ? `${safeNumber(media.files)} files, ${byteSize(safeNumber(media.bytes))}` : '',
		dmx_signal: dmxSignal(self.dmx),
		dmx_fps: Math.round(safeNumber(self.dmx?.status?.fps)),
		dmx_last_action: text(self.dmx?.status?.lastAction),
		schedule_mode: scheduleMode(self.schedule),
		schedule_next_change: scheduleNextChange(self.schedule),
		schedule_next_mode: text(schedule?.next?.mode),
		sunrise: clockTime(schedule?.sun?.sunrise),
		sunset: clockTime(schedule?.sun?.sunset),
	}
}
