// QMapper 2026.12 additions: device volume, control interfaces, auto black, local hotspot, OSC
// messages and the shared command vocabulary (the one MQTT and interface buttons use).
import {
	combineRgb,
	type CompanionActionDefinitions,
	type CompanionFeedbackDefinitions,
	type DropdownChoice,
} from '@companion-module/base'
import { COMPARISON_CHOICES, STATE_CHOICES } from './choices.js'
import { numeric, pick, text } from './features.js'
import type { ModuleInstance } from './main.js'
import {
	OPERABLE_ELEMENTS,
	clampNumber,
	formatDuration,
	isObject,
	safeNumber,
	type HotspotState,
	type InterfaceElement,
	type InterfacePage,
	type InterfacesState,
	type VolumeState,
} from './state.js'

/** Commands accepted by /api/panel/exec, with what their value means. */
export const COMMAND_CHOICES: DropdownChoice[] = [
	{ id: 'playpause', label: 'Play / pause' },
	{ id: 'play', label: 'Play' },
	{ id: 'resume', label: 'Resume' },
	{ id: 'pause', label: 'Pause' },
	{ id: 'stop', label: 'Stop' },
	{ id: 'next', label: 'Next (optional value: fade,ms or black,ms or cut)' },
	{ id: 'previous', label: 'Previous (optional value: fade,ms or black,ms or cut)' },
	{ id: 'playindex', label: 'Play media (value: index from 0[,fade|black|cut[,ms]])' },
	{ id: 'media', label: 'Play media by name (value: name, or number from 1)' },
	{ id: 'shuffle', label: 'Shuffle (value: on or off; blank toggles)' },
	{ id: 'scene', label: 'Recall scene (value: scene ID or name)' },
	{ id: 'go', label: 'GO (value: expected cue ID, optional)' },
	{ id: 'loadplaylist', label: 'Load saved playlist (value: ID or name)' },
	{ id: 'surface', label: 'Secondary source (value: name:play|pause|stop|next|previous|goto[:cue])' },
	{ id: 'blackout', label: 'Blackout (value: on|off|toggle[,fade|cut[,ms]])' },
	{ id: 'blackout_on', label: 'Blackout on' },
	{ id: 'blackout_off', label: 'Blackout off' },
	{ id: 'mainvisible', label: 'Main output visible (value: on or off; blank toggles)' },
	{ id: 'layervisible', label: 'Surface visible (value: name=on|off; name alone toggles)' },
	{ id: 'opacity', label: 'Surface opacity (value: main|name=0-100)' },
	{ id: 'testpattern', label: 'Test pattern (value: pattern name or off; blank toggles)' },
	{ id: 'testpattern_off', label: 'Test pattern off' },
	{ id: 'showgrid', label: 'Mapping grid (value: on or off; blank toggles)' },
	{ id: 'source', label: 'Switch source (value: playlist, ndi, omt, srt, rtsp, usb, hdmi)' },
	{ id: 'sourcecut', label: 'Switch source with a cut (value: source)' },
	{ id: 'sourcefade', label: 'Switch source with a fade (value: source[,ms])' },
	{ id: 'volume', label: 'Volume (value: 0-100)' },
	{ id: 'volume_up', label: 'Volume up (shows Android’s volume bar)' },
	{ id: 'volume_down', label: 'Volume down (shows Android’s volume bar)' },
	{ id: 'mute', label: 'Mute / unmute (shows Android’s volume bar)' },
	{ id: 'rest', label: 'Projector rest (value: on or off; blank toggles)' },
	{ id: 'lamp', label: 'Light source power (value: eco, normal, high, max or 0-3)' },
]

const ELEMENT_MODES: DropdownChoice[] = [
	{ id: 'press', label: 'Press (button action; play/pause for a playback block)' },
	{ id: 'on', label: 'Switch on' },
	{ id: 'off', label: 'Switch off' },
	{ id: 'level', label: 'Set slider level' },
	{ id: 'previous', label: 'Playback block: previous' },
	{ id: 'next', label: 'Playback block: next' },
	{ id: 'stop', label: 'Playback block: stop' },
]

