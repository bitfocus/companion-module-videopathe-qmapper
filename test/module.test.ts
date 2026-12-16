/* eslint-disable @typescript-eslint/unbound-method -- Companion methods are Vitest spies; assertions do not invoke them unbound. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompanionFeedbackDefinitions, CompanionOptionValues } from '@companion-module/base'
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), post: vi.fn() }))
vi.mock('@companion-module/base', async (original) => ({
	...(await original<typeof import('@companion-module/base')>()),
	runEntrypoint: vi.fn(),
	InstanceBase: class {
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
import { ModuleInstance } from '../src/main.js'
import { GetConfigFields } from '../src/config.js'
import { HttpStatusError, TransportError, buildBaseUrl } from '../src/api.js'
import { buildVariableValues, UpdateVariableDefinitions } from '../src/variables.js'
import type { ModuleConfig } from '../src/config.js'
import type { SourcesState, WarpLayer } from '../src/state.js'
const configured: ModuleConfig = { host: '192.168.1.40', port: 2226, pollInterval: 1000, animate: true }
const instances: ModuleInstance[] = []
const snapshot = () => ({
	status: 'running',
	playlist: {
		isPlaying: false,
		currentPosition: 10,
		duration: 10000,
		current: { filename: 'Main.mov', currentIndex: 2, sourceMode: 'playlist' },
	},
})
const warpFixture = (): WarpLayer[] => [
	{
		id: 'main-id',
		type: 'main',
		name: 'Main',
		visible: true,
		gridOnOutput: true,
		points: [{ x: 12, y: 4, originalX: 0, originalY: 0 }],
		softEdge: { left: 13, gamma: 1.3 },
		customFutureField: { v: 42 },
	},
	{
		id: 'copy-id',
		type: 'clone',
		name: 'Old copy name',
		sourceId: 'src-other',
		opacity: 75,
		gridColor: '#FF0000',
		points: [{ x: 22, y: 9 }],
		sourceCrop: { left: 12 },
		testPattern: { pattern: 'focus' },
	},
	{ id: 'shape-id', type: 'shape', name: 'Backdrop', points: [{ x: 1, y: 2 }], color: '#0000FF' },
]
function instance(config = configured) {
	const value = new ModuleInstance({})
	value.config = config
	instances.push(value)
	return value
}
function deferred<T>() {
	let resolve!: (value: T) => void
	let reject!: (error: Error) => void
	const promise = new Promise<T>((a, b) => {
		resolve = a
		reject = b
	})
	return { promise, resolve, reject }
}
const settle = async () => vi.advanceTimersByTimeAsync(0)
function serve() {
	mocks.fetch.mockImplementation(async (url: string) =>
		url.endsWith('/api/status')
			? snapshot()
			: url.endsWith('/api/warp')
				? { layers: warpFixture() }
				: url.endsWith('/api/playlist-library')
					? { playlists: [{ id: 'bank', name: 'Show' }] }
					: url.endsWith('/api/sources')
						? { sources: [] }
						: url.endsWith('/api/show')
							? { config: { scenes: [], cues: [] } }
							: {},
	)
	mocks.post.mockResolvedValue({ success: true })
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
function editing() {
	const value = instance()
	serve()
	let layers = warpFixture()
	vi.spyOn(value, 'refreshState').mockResolvedValue()
	mocks.fetch.mockImplementation(async () => ({ layers: structuredClone(layers) }))
	mocks.post.mockImplementation(async (_base: string, path: string, body: { layers?: WarpLayer[] }) => {
		if (path === '/api/warp' && body.layers) layers = structuredClone(body.layers)
		return { success: true }
	})
	value.warpLayers = structuredClone(layers)
	return { value, current: () => layers, ...actions(value) }
}
beforeEach(() => {
	vi.useFakeTimers()
	mocks.fetch.mockReset()
	mocks.post.mockReset()
})
afterEach(async () => {
	for (const value of instances.splice(0)) await value.destroy()
	vi.restoreAllMocks()
	vi.useRealTimers()
})

describe('Bitfocus first-load refusal and connection lifecycle', () => {
	it('defaults to a blank host and remains silent for a full minute', async () => {
		const hostField = GetConfigFields().find((field) => field.id === 'host' && field.type === 'textinput')
		expect(hostField?.default).toBe('')
		const pattern = new RegExp(hostField?.regex?.slice(1, -1) ?? '(?!)')
		for (const host of ['', 'mapper.local', '192.168.1.40', '[::1]', '::1']) expect(pattern.test(host)).toBe(true)
		for (const host of ['http://mapper.local', 'mapper.local:2226', 'mapper.local/status']) {
			expect(pattern.test(host)).toBe(false)
		}
		const value = instance({ ...configured, host: '' })
		await value.init(value.config)
		const variables = vi.mocked(value.setVariableValues).mock.calls.length
		await vi.advanceTimersByTimeAsync(60000)
		expect(mocks.fetch).not.toHaveBeenCalled()
		expect(mocks.post).not.toHaveBeenCalled()
		expect(value.log).not.toHaveBeenCalled()
		expect(vi.getTimerCount()).toBe(0)
		expect(value.setVariableValues).toHaveBeenCalledTimes(variables)
		expect(value.getBaseUrl()).toBe('')
	})
	it.each(['http://192.168.1.40', '192.168.1.40:2226', 'host/path', 'host with spaces'])(
		'rejects malformed host %s without polling',
		async (host) => {
			const value = instance({ ...configured, host })
			await value.init(value.config)
			await vi.advanceTimersByTimeAsync(1000)
			expect(mocks.fetch).not.toHaveBeenCalled()
			expect(value.updateStatus).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('Android device'))
		},
	)
	it.each([-1, 65536, 1.5])('rejects invalid port %s', async (port) => {
		const value = instance({ ...configured, port })
		await value.init(value.config)
		expect(mocks.fetch).not.toHaveBeenCalled()
	})
	it('builds IPv6 URLs with the port outside the brackets', () => {
		expect(buildBaseUrl('::1', 2226)).toBe('http://[::1]:2226')
		expect(buildBaseUrl('[::1]', 2226)).toBe('http://[::1]:2226')
	})
	it('probes status alone, backs off to 60 seconds and logs once per outage', async () => {
		mocks.fetch.mockRejectedValue(new Error('offline'))
		const value = instance()
		await value.init(value.config)
		await settle()
		for (const delay of [1000, 2000, 4000, 8000, 16000, 32000, 60000]) await vi.advanceTimersByTimeAsync(delay)
		expect(mocks.fetch).toHaveBeenCalledTimes(8)
		expect(mocks.fetch.mock.calls.every(([url]) => String(url).endsWith('/api/status'))).toBe(true)
		expect(vi.mocked(value.log).mock.calls.filter(([level]) => level === 'warn')).toHaveLength(1)
		expect(value.updateStatus).toHaveBeenCalledTimes(2)
		serve()
		await vi.advanceTimersByTimeAsync(60000)
		expect(value.isConnected).toBe(true)
		mocks.fetch.mockClear()
		await vi.advanceTimersByTimeAsync(1000)
		expect(mocks.fetch).toHaveBeenCalled()
	})
	it('reads auxiliary catalogues on a slower cadence and sends no commands while connecting', async () => {
		serve()
		const pending = deferred<unknown>()
		const implementation = mocks.fetch.getMockImplementation()!
		mocks.fetch.mockImplementation(async (url: string) =>
			url.endsWith('/api/status') ? pending.promise : implementation(url),
		)
		const value = instance()
		await value.init(value.config)
		expect(mocks.fetch).toHaveBeenCalledOnce()
		pending.resolve(snapshot())
		await settle()
		expect(value.isConnected).toBe(true)
		// status + playback + 9 catalogues (mapping … volume, hotspot, interfaces)
		// + 5 QMapper 2026.12 reads (device, monitoring, distribution, DMX, schedule).
		expect(mocks.fetch).toHaveBeenCalledTimes(16)
		await vi.advanceTimersByTimeAsync(1000)
		expect(mocks.fetch).toHaveBeenCalledTimes(18)
		const reads = (path: string) => mocks.fetch.mock.calls.filter(([url]) => String(url).endsWith(path)).length
		expect(reads('/api/warp')).toBe(1)
		// Slow reads (interfaces, schedule, idle distribution, DMX off) every 15 s, not every 5 s.
		await vi.advanceTimersByTimeAsync(5000)
		expect(reads('/api/warp')).toBe(2)
		expect(reads('/api/panel/state-local')).toBe(2)
		expect(reads('/api/watchdog')).toBe(2)
		for (const path of ['/api/panel', '/api/schedule', '/api/distribute', '/api/dmx']) expect(reads(path)).toBe(1)
		expect(mocks.post).not.toHaveBeenCalled()
		expect(value.status?.playlist?.current?.filename).toBe('Main.mov')
	})
	it('does not send unchanged variables or animate an idle player', async () => {
		serve()
		const value = instance()
		await value.init(value.config)
		await settle()
		vi.mocked(value.setVariableValues).mockClear()
		vi.mocked(value.checkFeedbacks).mockClear()
		await vi.advanceTimersByTimeAsync(500)
		expect(value.checkFeedbacks).not.toHaveBeenCalled()
		await value.refreshState()
		expect(value.setVariableValues).not.toHaveBeenCalled()
	})
	it('treats optional 404s as unsupported features without repeated errors or disconnecting', async () => {
		serve()
		const original = mocks.fetch.getMockImplementation()!
		mocks.fetch.mockImplementation(async (url: string) =>
			url.endsWith('/api/sources') ? Promise.reject(new HttpStatusError(404, 'old QMapper')) : original(url),
		)
		const value = instance()
		await value.init(value.config)
		await settle()
		await vi.advanceTimersByTimeAsync(5000)
		expect(value.isConnected).toBe(true)
		expect(mocks.fetch.mock.calls.filter(([url]) => String(url).endsWith('/api/sources'))).toHaveLength(1)
		expect(vi.mocked(value.log).mock.calls.filter(([level]) => level === 'error')).toHaveLength(0)
	})
	it.each([null, [], { success: false }, 'unexpected'])('contains malformed status %j', async (status) => {
		mocks.fetch.mockResolvedValue(status)
		const value = instance()
		await value.init(value.config)
		await settle()
		expect(value.isConnected).toBe(false)
		expect(mocks.fetch).toHaveBeenCalledOnce()
	})
	it('keeps a reachable connection online when a command returns HTTP 400', async () => {
		serve()
		const value = instance()
		await value.init(value.config)
		await settle()
		mocks.post.mockRejectedValue(new HttpStatusError(400, 'Unknown source'))
		vi.mocked(value.updateStatus).mockClear()
		await expect(value.postCmd('/api/sources/bad/control')).rejects.toThrow('Unknown source')
		expect(value.isConnected).toBe(true)
		expect(value.updateStatus).not.toHaveBeenCalled()
	})
	it('keeps malformed command responses separate from transport failures', async () => {
		serve()
		const value = instance()
		await value.init(value.config)
		await settle()
		mocks.post.mockRejectedValueOnce(new SyntaxError('Invalid JSON'))
		await expect(value.postCmd('/api/playlist/play')).rejects.toThrow('Invalid JSON')
		expect(value.isConnected).toBe(true)
		mocks.post.mockRejectedValueOnce(new TransportError('Connection lost', new Error('socket closed')))
		await expect(value.postCmd('/api/playlist/play')).rejects.toThrow('Connection lost')
		expect(value.isConnected).toBe(false)
	})
	it('ignores a late command error after destroy and aborts its signal', async () => {
		const value = instance()
		const pending = deferred<unknown>()
		mocks.post.mockReturnValue(pending.promise)
		const command = value.runAction(async () => value.postCmd('/api/playlist/play'))
		const signal = mocks.post.mock.calls[0][3] as AbortSignal
		await value.destroy()
		vi.mocked(value.updateStatus).mockClear()
		pending.reject(new Error('late error'))
		await command
		expect(signal.aborted).toBe(true)
		expect(value.updateStatus).not.toHaveBeenCalled()
		expect(value.log).not.toHaveBeenCalled()
	})
	it('does not let an old poll release the new connection poll lock', async () => {
		const old = deferred<unknown>(),
			next = deferred<unknown>()
		serve()
		const base = mocks.fetch.getMockImplementation()!
		let calls = 0
		mocks.fetch.mockImplementation(async (url: string) =>
			url.endsWith('/api/status') ? (++calls === 1 ? old.promise : next.promise) : base(url),
		)
		const value = instance()
		await value.init(value.config)
		await value.configUpdated({ ...configured, host: '192.168.1.41' })
		old.resolve(snapshot())
		await settle()
		await value.refreshState()
		expect(calls).toBe(2)
		next.resolve(snapshot())
		await settle()
		expect(value.isConnected).toBe(true)
	})
})

describe('surface and calibration control', () => {
	it('patches the chosen stable ID after rename, preserving all warp data and other layers', async () => {
		const { value, current, press } = editing()
		const before = structuredClone(current())
		value.warpLayers[1].name = 'Renamed in the UI'
		await press('surface_grid_color', { surface: 'copy-id', color: 0x123456 })
		expect(current()[1]).toEqual({ ...before[1], gridColor: '#123456' })
		expect(current()[0]).toEqual(before[0])
		expect(current()[2]).toEqual(before[2])
	})
	it('serializes successive edits and reads the latest layer list each time', async () => {
		const { current, press } = editing()
		await Promise.all([
			press('surface_grid_color', { surface: 'copy-id', color: 0x00ff00 }),
			press('surface_opacity', { surface: 'copy-id', opacity: 41 }),
		])
		expect(current()[1]).toMatchObject({ gridColor: '#00FF00', opacity: 41, sourceId: 'src-other' })
		expect(mocks.fetch).toHaveBeenCalledTimes(2)
	})
	it('uses a server-side toggle for the global grid and a per-surface flag for individual grids', async () => {
		const { press, current } = editing()
		await press('warp_grid', { state: 'toggle' })
		expect(mocks.post.mock.calls.at(-1)!.slice(1, 3)).toEqual(['/api/warp/show-grid', undefined])
		await press('surface_grid', { surface: '__main__', state: 'off' })
		expect(current()[0].gridOnOutput).toBe(false)
	})
	it('duplicates the same source without allocating another player', async () => {
		const { current, press } = editing()
		await press('surface_duplicate', { surface: 'copy-id', name: 'Another face' })
		expect(current()).toHaveLength(4)
		expect(current()[3]).toMatchObject({
			type: 'clone',
			sourceId: 'src-other',
			name: 'Another face',
			points: current()[1].points,
		})
		expect(current()[3].id).not.toBe('copy-id')
		expect(mocks.post.mock.calls.every(([, path]) => path === '/api/warp')).toBe(true)
	})
	it('does not write an invalid layer list or apply a video operation to a shape', async () => {
		const { press } = editing()
		await expect(press('surface_grid_color', { surface: 'shape-id' })).rejects.toThrow('Surface')
		expect(mocks.post).not.toHaveBeenCalled()
		mocks.fetch.mockResolvedValue({ layers: null })
		await expect(press('surface_opacity')).rejects.toThrow('invalid layer list')
		expect(mocks.post).not.toHaveBeenCalled()
	})
	it('rejects main-surface orientation and crop that removes the whole picture', async () => {
		const { press } = editing()
		await expect(press('surface_orientation', { surface: '__main__' })).rejects.toThrow('Surface')
		await expect(press('surface_orientation', { surface: 'copy-id', left: 60, right: 60 })).rejects.toThrow(
			'Combined crop',
		)
		expect(mocks.post).not.toHaveBeenCalled()
	})
	it('can stop global calibration and restore an individual copy to the global pattern', async () => {
		const { current, press } = editing()
		await press('test_pattern', { pattern: 'off' })
		expect(mocks.post.mock.calls.at(-1)![2]).toEqual({ enabled: false })
		await press('surface_test_pattern', { surface: 'copy-id', pattern: 'inherit' })
		expect(current()[1].testPattern).toBeNull()
	})
	it('does not redirect queued warp edits to a new host after configUpdated', async () => {
		const value = instance()
		const read = deferred<unknown>()
		mocks.fetch.mockReturnValue(read.promise)
		const first = value.runAction(async () =>
			value.patchSurface('__main__', (layer) => {
				layer.gridColor = '#FFFFFF'
			}),
		)
		const next = value.runAction(async () =>
			value.patchSurface('__main__', (layer) => {
				layer.opacity = 12
			}),
		)
		await settle()
		await value.configUpdated({ ...configured, host: '' })
		read.resolve({ layers: warpFixture() })
		await Promise.all([first, next])
		expect(mocks.post).not.toHaveBeenCalled()
	})
})

describe('multiple playlists and source commands', () => {
	it('addresses only the chosen secondary source and converts cue numbers to API indices', async () => {
		const { press } = editing()
		await press('secondary_control', { source: 'src-other', operation: 'goto', cue: 3 })
		expect(mocks.post.mock.calls.at(-1)!.slice(1, 3)).toEqual([
			'/api/sources/src-other/control',
			{ action: 'goto', index: 2 },
		])
		await expect(press('secondary_control')).rejects.toThrow('Select a secondary source')
	})
	it('requires a capacity test matching playlist, cue and source topology; consumes it after creation', async () => {
		const value = instance()
		vi.spyOn(value, 'refreshState').mockResolvedValue()
		mocks.post.mockResolvedValue({ success: true })
		const state: SourcesState = {
			sources: [],
			benchmark: {
				phase: 'done',
				running: false,
				request: { playlist: { kind: 'library', id: 'bank' }, startIndex: 2 },
				result: { verdict: 'ok' },
			},
		}
		mocks.fetch.mockImplementation(async () => structuredClone(state))
		const { press } = actions(value)
		const options = { playlist: 'bank', cue: 3 }
		await expect(press('secondary_create', options)).rejects.toThrow('capacity test')
		expect(mocks.post).not.toHaveBeenCalled()
		await press('secondary_benchmark', options)
		await press('secondary_create', options)
		expect(mocks.post.mock.calls.at(-1)!.slice(1, 3)).toEqual([
			'/api/sources',
			expect.objectContaining({ playlist: { kind: 'library', id: 'bank' }, startIndex: 2 }),
		])
		await expect(press('secondary_create', options)).rejects.toThrow('capacity test')
	})
	it.each(['insufficient', 'blocked'])('does not create another decoder after an %s result', async (verdict) => {
		const value = instance()
		vi.spyOn(value, 'refreshState').mockResolvedValue()
		mocks.post.mockResolvedValue({ success: true })
		mocks.fetch.mockResolvedValue({
			sources: [],
			benchmark: {
				phase: 'done',
				request: { playlist: { kind: 'current', id: '' }, startIndex: 0 },
				result: { verdict },
			},
		})
		const { press } = actions(value)
		await press('secondary_benchmark')
		mocks.post.mockClear()
		await expect(press('secondary_create')).rejects.toThrow('capacity test')
		expect(mocks.post).not.toHaveBeenCalled()
	})
	it('loads a saved playlist by ID, and undo does not accidentally send the selected bank', async () => {
		const { press } = editing()
		await press('playlist_library', { operation: 'load', playlist: 'bank', playlistId: 'resolved $(literal)' })
		expect(mocks.post.mock.calls.at(-1)!.slice(1, 3)).toEqual([
			'/api/playlist-library/load',
			{ id: 'resolved $(literal)', name: '' },
		])
		await press('playlist_library', { operation: 'undo', playlist: 'bank' })
		expect(mocks.post.mock.calls.at(-1)!.slice(1, 3)).toEqual(['/api/playlist-library/undo', { id: '', name: '' }])
	})
	it('dispatches scene recall and cue arming through their stable IDs', async () => {
		const { press } = editing()
		await press('scene_recall', { sceneId: 'scene-a' })
		expect(mocks.post.mock.calls.at(-1)!.slice(1, 3)).toEqual(['/api/show/recall', { id: 'scene-a' }])
		await press('cue_arm', { cueId: 'cue-a' })
		expect(mocks.post.mock.calls.at(-1)!.slice(1, 3)).toEqual(['/api/show/arm', { id: 'cue-a' }])
	})
	it('publishes variables with matching definitions and treats a missing surface as unavailable', () => {
		const value = instance()
		value.sources = { sources: [{ id: 'src-1', name: 'Other playlist', state: 'playing', index: 2 }] }
		value.warpLayers = warpFixture()
		UpdateVariableDefinitions(value)
		const ids = vi
			.mocked(value.setVariableDefinitions)
			.mock.calls.at(-1)![0]
			.map(({ variableId }) => variableId)
		expect(new Set(ids).size).toBe(ids.length)
		expect(Object.keys(buildVariableValues(value)).sort()).toEqual(ids.sort())
		expect(buildVariableValues(value)).toMatchObject({ source_1_id: 'src-1', source_1_cue: 3, source_4_id: '' })
		const definitions = feedbacks(value)
		expect(evaluate(definitions, 'surface_grid_color_matches', { surface: 'missing', color: 0x00ff00 })).toBe(false)
	})
	it('reports the decoder error and the actual blocked benchmark verdict', () => {
		const value = instance()
		vi.spyOn(value, 'isConnected', 'get').mockReturnValue(true)
		value.sources = {
			sources: [{ id: 'src-a', name: 'Source', state: 'paused', lastError: 'decoder failed' }],
			benchmark: { phase: 'done', result: { verdict: 'blocked' } },
		}
		const definitions = feedbacks(value)
		expect(evaluate(definitions, 'secondary_state', { source: 'src-a', state: 'error' })).toBe(true)
		expect(evaluate(definitions, 'source_benchmark_verdict', { verdict: 'blocked' })).toBe(true)
		expect(evaluate(definitions, 'surface_grid_color_matches', { surface: 'missing', color: 0x00ff00 })).toBe(false)
	})
	it('builds dynamic surface, source, playlist and cue choices and valid presets from populated catalogues', () => {
		const value = instance()
		value.warpLayers = warpFixture()
		value.library = { playlists: [{ id: 'bank-a', name: 'Bank A' }] }
		value.sources = { sources: [{ id: 'src-a', name: 'Secondary A', state: 'playing' }] }
		value.show = {
			config: { scenes: [{ id: 'scene-a', name: 'Opening' }], cues: [{ id: 'cue-a', sceneId: 'scene-a' }] },
		}
		const { definitions } = actions(value)
		const cue = definitions.cue_arm!.options.find((field) => field.id === 'cue')
		expect(cue && 'choices' in cue ? cue.choices : []).toContainEqual({ id: 'cue-a', label: 'Cue 1 · Opening' })
		value.updatePresets()
		const presets = vi.mocked(value.setPresetDefinitions).mock.calls.at(-1)![0]
		for (const preset of Object.values(presets))
			if (preset?.type === 'button')
				for (const step of preset.steps)
					for (const action of step.down) expect(definitions[action.actionId], action.actionId).toBeDefined()
		expect(presets['secondary_src-a_play']).toBeDefined()
		UpdateVariableDefinitions(value)
		expect(Object.keys(buildVariableValues(value)).sort()).toEqual(
			vi
				.mocked(value.setVariableDefinitions)
				.mock.calls.at(-1)![0]
				.map(({ variableId }) => variableId)
				.sort(),
		)
	})
	it('keeps all existing action IDs and offers all seven UI languages', () => {
		const { definitions } = actions(instance())
		for (const id of [
			'playlist_play',
			'playlist_pause',
			'playlist_stop',
			'playlist_next',
			'playlist_prev',
			'playlist_play_index',
			'playlist_toggle_index',
			'playlist_reload',
			'playlist_settings',
			'source_switch',
			'source_disconnect',
			'blackout',
			'warp_grid',
			'warp_visibility_main',
			'warp_visibility_layer',
			'warp_color',
			'sync_mode',
			'mqtt_enable',
			'language',
			'refresh_state',
		])
			expect(definitions[id]).toBeDefined()
		const field = definitions.language!.options.find((option) => option.id === 'language')
		expect(field && 'choices' in field ? field.choices : []).toHaveLength(7)
	})
})
