/* eslint-disable @typescript-eslint/unbound-method -- Companion methods are Vitest spies; assertions do not invoke them unbound. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompanionFeedbackDefinitions, CompanionOptionValues } from '@companion-module/base'
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), post: vi.fn() }))
vi.mock('@companion-module/base', async (original) => ({
	...(await original<typeof import('@companion-module/base')>()),
	runEntrypoint: vi.fn(),
	InstanceBase: class {
		label = 'Hall'
		updateStatus = vi.fn()
		log = vi.fn()
		checkFeedbacks = vi.fn()
		setVariableValues = vi.fn()
		setVariableDefinitions = vi.fn()
		setActionDefinitions = vi.fn()
		setFeedbackDefinitions = vi.fn()
		setPresetDefinitions = vi.fn()
	},
}))
vi.mock('../src/api.js', async (original) => ({
	...(await original<typeof import('../src/api.js')>()),
	fetchJson: mocks.fetch,
	postCommand: mocks.post,
}))
import { HttpStatusError } from '../src/api.js'
import { ModuleInstance } from '../src/main.js'
import { buildVariableValues, UpdateVariableDefinitions } from '../src/variables.js'
import type { ModuleConfig } from '../src/config.js'
import type { DistributionState, WatchdogState } from '../src/state.js'

const configured: ModuleConfig = { host: '192.168.1.40', port: 2226, pollInterval: 1000, animate: false }
const instances: ModuleInstance[] = []

const candidates: DistributionState = {
	candidates: [
		{ key: 'slave:Left', label: 'Left', kind: 'slave' },
		{ key: 'slave:Right', label: 'Right', kind: 'slave' },
		{ key: 'fleet:f1', label: 'Foyer', kind: 'fleet' },
	],
	media: { entries: 3, files: 2, bytes: 59_000_000 },
	job: null,
}
const watchdog = (): WatchdogState => ({
	local: { frozen: false, level: 0, guard: true },
	devices: [
		{ key: 'slave:Left', label: 'Left', health: 'ok' },
		{ key: 'fleet:f1', label: 'Foyer', health: 'offline', forMs: 60000 },
	],
	issues: ['Foyer: offline'],
	history: [
		{ at: new Date(2026, 11, 10, 21, 16, 42).getTime(), device: 'Foyer', key: 'fleet:f1', kind: 'offline' },
		{ at: new Date(2026, 11, 10, 20, 0, 0).getTime(), device: 'Left', key: 'slave:Left', kind: 'online' },
	],
})

function instance() {
	const value = new ModuleInstance({})
	value.config = configured
	instances.push(value)
	mocks.post.mockResolvedValue({ success: true })
	return value
}
function connected() {
	const value = instance()
	vi.spyOn(value, 'refreshState').mockResolvedValue()
	vi.spyOn(value, 'isConnected', 'get').mockReturnValue(true)
	return value
}
function actions(value: ModuleInstance) {
	value.updateActions()
	const definitions = vi.mocked(value.setActionDefinitions).mock.calls.at(-1)![0]
	return {
		definitions,
		async press(id: string, options: CompanionOptionValues = {}) {
			const action = definitions[id]!
			const defaults = Object.fromEntries(
				action.options.map((field) => [field.id, 'default' in field ? field.default : undefined]),
			)
			await action.callback(
				{ options: { ...defaults, ...options } } as Parameters<typeof action.callback>[0],
				{} as Parameters<typeof action.callback>[1],
			)
		},
	}
}
const lastPost = () => mocks.post.mock.calls.at(-1)!.slice(1, 3)
function feedbacks(value: ModuleInstance) {
	value.updateFeedbacks()
	return vi.mocked(value.setFeedbackDefinitions).mock.calls.at(-1)![0]
}
function evaluate(definitions: CompanionFeedbackDefinitions, id: string, options: CompanionOptionValues = {}): unknown {
	const feedback = definitions[id]!
	return feedback.callback(
		{ options } as Parameters<typeof feedback.callback>[0],
		{} as Parameters<typeof feedback.callback>[1],
	)
}
beforeEach(() => {
	mocks.fetch.mockReset()
	mocks.post.mockReset()
})
afterEach(async () => {
	for (const value of instances.splice(0)) await value.destroy()
	vi.restoreAllMocks()
	vi.useRealTimers()
})

describe('Projector and transitions', () => {
	it('sets, clears and toggles projector rest and the light source power', async () => {
		const { press } = actions(connected())
		await press('projector_rest', { state: 'on' })
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'rest', value: 'on' }])
		await press('projector_rest', { state: 'off' })
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'rest', value: 'off' }])
		// Toggling is left to QMapper, which knows the current state.
		await press('projector_rest', { state: 'toggle' })
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'rest' }])
		await press('projector_lamp', { level: 'max' })
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'lamp', value: 'max' }])
		await expect(press('projector_lamp', { level: 'turbo' })).rejects.toThrow('Select a power level')
	})
	it('reports a command QMapper refuses without marking the device offline', async () => {
		const value = connected()
		const { press } = actions(value)
		mocks.post.mockResolvedValue({ ok: false, error: 'projector_unavailable' })
		await expect(press('projector_lamp', { level: 'eco' })).rejects.toThrow('projector_unavailable')
		expect(value.updateStatus).not.toHaveBeenCalled()
	})
	it('changes media with the chosen transition', async () => {
		const { press } = actions(connected())
		await press('playlist_transition', { target: 'next', mode: 'fade', durationMs: 1500 })
		expect(lastPost()).toEqual(['/api/playlist/transition', { target: 'next', mode: 'fade', durationMs: 1500 }])
		await press('playlist_transition', { target: 'index', index: 3, mode: 'black', durationMs: 2000 })
		expect(lastPost()).toEqual(['/api/playlist/transition', { target: 3, mode: 'black', durationMs: 2000 }])
		await press('playlist_transition', { target: 'previous', mode: 'cut', durationMs: 99999 })
		expect(lastPost()).toEqual(['/api/playlist/transition', { target: 'previous', mode: 'cut', durationMs: 0 }])
		await expect(press('playlist_transition', { mode: 'fade', durationMs: 10 })).rejects.toThrow('between 50 and 30000')
	})
	it('shows rest and light source state', () => {
		const value = connected()
		value.device = { rest: true, lamp: 2 }
		const definitions = feedbacks(value)
		expect(evaluate(definitions, 'projector_rest')).toBe(true)
		expect(evaluate(definitions, 'projector_lamp', { level: 'high' })).toBe(true)
		expect(evaluate(definitions, 'projector_lamp', { level: 'eco' })).toBe(false)
		value.device = { rest: false, lamp: null }
		expect(evaluate(definitions, 'projector_rest')).toBe(false)
		expect(buildVariableValues(value)).toMatchObject({ projector_rest: false, projector_lamp: '' })
	})
})

describe('Monitoring', () => {
	it('flags this device, monitored devices or either, and each device by state', () => {
		const value = connected()
		value.watchdog = watchdog()
		const definitions = feedbacks(value)
		expect(evaluate(definitions, 'watchdog_problem', { scope: 'any' })).toBe(true)
		expect(evaluate(definitions, 'watchdog_problem', { scope: 'devices' })).toBe(true)
		expect(evaluate(definitions, 'watchdog_problem', { scope: 'local' })).toBe(false)
		expect(evaluate(definitions, 'watchdog_device', { device: 'fleet:f1', health: 'offline' })).toBe(true)
		expect(evaluate(definitions, 'watchdog_device', { device: 'slave:Left', health: 'offline' })).toBe(false)
		value.watchdog = { ...watchdog(), local: { frozen: true, guard: true }, devices: [] }
		expect(evaluate(definitions, 'watchdog_problem', { scope: 'local' })).toBe(true)
		expect(evaluate(definitions, 'watchdog_problem', { scope: 'devices' })).toBe(false)
	})
	it('lists monitored devices in the feedback options and publishes the alerts', () => {
		const value = connected()
		value.watchdog = watchdog()
		const options = feedbacks(value).watchdog_device!.options
		const device = options.find((field) => field.id === 'device')
		expect(device && 'choices' in device ? device.choices.map((choice) => choice.id) : []).toEqual([
			'',
			'slave:Left',
			'fleet:f1',
		])
		expect(buildVariableValues(value)).toMatchObject({
			watchdog_local: 'ok',
			watchdog_issue_count: 1,
			watchdog_issues: 'Foyer: offline',
			watchdog_last_alert: '21:16 Foyer offline',
		})
	})
	it('clears recent alerts', async () => {
		const { press } = actions(connected())
		await press('watchdog_clear')
		expect(lastPost()).toEqual(['/api/watchdog/clear', undefined])
	})
})

describe('Media distribution', () => {
	it('starts on all devices, Slaves only, fleet only or one device, read just before starting', async () => {
		const { press } = actions(connected())
		mocks.fetch.mockResolvedValue(candidates)
		await press('distribution', { mode: 'start', target: 'all', alignPlaylist: true })
		expect(lastPost()).toEqual([
			'/api/distribute/start',
			{ targets: ['slave:Left', 'slave:Right', 'fleet:f1'], alignPlaylist: true },
		])
		await press('distribution', { mode: 'start', target: 'slaves', alignPlaylist: false })
		expect(lastPost()).toEqual([
			'/api/distribute/start',
			{ targets: ['slave:Left', 'slave:Right'], alignPlaylist: false },
		])
		await press('distribution', { mode: 'start', target: 'fleet' })
		expect(lastPost()).toEqual(['/api/distribute/start', { targets: ['fleet:f1'], alignPlaylist: true }])
		await press('distribution', { mode: 'start', target: 'slave:Right' })
		expect(lastPost()).toEqual(['/api/distribute/start', { targets: ['slave:Right'], alignPlaylist: true }])
		expect(mocks.fetch).toHaveBeenCalledTimes(4)
		expect(String(mocks.fetch.mock.calls[0][0])).toMatch(/\/api\/distribute$/)
	})
	it('refuses to start without a device and explains a running distribution', async () => {
		const { press } = actions(connected())
		mocks.fetch.mockResolvedValue({ candidates: [] })
		await expect(press('distribution', { mode: 'start', target: 'all' })).rejects.toThrow('no matching Slave')
		await expect(press('distribution', { mode: 'start', target: 'slave:Gone' })).rejects.toThrow('no longer')
		expect(mocks.post).not.toHaveBeenCalled()
		mocks.fetch.mockResolvedValue(candidates)
		mocks.post.mockRejectedValue(new HttpStatusError(409, 'HTTP 409 Conflict', 'dist_busy'))
		await expect(press('distribution', { mode: 'start', target: 'all' })).rejects.toThrow('already running')
	})
	it('cancels without reading the devices', async () => {
		const { press } = actions(connected())
		await press('distribution', { mode: 'cancel' })
		expect(lastPost()).toEqual(['/api/distribute/cancel', undefined])
		expect(mocks.fetch).not.toHaveBeenCalled()
	})
	it('reports progress per device and a partial failure as failed', () => {
		const value = connected()
		value.distribution = {
			...candidates,
			job: {
				phase: 'sending',
				running: true,
				targets: [
					{ key: 'slave:Left', label: 'Left', state: 'done', bytesTotal: 100, bytesDone: 100 },
					{ key: 'slave:Right', label: 'Right', state: 'sending', bytesTotal: 100, bytesDone: 50 },
				],
			},
		}
		const definitions = feedbacks(value)
		expect(evaluate(definitions, 'distribution_state', { state: 'running' })).toBe(true)
		expect(buildVariableValues(value)).toMatchObject({
			distribution_state: 'running',
			distribution_phase: 'sending',
			distribution_progress: 75,
			distribution_devices: '1/2',
			distribution_media: '2 files, 59 MB',
		})
		value.distribution = {
			...candidates,
			job: {
				phase: 'done',
				running: false,
				targets: [
					{ key: 'slave:Left', label: 'Left', state: 'done' },
					{ key: 'slave:Right', label: 'Right', state: 'failed', error: 'dist_no_space' },
				],
			},
		}
		expect(evaluate(definitions, 'distribution_state', { state: 'failed' })).toBe(true)
		expect(evaluate(definitions, 'distribution_state', { state: 'done' })).toBe(false)
		expect(buildVariableValues(value)).toMatchObject({
			distribution_progress: 100,
			distribution_errors: 'Right: not enough free space',
		})
	})
})

describe('DMX and schedule', () => {
	it('shows the DMX signal, off when the input is disabled', () => {
		const value = connected()
		const definitions = feedbacks(value)
		value.dmx = { config: { enabled: true }, status: { signal: 'ok', fps: 43.6, lastAction: 'scene 2' } }
		expect(evaluate(definitions, 'dmx_signal', { signal: 'ok' })).toBe(true)
		expect(buildVariableValues(value)).toMatchObject({ dmx_signal: 'ok', dmx_fps: 44, dmx_last_action: 'scene 2' })
		value.dmx = { config: { enabled: false }, status: { signal: 'none' } }
		expect(evaluate(definitions, 'dmx_signal', { signal: 'off' })).toBe(true)
	})
	it('publishes the schedule mode, next change and today’s sun times', () => {
		const value = connected()
		value.schedule = {
			status: {
				now: '2026-12-10T16:20:05',
				enabled: true,
				mode: 'rest',
				restBySchedule: true,
				sun: { sunrise: '08:31:12.5', sunset: '16:55:40', polar: null },
				next: { at: '2026-12-10T17:25', mode: 'play' },
			},
		}
		expect(evaluate(feedbacks(value), 'schedule_mode', { mode: 'rest' })).toBe(true)
		expect(buildVariableValues(value)).toMatchObject({
			schedule_mode: 'rest',
			schedule_next_change: '17:25',
			schedule_next_mode: 'play',
			sunrise: '08:31',
			sunset: '16:55',
			projector_rest_by_schedule: true,
		})
		value.schedule = { status: { now: '2026-12-10T23:00:00', enabled: true, next: { at: '2026-12-11T08:00' } } }
		expect(buildVariableValues(value)).toMatchObject({
			schedule_mode: 'none',
			schedule_next_change: '2026-12-11 08:00',
		})
		value.schedule = { status: { enabled: false } }
		expect(buildVariableValues(value)).toMatchObject({ schedule_mode: 'off' })
	})
	it('names every new variable', () => {
		const value = connected()
		UpdateVariableDefinitions(value)
		const definitions = vi.mocked(value.setVariableDefinitions).mock.calls.at(-1)![0]
		const named = new Map(definitions.map((definition) => [definition.variableId, definition.name]))
		for (const id of Object.keys(buildVariableValues(value))) expect(named.get(id), id).toBeTruthy()
		expect(named.get('sunset')).toBe('Sunset today')
	})
})

describe('Polling the 2026.12 reads', () => {
	const settle = async () => vi.advanceTimersByTimeAsync(0)
	function serve(overrides: Record<string, unknown> = {}) {
		mocks.fetch.mockImplementation(async (url: string) => {
			const path = new URL(url).pathname
			if (path in overrides) {
				const value = overrides[path]
				if (value instanceof Error) throw value
				return value
			}
			if (path === '/api/status') return { status: 'running', playlist: { isPlaying: false }, system: {} }
			return {}
		})
	}
	const reads = (path: string) =>
		mocks.fetch.mock.calls.filter(([url]) => new URL(String(url)).pathname === path).length

	it('reads a running distribution and an enabled DMX input every 5 s instead of every 15 s', async () => {
		vi.useFakeTimers()
		serve({
			'/api/distribute': { ...candidates, job: { phase: 'sending', running: true, targets: [] } },
			'/api/dmx': { config: { enabled: true }, status: { signal: 'ok' } },
		})
		const value = instance()
		await value.init(value.config)
		await settle()
		await vi.advanceTimersByTimeAsync(5000)
		expect(reads('/api/distribute')).toBe(2)
		expect(reads('/api/dmx')).toBe(2)
		expect(reads('/api/schedule')).toBe(1)
		expect(value.distribution?.job?.running).toBe(true)
	})
	it('leaves an older QMapper without these endpoints connected and quiet', async () => {
		vi.useFakeTimers()
		const missing = () => new HttpStatusError(404, 'HTTP 404 Not Found')
		serve(
			Object.fromEntries(
				['/api/panel/state-local', '/api/watchdog', '/api/distribute', '/api/dmx', '/api/schedule'].map((path) => [
					path,
					missing(),
				]),
			),
		)
		const value = instance()
		await value.init(value.config)
		await settle()
		await vi.advanceTimersByTimeAsync(30000)
		expect(value.isConnected).toBe(true)
		// Each missing endpoint is tried once, then left alone until the connection is rebuilt.
		for (const path of ['/api/panel/state-local', '/api/watchdog', '/api/distribute', '/api/dmx', '/api/schedule'])
			expect(reads(path), path).toBe(1)
		expect(vi.mocked(value.log).mock.calls.filter(([level]) => level === 'warn' || level === 'error')).toHaveLength(0)
		expect(buildVariableValues(value)).toMatchObject({ projector_lamp: '', dmx_signal: '', schedule_mode: '' })
	})
	it('refreshes device dropdowns and presets when monitored devices change', async () => {
		vi.useFakeTimers()
		serve({ '/api/watchdog': watchdog(), '/api/distribute': candidates })
		const value = instance()
		await value.init(value.config)
		await settle()
		const presets = vi.mocked(value.setPresetDefinitions).mock.calls.at(-1)![0]
		expect(Object.keys(presets)).toEqual(
			expect.arrayContaining(['watchdog_device_slave_Left', 'watchdog_device_fleet_f1']),
		)
		const calls = vi.mocked(value.setActionDefinitions).mock.calls.length
		await vi.advanceTimersByTimeAsync(5000)
		// Same devices: definitions are not sent again.
		expect(value.setActionDefinitions).toHaveBeenCalledTimes(calls)
	})
})

describe('Presets', () => {
	it('refer to variables through the connection label', () => {
		const value = connected()
		value.updatePresets()
		const presets = vi.mocked(value.setPresetDefinitions).mock.calls.at(-1)![0]
		const texts = Object.values(presets).map((preset) => (preset?.type === 'button' ? preset.style.text : ''))
		const references = texts.join(' ').match(/\$\(([^:)]+):/g) ?? []
		expect(references.length).toBeGreaterThan(0)
		expect(new Set(references)).toEqual(new Set(['$(Hall:']))
	})
})