const ELEMENT_KINDS: Record<string, string> = {
	button: 'button',
	toggle: 'switch',
	slider: 'slider',
	transport: 'playback',
}

export function interfacePages(self: ModuleInstance): InterfacePage[] {
	return (self.interfaces?.config?.panels || []).filter((page) => isObject(page) && !!page.id)
}

/** Elements Companion can operate, as `interface-id/element-id`. */
export function operableElements(
	self: ModuleInstance,
): { ref: string; page: InterfacePage; element: InterfaceElement; label: string }[] {
	return interfacePages(self).flatMap((page) =>
		(page.widgets || [])
			.filter((element) => isObject(element) && !!element.id && OPERABLE_ELEMENTS.includes(element.type))
			.map((element) => ({
				ref: `${page.id}/${element.id}`,
				page,
				element,
				label: `${page.name || page.id} › ${element.label || element.text || element.cmd || element.bind || element.type} (${ELEMENT_KINDS[element.type] ?? element.type})`,
			})),
	)
}

export function hotspotState(hotspot: HotspotState | undefined): string {
	if (!hotspot) return ''
	if (hotspot.supported === false) return 'unsupported'
	if (hotspot.active) return 'active'
	if (hotspot.starting) return 'starting'
	if (hotspot.error) return 'error'
	return 'off'
}

/** Seconds before auto black, extrapolated from the last interface sample; null when none is due. */
export function autoBlackRemaining(self: ModuleInstance): number | null {
	const idle = self.interfaces?.status?.idle
	if (!idle || idle.remainingSeconds === null || idle.remainingSeconds === undefined) return null
	const elapsed = Math.max(0, (Date.now() - self.interfacesSampledAt) / 1000)
	return Math.max(0, Math.round(safeNumber(idle.remainingSeconds) - elapsed))
}

