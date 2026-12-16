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
import { buildVariableValues, UpdateVariableDefinitions } from '../src/variables.js'
import type { ModuleConfig } from '../src/config.js'
import type { InterfacesState } from '../src/state.js'

const configured: ModuleConfig = { host: '192.168.1.40', port: 2226, pollInterval: 1000, animate: false }
const instances: ModuleInstance[] = []
const interfaces = (): InterfacesState => ({
	config: {
		panels: [
			{
				id: 'hall',
				name: 'Hall',
				widgets: [
					{ id: 'b1', type: 'button', label: 'Next', cmd: 'next' },
					{ id: 't1', type: 'toggle', label: 'Black', bind: 'blackout' },
					{ id: 's1', type: 'slider', label: 'Volume', bind: 'volume' },
					{ id: 'p1', type: 'transport' },
					{ id: 'x1', type: 'title', text: 'Welcome' },
				],
			},
		],
		defaultId: 'hall',
	},
	access: { sidebar: true, ssid: 'Hall', autoBlackMinutes: 0 },
	status: { panelUrl: 'http://192.168.1.40:2226/p/hall', idle: { minutes: 5, remainingSeconds: 90 } },
})

function instance() {
	const value = new ModuleInstance({})
	value.config = configured
	instances.push(value)
	vi.spyOn(value, 'refreshState').mockResolvedValue()
	mocks.post.mockResolvedValue({ success: true })
	return value
}
function actions(value: ModuleInstance) {
	value.updateActions()
	const definitions = vi.mocked(value.setActionDefinitions).mock.calls.at(-1)![0]
	return {
		definitions,
		async press(id: string, options: CompanionOptionValues = {}, context: Record<string, unknown> = {}) {
			const action = definitions[id]!
			const defaults = Object.fromEntries(
				action.options.map((field) => [field.id, 'default' in field ? field.default : undefined]),
			)
			await action.callback(
				{ options: { ...defaults, ...options } } as Parameters<typeof action.callback>[0],
				context as unknown as Parameters<typeof action.callback>[1],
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
})

describe('QMapper 2026.12 controls', () => {
	it('toggles play/pause and runs the shared command vocabulary', async () => {
		const { press } = actions(instance())
		await press('playlist_playpause')
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'playpause' }])
		await press('command', { command: 'opacity', value: ' main=40 ' })
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'opacity', value: 'main=40' }])
		await press('command', { command: 'resume' })
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'resume' }])
		await expect(press('command', { command: 'osc' })).rejects.toThrow('Select a command')
	})
	it('sends text fields as Companion resolved them, without parsing variables a second time', async () => {
		const { press } = actions(instance())
		const parseVariablesInString = vi.fn(async (value: string) => value.replace('$(internal:level)', '55'))
		// A resolved value may itself contain "$(": it must reach QMapper unchanged.
		await press('command', { command: 'opacity', value: 'main=$(internal:level)' }, { parseVariablesInString })
		expect(lastPost()).toEqual(['/api/panel/exec', { command: 'opacity', value: 'main=$(internal:level)' }])
		expect(parseVariablesInString).not.toHaveBeenCalled()
	})
	it('sets the volume, steps it from the current level and mutes only when needed', async () => {
		const { press } = actions(instance())
		await press('volume_set', { level: 35 })
		expect(lastPost()).toEqual(['/api/remote/volume', { level: 35 }])
		mocks.fetch.mockResolvedValue({ level: 97, muted: false })
		await press('volume_adjust', { step: 5 })
		expect(lastPost()).toEqual(['/api/remote/volume', { level: 100 }])
		await press('volume_adjust', { step: -100 })
		expect(lastPost()).toEqual(['/api/remote/volume', { level: 0 }])
		mocks.post.mockClear()
		await press('volume_mute', { state: 'unmute' })
		expect(mocks.post).not.toHaveBeenCalled()
		await press('volume_mute', { state: 'mute' })
		expect(lastPost()).toEqual(['/api/remote/key', { key: 'mute' }])
	})
	it('keeps the body-less blackout toggle and adds optional transitions', async () => {
		const { press } = actions(instance())
		await press('blackout')
		expect(lastPost()).toEqual(['/api/blackout', undefined])
		await press('blackout', { state: 'on' })
		expect(lastPost()).toEqual(['/api/blackout', { enabled: true }])
		await press('blackout', { state: 'on', transition: 'fade', fadeMs: 2000 })
		expect(lastPost()).toEqual(['/api/blackout', { enabled: true, transitionMode: 'fade', fadeDurationMs: 2000 }])
		await press('blackout', { state: 'toggle', transition: 'cut', fadeMs: 2000 })
		expect(lastPost()).toEqual(['/api/blackout', { transitionMode: 'cut' }])
		// A button saved by module 1.0.4 has no transition option.
		await press('blackout', { state: 'off', transition: undefined, fadeMs: undefined })
		expect(lastPost()).toEqual(['/api/blackout', { enabled: false }])
	})
	it('operates interface elements by stable ID and offers only operable ones', async () => {
		const value = instance()
		value.interfaces = interfaces()
		const { definitions, press } = actions(value)
		const field = definitions.interface_element!.options.find((option) => option.id === 'element')
		const ids = (field && 'choices' in field ? field.choices : []).map((choice) => choice.id)
		expect(ids).toEqual(['', 'hall/b1', 'hall/t1', 'hall/s1', 'hall/p1'])
		await press('interface_element', { element: 'hall/b1' })
		expect(lastPost()).toEqual(['/api/panel/run', { panel: 'hall', widget: 'b1', part: 'playpause' }])
		await press('interface_element', { element: 'hall/t1', mode: 'off' })
		expect(lastPost()).toEqual(['/api/panel/run', { panel: 'hall', widget: 't1', value: false }])
		await press('interface_element', { element: 'hall/s1', mode: 'level', level: 30 })
		expect(lastPost()).toEqual(['/api/panel/run', { panel: 'hall', widget: 's1', value: 30 }])
		await press('interface_element', { element: 'hall/p1', mode: 'next' })
		expect(lastPost()).toEqual(['/api/panel/run', { panel: 'hall', widget: 'p1', part: 'next' }])
		await press('interface_element', { element: 'hall/b1', elementId: 'stage/go-2' })
		expect(lastPost()).toEqual(['/api/panel/run', { panel: 'stage', widget: 'go-2', part: 'playpause' }])
		await expect(press('interface_element', { element: 'hall/t1', mode: 'press' })).rejects.toThrow('Switch on')
		await expect(press('interface_element')).rejects.toThrow('Select an interface element')
		value.updatePresets()
		const presets = vi.mocked(value.setPresetDefinitions).mock.calls.at(-1)![0]
		expect(Object.keys(presets)).toEqual(
			expect.arrayContaining([
				'interface_hall_b1',
				'interface_hall_t1_on',
				'interface_hall_t1_off',
				'interface_hall_s1_50',
			]),
		)
		for (const preset of Object.values(presets))
			if (preset?.type === 'button')
				for (const step of preset.steps)
					for (const action of step.down) expect(definitions[action.actionId], action.actionId).toBeDefined()
	})
	it('reports the device that failed when an interface element targets several', async () => {
		const value = instance()
		const { press } = actions(value)
		mocks.post.mockResolvedValue({
			ok: false,
			results: [
				{ target: 'local', label: 'X7', ok: true },
				{ target: 'fleet:a', label: 'VP2', ok: false, error: 'timeout' },
			],
		})
		await expect(press('interface_element', { elementId: 'hall/b1' })).rejects.toThrow('VP2: timeout')
	})
	it('changes only the auto black delay among the interface settings', async () => {
		const value = instance()
		mocks.fetch.mockResolvedValue({ ...interfaces(), choices: { media: [] } })
		const { press } = actions(value)
		await press('auto_black', { minutes: 10 })
		expect(lastPost()).toEqual(['/api/panel/access', { access: { sidebar: true, ssid: 'Hall', autoBlackMinutes: 10 } }])
		mocks.fetch.mockResolvedValue({ error: 'not_found' })
		await expect(press('auto_black', { minutes: 5 })).rejects.toThrow('2026.12')
	})
	it('switches the local hotspot from its last known state', async () => {
		const value = instance()
		const { press } = actions(value)
		await press('hotspot', { state: 'toggle' })
		expect(lastPost()).toEqual(['/api/hotspot', { enabled: true }])
		value.hotspot = { supported: true, enabled: true, active: true }
		await press('hotspot', { state: 'toggle' })
		expect(lastPost()).toEqual(['/api/hotspot', { enabled: false }])
		await press('hotspot', { state: 'on' })
		expect(lastPost()).toEqual(['/api/hotspot', { enabled: true }])
	})
	it('validates OSC messages before asking QMapper to send them', async () => {
		const { press } = actions(instance())
		await expect(press('osc_send', { address: 'cue/go' })).rejects.toThrow('starting with /')
		await expect(press('osc_send', { address: '/cue/go', target: 'console' })).rejects.toThrow('host:port')
		await press('osc_send', { address: '/cue/go', args: '1 "two words"', target: '192.168.1.80:53000' })
		expect(lastPost()).toEqual([
			'/api/osc/send',
			{ address: '/cue/go', args: '1 "two words"', target: '192.168.1.80:53000' },
		])
		await press('osc_send', { address: '/ping' })
		expect(lastPost()).toEqual(['/api/osc/send', { address: '/ping', args: '' }])
	})
	it('publishes volume, hotspot, interface and auto black readouts with matching definitions', () => {
		const value = instance()
		vi.spyOn(value, 'isConnected', 'get').mockReturnValue(true)
		value.volume = { level: 40, muted: true }
		value.hotspot = { supported: true, enabled: true, active: true, ssid: 'DIRECT-QMapper', password: 'abcd1234' }
		value.interfaces = interfaces()
		value.interfacesSampledAt = Date.now()
		UpdateVariableDefinitions(value)
		const ids = vi
			.mocked(value.setVariableDefinitions)
			.mock.calls.at(-1)![0]
			.map(({ variableId }) => variableId)
		expect(new Set(ids).size).toBe(ids.length)
		expect(Object.keys(buildVariableValues(value)).sort()).toEqual([...ids].sort())
		expect(buildVariableValues(value)).toMatchObject({
			volume_level: 40,
			volume_muted: true,
			hotspot_state: 'active',
			hotspot_ssid: 'DIRECT-QMapper',
			interface_count: 1,
			interface_ids: 'hall',
			auto_black_minutes: 0,
			auto_black_remaining: '01:30',
			admin_access: 'open',
		})
		const definitions = feedbacks(value)
		expect(evaluate(definitions, 'volume_muted')).toBe(true)
		expect(evaluate(definitions, 'volume_compare', { operator: 'gte', level: 40 })).toBe(true)
		expect(evaluate(definitions, 'volume_compare', { operator: 'gt', level: 40 })).toBe(false)
		expect(evaluate(definitions, 'hotspot_state', { state: 'active' })).toBe(true)
		expect(evaluate(definitions, 'auto_black_enabled')).toBe(false)
	})
})