export function addExtraActions(self: ModuleInstance, actions: CompanionActionDefinitions): void {
	const elements = operableElements(self)
	const elementChoices: DropdownChoice[] = [
		{ id: '', label: 'Select an interface element' },
		...elements.map(({ ref, label }) => ({ id: ref, label })),
	]

	const additions: CompanionActionDefinitions = {
		playlist_playpause: {
			name: 'Playlist: Play / pause toggle',
			options: [],
			callback: async () => self.postCmd('/api/panel/exec', { command: 'playpause' }),
		},
		command: {
			name: 'Advanced: Run a QMapper command (MQTT and interface vocabulary)',
			options: [
				{ id: 'command', type: 'dropdown', label: 'Command', default: 'playpause', choices: COMMAND_CHOICES },
				{ id: 'value', type: 'textinput', label: 'Value (see the command)', default: '', useVariables: true },
			],
			callback: async (event) => {
				const command = text(event.options.command)
				if (!COMMAND_CHOICES.some((choice) => choice.id === command)) throw new Error('Select a command')
				const value = text(event.options.value)
				await self.postCmd('/api/panel/exec', { command, ...(value ? { value } : {}) })
			},
		},

		// ---- Audio ----
		volume_set: {
			name: 'Audio: Set device volume',
			options: [{ id: 'level', type: 'number', label: 'Volume (%)', default: 50, min: 0, max: 100 }],
			callback: async (event) =>
				self.postCmd('/api/remote/volume', { level: Math.round(numeric(event.options.level, 0, 100)) }),
		},
		volume_adjust: {
			name: 'Audio: Raise or lower the volume by a step',
			options: [{ id: 'step', type: 'number', label: 'Step (%), negative lowers', default: 5, min: -100, max: 100 }],
			callback: async (event) => {
				const step = numeric(event.options.step, -100, 100)
				// Read the level first: another controller or the remote may have changed it.
				const current = await self.read<VolumeState>('/api/remote/volume')
				const level = clampNumber(Math.round(safeNumber(current?.level) + step), 0, 100)
				await self.postCmd('/api/remote/volume', { level })
			},
		},
		volume_mute: {
			name: 'Audio: Mute or unmute',
			options: [
				{
					id: 'state',
					type: 'dropdown',
					label: 'Sound',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle mute' },
						{ id: 'mute', label: 'Mute' },
						{ id: 'unmute', label: 'Unmute' },
					],
				},
			],
			callback: async (event) => {
				const state = text(event.options.state)
				if (state === 'mute' || state === 'unmute') {
					const current = await self.read<VolumeState>('/api/remote/volume')
					if ((current?.muted === true) === (state === 'mute')) return
				}
				await self.postCmd('/api/remote/key', { key: 'mute' })
			},
		},

		// ---- Control interfaces ----
		interface_element: {
			name: 'Interface: Operate an element (button, switch, slider, playback)',
			options: [
				{ id: 'element', type: 'dropdown', label: 'Element', default: '', choices: elementChoices },
				{
					id: 'elementId',
					type: 'textinput',
					label: 'Element ID override (interface-id/element-id)',
					default: '',
					useVariables: true,
				},
				{ id: 'mode', type: 'dropdown', label: 'Action', default: 'press', choices: ELEMENT_MODES },
				{
					id: 'level',
					type: 'number',
					label: 'Level (0-100)',
					default: 50,
					min: 0,
					max: 100,
					isVisibleExpression: "$(options:mode) == 'level'",
				},
			],
			callback: async (event) => {
				const ref = pick(event.options, 'element')
				const slash = ref.indexOf('/')
				const panel = slash > 0 ? ref.slice(0, slash) : ''
				const widget = slash > 0 ? ref.slice(slash + 1) : ''
				if (!panel || !widget) throw new Error('Select an interface element')
				const mode = text(event.options.mode)
				const known = elements.find((entry) => entry.ref === ref)?.element
				if (mode === 'press' && (known?.type === 'toggle' || known?.type === 'slider'))
					throw new Error(
						known.type === 'toggle' ? 'Choose Switch on or Switch off for a switch' : 'Choose Set slider level',
					)
				const body: Record<string, unknown> = { panel, widget }
				if (mode === 'press') body.part = 'playpause'
				else if (mode === 'on' || mode === 'off') body.value = mode === 'on'
				else if (mode === 'level') body.value = Math.round(numeric(event.options.level, 0, 100))
				else if (['previous', 'next', 'stop'].includes(mode)) body.part = mode
				else throw new Error('Select an action')
				await self.postCmd('/api/panel/run', body)
			},
		},
		auto_black: {
			name: 'Interfaces: Auto black after inactivity',
			options: [
				{
					id: 'minutes',
					type: 'number',
					label: 'Minutes without action on an interface before fading to black (0 = never)',
					default: 0,
					min: 0,
					max: 1440,
				},
			],
			callback: async (event) => {
				const minutes = Math.round(numeric(event.options.minutes, 0, 1440))
				const state = await self.read<InterfacesState>('/api/panel')
				if (!isObject(state) || !isObject(state.access))
					throw new Error('This QMapper has no interface settings (QMapper 2026.12 or later)')
				await self.postCmd('/api/panel/access', { access: { ...state.access, autoBlackMinutes: minutes } }, 'POST', {
					slow: true,
				})
			},
		},

		// ---- Network ----
		hotspot: {
			name: 'Network: Local Wi-Fi hotspot',
			options: [{ id: 'state', type: 'dropdown', label: 'Hotspot', default: 'on', choices: STATE_CHOICES }],
			callback: async (event) => {
				const state = text(event.options.state)
				const enabled = state === 'toggle' ? self.hotspot?.enabled !== true : state === 'on'
				await self.postCmd('/api/hotspot', { enabled })
			},
		},
		osc_send: {
			name: 'OSC: Send a message from QMapper',
			options: [
				{ id: 'address', type: 'textinput', label: 'OSC address (starts with /)', default: '/', useVariables: true },
				{
					id: 'args',
					type: 'textinput',
					label: 'Arguments, e.g. 1 0.5 "two words" true',
					default: '',
					useVariables: true,
				},
				{
					id: 'target',
					type: 'textinput',
					label: 'Destination host:port (blank: the destinations set in QMapper)',
					default: '',
					useVariables: true,
				},
			],
			callback: async (event) => {
				const address = text(event.options.address)
				if (!/^\/[^\s#*,?[\]{}]{0,254}$/.test(address)) throw new Error('Enter an OSC address starting with /')
				const target = text(event.options.target)
				if (target && !/^\S+:\d{1,5}$/.test(target)) throw new Error('Enter the destination as host:port')
				await self.postCmd('/api/osc/send', { address, args: text(event.options.args), ...(target ? { target } : {}) })
			},
		},
	}
	Object.assign(actions, additions)
}

export function addExtraFeedbacks(self: ModuleInstance, feedbacks: CompanionFeedbackDefinitions): void {
	const style = { bgcolor: combineRgb(34, 197, 94), color: combineRgb(0, 0, 0) }
	const additions: CompanionFeedbackDefinitions = {
		volume_muted: {
			name: 'Audio: Sound is muted',
			type: 'boolean',
			defaultStyle: { bgcolor: combineRgb(220, 38, 38), color: combineRgb(255, 255, 255) },
			options: [],
			callback: () => self.isConnected && self.volume?.muted === true,
		},
		volume_compare: {
			name: 'Audio: Volume comparison',
			type: 'boolean',
			defaultStyle: style,
			options: [
				{ id: 'operator', type: 'dropdown', label: 'Operator', default: 'gte', choices: COMPARISON_CHOICES },
				{ id: 'level', type: 'number', label: 'Volume (%)', default: 50, min: 0, max: 100 },
			],
			callback: (event) => {
				if (!self.isConnected || typeof self.volume?.level !== 'number') return false
				const actual = self.volume.level
				const expected = Number(event.options.level)
				switch (String(event.options.operator)) {
					case 'lt':
						return actual < expected
					case 'lte':
						return actual <= expected
					case 'gt':
						return actual > expected
					case 'gte':
						return actual >= expected
					default:
						return false
				}
			},
		},
		hotspot_state: {
			name: 'Network: Local hotspot state matches',
			type: 'boolean',
			defaultStyle: style,
			options: [
				{
					id: 'state',
					type: 'dropdown',
					label: 'State',
					default: 'active',
					choices: [
						{ id: 'active', label: 'Active' },
						{ id: 'starting', label: 'Starting' },
						{ id: 'error', label: 'Error' },
						{ id: 'off', label: 'Off' },
					],
				},
			],
			callback: (event) => self.isConnected && hotspotState(self.hotspot) === String(event.options.state),
		},
		auto_black_enabled: {
			name: 'Interfaces: Auto black is enabled',
			type: 'boolean',
			defaultStyle: { bgcolor: combineRgb(245, 158, 11), color: combineRgb(0, 0, 0) },
			options: [],
			callback: () => self.isConnected && safeNumber(self.interfaces?.access?.autoBlackMinutes) > 0,
		},
	}
	Object.assign(feedbacks, additions)
}

export function extraVariables(self: ModuleInstance): Record<string, string | number | boolean> {
	const remaining = autoBlackRemaining(self)
	return {
		volume_level: Math.round(safeNumber(self.volume?.level)),
		volume_muted: self.volume?.muted === true,
		hotspot_state: hotspotState(self.hotspot),
		hotspot_ssid: self.hotspot?.ssid || '',
		hotspot_password: self.hotspot?.password || '',
		hotspot_ip: self.hotspot?.ip || '',
		hotspot_error: self.hotspot?.error || '',
		interface_count: interfacePages(self).length,
		interface_ids: interfacePages(self)
			.map((page) => page.id)
			.join(', '),
		interface_url: self.interfaces?.status?.panelUrl || '',
		auto_black_minutes: safeNumber(self.interfaces?.access?.autoBlackMinutes),
		auto_black_remaining: remaining === null ? '' : formatDuration(remaining * 1000),
		admin_access: self.authState,
	}
}
