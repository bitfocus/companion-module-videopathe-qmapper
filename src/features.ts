import {
	combineRgb,
	type CompanionActionDefinitions,
	type CompanionFeedbackDefinitions,
	type DropdownChoice,
	type SomeCompanionActionInputField,
	type SomeCompanionFeedbackInputField,
} from '@companion-module/base'
import type { ModuleInstance } from './main.js'
import { TEST_PATTERN_CHOICES, safeNumber, videoSurface, type TestPattern } from './state.js'

export const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
export const pick = (options: Record<string, unknown>, key: string): string =>
	text(options[`${key}Id`]) || text(options[key])
export const numeric = (value: unknown, min: number, max: number): number => {
	const result = Number(value)
	if (!Number.isFinite(result) || result < min || result > max)
		throw new Error(`Enter a value between ${min} and ${max}`)
	return result
}
export function rgbHex(value: unknown): string {
	if (typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value)) return value.toUpperCase()
	return (
		'#' +
		Math.round(numeric(value, 0, 0xffffff))
			.toString(16)
			.padStart(6, '0')
			.toUpperCase()
	)
}
const numberOption = (
	id: string,
	label: string,
	value: number,
	min: number,
	max: number,
	step = 1,
): SomeCompanionActionInputField => ({ id, type: 'number', label, default: value, min, max, step })
const choices = (items: { id: string; name?: string }[]): DropdownChoice[] => [
	{ id: '', label: 'Select / enter an ID' },
	...items.map(({ id, name }) => ({ id, label: name || id })),
]
const entityOptions = (
	key: string,
	label: string,
	items: DropdownChoice[],
	value = '',
): SomeCompanionActionInputField[] => [
	{ id: key, type: 'dropdown', label, default: value, choices: items },
	{ id: `${key}Id`, type: 'textinput', label: `${label} ID override`, default: '', useVariables: true },
]
const colorOptions = (): SomeCompanionActionInputField[] => [
	numberOption('red', 'Red', 1, 0, 2, 0.01),
	numberOption('green', 'Green', 1, 0, 2, 0.01),
	numberOption('blue', 'Blue', 1, 0, 2, 0.01),
	numberOption('brightness', 'Brightness', 0, -1, 1, 0.01),
	numberOption('contrast', 'Contrast', 1, 0, 2, 0.01),
	numberOption('black', 'Black level', 0, 0, 0.5, 0.01),
	numberOption('hue', 'Hue', 0, -180, 180, 0.01),
	numberOption('saturation', 'Saturation', 1, 0, 2, 0.01),
]
const patternOptions = (perSurface: boolean): SomeCompanionActionInputField[] => [
	{
		id: 'pattern',
		type: 'dropdown',
		label: 'Pattern',
		default: perSurface ? 'inherit' : 'alignment',
		choices: [
			...(perSurface ? [{ id: 'inherit', label: 'Use global pattern' }] : [{ id: 'off', label: 'Return to source' }]),
			...TEST_PATTERN_CHOICES,
		],
	},
	{ id: 'color', type: 'colorpicker', label: 'Colour', default: 0xffffff },
	numberOption('level', 'Level (%)', 100, 0, 100),
	numberOption('spacing', 'Spacing (px)', 32, 8, 256),
	{
		id: 'direction',
		type: 'dropdown',
		label: 'Direction',
		default: 'horizontal',
		choices: [
			{ id: 'horizontal', label: 'Horizontal' },
			{ id: 'vertical', label: 'Vertical' },
		],
	},
	{ id: 'guides', type: 'checkbox', label: 'Guides', default: true },
	{ id: 'isolate', type: 'checkbox', label: 'Isolate pattern', default: true },
]
function pattern(options: Record<string, unknown>): TestPattern {
	const id = text(options.pattern)
	if (!TEST_PATTERN_CHOICES.some((entry) => entry.id === id)) throw new Error('Select a test pattern')
	return {
		enabled: true,
		pattern: id,
		color: rgbHex(options.color),
		level: numeric(options.level, 0, 100),
		spacing: numeric(options.spacing, 8, 256),
		direction: options.direction === 'vertical' ? 'vertical' : 'horizontal',
		guides: options.guides === true,
		isolate: options.isolate === true,
	}
}
export function addFeatureActions(self: ModuleInstance, actions: CompanionActionDefinitions): void {
	const surfaceChoices: DropdownChoice[] = [
		{ id: '__main__', label: 'Main surface' },
		...self.warpLayers
			.filter((layer) => layer.type === 'clone' && layer.id)
			.map((layer) => ({ id: layer.id!, label: layer.name || layer.id! })),
	]
	const surface = () => entityOptions('surface', 'Surface', surfaceChoices, '__main__')
	const clone = () =>
		entityOptions('surface', 'Surface copy', [
			{ id: '', label: 'Select a copy' },
			...surfaceChoices.filter((choice) => choice.id !== '__main__'),
		])
	const source = () => entityOptions('source', 'Secondary source', choices(self.sources?.sources || []))
	const playlists = () => entityOptions('playlist', 'Saved playlist', choices(self.library?.playlists || []))
	const secondaryPlaylists = () =>
		entityOptions(
			'playlist',
			'Playlist',
			[
				{ id: '__current__', label: 'Current working playlist' },
				...(self.library?.playlists || []).map(({ id, name }) => ({ id, label: name })),
			],
			'__current__',
		)
	const request = (options: Record<string, unknown>) => {
		const id = pick(options, 'playlist')
		if (!id) throw new Error('Select a playlist')
		return {
			playlist: id === '__current__' ? { kind: 'current', id: '' } : { kind: 'library', id },
			startIndex: numeric(options.cue, 1, 10000) - 1,
		}
	}
	const secondaryPath = (options: Record<string, unknown>) => {
		const id = pick(options, 'source')
		if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('Select a secondary source')
		return `/api/sources/${encodeURIComponent(id)}`
	}
	const additions: CompanionActionDefinitions = {
		surface_grid: {
			name: 'Surface: Show or hide its output grid',
			options: [
				...surface(),
				{
					id: 'state',
					type: 'dropdown',
					label: 'Grid',
					default: 'on',
					choices: [
						{ id: 'on', label: 'On' },
						{ id: 'off', label: 'Off' },
						{ id: 'toggle', label: 'Toggle' },
					],
				},
			],
			callback: async (event) =>
				self.patchSurface(pick(event.options, 'surface'), (layer) => {
					layer.gridOnOutput =
						event.options.state === 'toggle' ? layer.gridOnOutput === false : event.options.state === 'on'
				}),
		},
		surface_visibility: {
			name: 'Surface: Set visibility by ID',
			options: [...surface(), { id: 'visible', type: 'checkbox', label: 'Visible', default: true }],
			callback: async (event) =>
				self.patchSurface(pick(event.options, 'surface'), (layer) => {
					layer.visible = event.options.visible === true
				}),
		},
		surface_grid_color: {
			name: 'Surface: Grid colour',
			options: [...surface(), { id: 'color', type: 'colorpicker', label: 'Grid colour', default: 0x00ff00 }],
			callback: async (event) =>
				self.patchSurface(pick(event.options, 'surface'), (layer) => {
					layer.gridColor = rgbHex(event.options.color)
				}),
		},
		surface_color: {
			name: 'Surface: Colour correction',
			options: [...surface(), ...colorOptions()],
			callback: async (event) =>
				self.patchSurface(pick(event.options, 'surface'), (layer) => {
					const o = event.options
					layer.surfaceColor = {
						red: numeric(o.red, 0, 2),
						green: numeric(o.green, 0, 2),
						blue: numeric(o.blue, 0, 2),
						brightness: numeric(o.brightness, -1, 1),
						contrast: numeric(o.contrast, 0, 2),
						black: numeric(o.black, 0, 0.5),
						hue: numeric(o.hue, -180, 180),
						saturation: numeric(o.saturation, 0, 2),
					}
				}),
		},
		surface_opacity: {
			name: 'Surface: Opacity',
			options: [...surface(), numberOption('opacity', 'Opacity (%)', 100, 0, 100)],
			callback: async (event) =>
				self.patchSurface(pick(event.options, 'surface'), (layer) => {
					layer.opacity = numeric(event.options.opacity, 0, 100)
				}),
		},
		surface_orientation: {
			name: 'Surface copy: Rotation, mirrors and source crop',
			options: [
				...clone(),
				{
					id: 'rotation',
					type: 'dropdown',
					label: 'Rotation',
					default: 0,
					choices: [0, 90, 180, 270].map((id) => ({ id, label: `${id}°` })),
				},
				{ id: 'flipX', type: 'checkbox', label: 'Mirror horizontally', default: false },
				{ id: 'flipY', type: 'checkbox', label: 'Mirror vertically', default: false },
				...['left', 'top', 'right', 'bottom'].map((id) => numberOption(id, `Crop ${id} (%)`, 0, 0, 99)),
			],
			callback: async (event) =>
				self.patchSurface(
					pick(event.options, 'surface'),
					(layer) => {
						const o = event.options
						const left = numeric(o.left, 0, 99),
							right = numeric(o.right, 0, 99),
							top = numeric(o.top, 0, 99),
							bottom = numeric(o.bottom, 0, 99)
						if (left + right > 99 || top + bottom > 99)
							throw new Error('Combined crop must leave at least 1% of the source')
						const rotation = numeric(o.rotation, 0, 270)
						if (![0, 90, 180, 270].includes(rotation)) throw new Error('Select a quarter-turn rotation')
						layer.sourceRotation = rotation
						layer.sourceFlipX = o.flipX === true
						layer.sourceFlipY = o.flipY === true
						layer.sourceCrop = { left, right, top, bottom }
					},
					true,
				),
		},
		surface_duplicate: {
			name: 'Surface: Duplicate without adding a decoder',
			options: [
				...surface(),
				{ id: 'name', type: 'textinput', label: 'New surface name', default: 'Copy', useVariables: true },
			],
			callback: async (event) => self.duplicateSurface(pick(event.options, 'surface'), text(event.options.name)),
		},
		test_pattern: {
			name: 'Output: Show test pattern or return to source',
			options: patternOptions(false),
			callback: async (event) =>
				self.postCmd(
					'/api/warp/test-pattern',
					event.options.pattern === 'off' ? { enabled: false } : pattern(event.options),
				),
		},
		surface_test_pattern: {
			name: 'Surface copy: Pattern override during calibration',
			options: [...clone(), ...patternOptions(true)],
			callback: async (event) =>
				self.patchSurface(
					pick(event.options, 'surface'),
					(layer) => {
						layer.testPattern = event.options.pattern === 'inherit' ? null : pattern(event.options)
					},
					true,
				),
		},
		playlist_library: {
			name: 'Saved playlist: Load, save, rename, duplicate or undo load',
			options: [
				{
					id: 'operation',
					type: 'dropdown',
					label: 'Operation',
					default: 'load',
					choices: [
						{ id: 'load', label: 'Load and play' },
						{ id: 'save', label: 'Save current working playlist (ID = update existing)' },
						{ id: 'rename', label: 'Rename' },
						{ id: 'duplicate', label: 'Duplicate' },
						{ id: 'undo', label: 'Return to previous playlist' },
					],
				},
				...playlists(),
				{
					id: 'name',
					type: 'textinput',
					label: 'New name (save / rename / duplicate)',
					default: '',
					useVariables: true,
				},
			],
			callback: async (event) => {
				const operation = text(event.options.operation),
					id = pick(event.options, 'playlist'),
					name = text(event.options.name)
				if (!['load', 'save', 'rename', 'duplicate', 'undo'].includes(operation)) throw new Error('Select an operation')
				if (operation !== 'save' && operation !== 'undo' && !id) throw new Error('Select a saved playlist')
				if (['save', 'rename', 'duplicate'].includes(operation) && !name && !(operation === 'save' && id))
					throw new Error('Enter a playlist name')
				await self.postCmd(`/api/playlist-library/${operation}`, { id: operation === 'undo' ? '' : id, name })
			},
		},
		secondary_control: {
			name: 'Secondary source: Play, pause, stop, next, previous or cue',
			options: [
				...source(),
				{
					id: 'operation',
					type: 'dropdown',
					label: 'Transport',
					default: 'play',
					choices: ['play', 'pause', 'stop', 'next', 'previous', 'goto'].map((id) => ({ id, label: id })),
				},
				numberOption('cue', 'Cue number (enabled playable items, starts at 1)', 1, 1, 10000),
			],
			callback: async (event) => {
				const action = text(event.options.operation)
				if (!['play', 'pause', 'stop', 'next', 'previous', 'goto'].includes(action))
					throw new Error('Select a transport action')
				await self.postCmd(`${secondaryPath(event.options)}/control`, {
					action,
					...(action === 'goto' ? { index: numeric(event.options.cue, 1, 10000) - 1 } : {}),
				})
			},
		},
		secondary_benchmark: {
			name: 'Secondary source: Test capacity or cancel test',
			options: [
				{
					id: 'operation',
					type: 'dropdown',
					label: 'Test',
					default: 'start',
					choices: [
						{ id: 'start', label: 'Start capacity test' },
						{ id: 'cancel', label: 'Cancel' },
					],
				},
				...secondaryPlaylists(),
				numberOption('cue', 'Starting cue number', 1, 1, 10000),
			],
			callback: async (event) =>
				self.testSecondaryCapacity(event.options.operation === 'cancel' ? undefined : request(event.options)),
		},
		secondary_create: {
			name: 'Secondary source: Add independent playlist after capacity test',
			options: [
				{ id: 'name', type: 'textinput', label: 'Source name', default: 'Source', useVariables: true },
				...secondaryPlaylists(),
				numberOption('cue', 'Starting cue number', 1, 1, 10000),
				{
					id: 'transition',
					type: 'dropdown',
					label: 'Transition',
					default: 'cut',
					choices: [
						{ id: 'cut', label: 'Cut' },
						{ id: 'fade', label: 'Fade through black' },
					],
				},
				numberOption('fadeMs', 'Fade duration (ms)', 500, 0, 10000),
			],
			callback: async (event) => {
				const name = text(event.options.name)
				if (!name || name.length > 60) throw new Error('Enter a source name (1–60 characters)')
				await self.createSecondary({
					...request(event.options),
					name,
					transition: event.options.transition === 'fade' ? 'fade' : 'cut',
					fadeMs: numeric(event.options.fadeMs, 0, 10000),
				})
			},
		},
		secondary_playlist: {
			name: 'Secondary source: Change playlist and starting cue',
			options: [...source(), ...secondaryPlaylists(), numberOption('cue', 'Starting cue number', 1, 1, 10000)],
			callback: async (event) => self.postCmd(secondaryPath(event.options), request(event.options)),
		},
		secondary_remove: {
			name: 'Secondary source: Remove source and its mapped surfaces',
			options: source(),
			callback: async (event) => self.postCmd(secondaryPath(event.options), undefined, 'DELETE'),
		},
		scene_recall: {
			name: 'Show: Recall a scene',
			options: entityOptions('scene', 'Scene', choices(self.show?.config?.scenes || [])),
			callback: async (event) => {
				const id = pick(event.options, 'scene')
				if (!id) throw new Error('Select a scene')
				await self.postCmd('/api/show/recall', { id })
			},
		},
		cue_arm: {
			name: 'Show: Arm cue',
			options: entityOptions(
				'cue',
				'Cue',
				choices(
					(self.show?.config?.cues || []).map((cue, index) => ({
						id: cue.id,
						name: `Cue ${index + 1} · ${self.show?.config?.scenes?.find((scene) => scene.id === cue.sceneId)?.name || cue.sceneId}`,
					})),
				),
			),
			callback: async (event) => {
				const id = pick(event.options, 'cue')
				if (!id) throw new Error('Select a cue')
				await self.postCmd('/api/show/arm', { id })
			},
		},
		cue_go: { name: 'Show: GO armed / next cue', options: [], callback: async () => self.postCmd('/api/show/go') },
		show_fallback: {
			name: 'Show: Test fallback, return to live or cancel',
			options: [
				{
					id: 'operation',
					type: 'dropdown',
					label: 'Fallback',
					default: 'return',
					choices: [
						{ id: 'test', label: 'Test fallback' },
						{ id: 'return', label: 'Return to live' },
						{ id: 'cancel', label: 'Cancel' },
					],
				},
			],
			callback: async (event) => {
				const op = text(event.options.operation)
				if (!['test', 'return', 'cancel'].includes(op)) throw new Error('Select an operation')
				await self.postCmd(`/api/show/failover/${op}`)
			},
		},
		playlist_shuffle_set: {
			name: 'Playlist: Enable or disable shuffle',
			options: [{ id: 'enabled', type: 'checkbox', label: 'Shuffle', default: true }],
			callback: async (event) =>
				self.postCmd('/api/playlist/settings', { shuffleMode: event.options.enabled === true }),
		},
		playlist_seek: {
			name: 'Playlist: Seek to position',
			options: [numberOption('seconds', 'Position (seconds)', 0, 0, 864000)],
			callback: async (event) =>
				self.postCmd('/api/playlist/seek', {
					positionMs: Math.round(numeric(event.options.seconds, 0, 864000) * 1000),
				}),
		},
	}
	Object.assign(actions, additions)
}

export function addFeatureFeedbacks(self: ModuleInstance, feedbacks: CompanionFeedbackDefinitions): void {
	const feedbackEntity = (
		key: string,
		label: string,
		entries: DropdownChoice[],
		value = '',
	): SomeCompanionFeedbackInputField[] => [
		{ id: key, type: 'dropdown', label, default: value, choices: entries },
		{ id: `${key}Id`, type: 'textinput', label: `${label} ID override`, default: '', useVariables: true },
	]
	const surfaceOptions = feedbackEntity(
		'surface',
		'Surface',
		[
			{ id: '__main__', label: 'Main' },
			...self.warpLayers
				.filter((layer) => layer.type === 'clone' && layer.id)
				.map((layer) => ({ id: layer.id!, label: layer.name || layer.id! })),
		],
		'__main__',
	)

	const style = { bgcolor: combineRgb(34, 197, 94), color: combineRgb(0, 0, 0) }
	const additions: CompanionFeedbackDefinitions = {
		surface_grid_enabled: {
			name: 'Surface: Output grid is enabled',
			type: 'boolean',
			defaultStyle: style,
			options: [...surfaceOptions],
			callback: (event: { options: Record<string, unknown> }) => {
				const layer = self.getSurface(pick(event.options, 'surface'))
				return self.isConnected && !!layer && videoSurface(layer) && layer.gridOnOutput !== false
			},
		},
		surface_grid_color_matches: {
			name: 'Surface: Grid colour matches',
			type: 'boolean',
			defaultStyle: style,
			options: [...surfaceOptions, { id: 'color', type: 'colorpicker', label: 'Colour', default: 0x00ff00 }],
			callback: (event: { options: Record<string, unknown> }) => {
				const layer = self.getSurface(pick(event.options, 'surface'))
				return (
					self.isConnected &&
					!!layer &&
					videoSurface(layer) &&
					(text(layer.gridColor) || '#00FF00').toUpperCase() === rgbHex(event.options.color)
				)
			},
		},
		secondary_state: {
			name: 'Secondary source: Transport state matches',
			type: 'boolean',
			defaultStyle: style,
			options: [
				...feedbackEntity('source', 'Secondary source', choices(self.sources?.sources || [])),
				{
					id: 'state',
					type: 'dropdown',
					label: 'State',
					default: 'playing',
					choices: ['playing', 'paused', 'stopped', 'error'].map((id) => ({ id, label: id })),
				},
			],
			callback: (event: { options: Record<string, unknown> }) =>
				self.isConnected &&
				self.sources?.sources?.some(
					(source) =>
						source.id === pick(event.options, 'source') &&
						(event.options.state === 'error' ? !!source.lastError : source.state === event.options.state),
				) === true,
		},
		saved_playlist_active: {
			name: 'Saved playlist is active',
			type: 'boolean',
			defaultStyle: style,
			options: feedbackEntity('playlist', 'Saved playlist', choices(self.library?.playlists || [])),
			callback: (event: { options: Record<string, unknown> }) =>
				self.isConnected &&
				!!pick(event.options, 'playlist') &&
				self.library?.activeId === pick(event.options, 'playlist'),
		},
		saved_playlist_modified: {
			name: 'Working playlist has unsaved changes',
			type: 'boolean',
			defaultStyle: { bgcolor: combineRgb(245, 158, 11) },
			options: [],
			callback: () => self.isConnected && self.library?.modified === true,
		},
		test_pattern_active: {
			name: 'Calibration pattern is active',
			type: 'boolean',
			defaultStyle: { bgcolor: combineRgb(245, 158, 11) },
			options: [],
			callback: () => self.isConnected && self.status?.warp?.testPattern?.enabled === true,
		},
		source_benchmark_running: {
			name: 'Secondary capacity test is running',
			type: 'boolean',
			defaultStyle: style,
			options: [],
			callback: () => self.isConnected && self.sources?.benchmark?.running === true,
		},
		source_benchmark_verdict: {
			name: 'Secondary capacity verdict matches',
			type: 'boolean',
			defaultStyle: style,
			options: [
				{
					id: 'verdict',
					type: 'dropdown',
					label: 'Verdict',
					default: 'ok',
					choices: ['ok', 'limit', 'insufficient', 'blocked'].map((id) => ({ id, label: id })),
				},
			],
			callback: (event: { options: Record<string, unknown> }) =>
				self.isConnected &&
				self.sources?.benchmark?.phase === 'done' &&
				self.sources.benchmark.result?.verdict === event.options.verdict,
		},
		show_scene_active: {
			name: 'Show: Scene is active',
			type: 'boolean',
			defaultStyle: style,
			options: feedbackEntity('scene', 'Scene', choices(self.show?.config?.scenes || [])),
			callback: (event) =>
				self.isConnected &&
				!!pick(event.options, 'scene') &&
				self.show?.status?.activeScene === pick(event.options, 'scene'),
		},
		show_cue_armed: {
			name: 'Show: Cue is armed',
			type: 'boolean',
			defaultStyle: style,
			options: feedbackEntity(
				'cue',
				'Cue',
				choices((self.show?.config?.cues || []).map((cue) => ({ id: cue.id, name: cue.id }))),
			),
			callback: (event) =>
				self.isConnected && !!pick(event.options, 'cue') && self.show?.status?.armedCue === pick(event.options, 'cue'),
		},
		show_fallback_active: {
			name: 'Show fallback is active',
			type: 'boolean',
			defaultStyle: { bgcolor: combineRgb(220, 38, 38) },
			options: [],
			callback: () => self.isConnected && self.show?.status?.fallbackActive === true,
		},
		mqtt_connected: {
			name: 'MQTT broker is connected',
			type: 'boolean',
			defaultStyle: style,
			options: [],
			callback: () => self.isConnected && self.status?.control?.mqtt?.connected === true,
		},
	}
	Object.assign(feedbacks, additions)
}

export function featureVariables(self: ModuleInstance): Record<string, string | number | boolean> {
	const values: Record<string, string | number | boolean> = {
		saved_playlist_id: self.library?.activeId || '',
		saved_playlist_modified: self.library?.modified === true,
		saved_playlist_count: self.library?.playlists?.length || 0,
		saved_playlist_last_error: self.library?.lastError || '',
		show_busy: self.show?.status?.busy === true,
		show_last_error: self.show?.status?.lastError || '',
		source_benchmark_progress: Math.round(safeNumber(self.sources?.benchmark?.progress) * 100),
		secondary_source_count: self.sources?.sources?.length || 0,
		source_benchmark_running: self.sources?.benchmark?.running === true,
		source_benchmark_verdict: self.sources?.benchmark?.result?.verdict || '',
		active_scene: self.show?.status?.activeScene || '',
		armed_cue: self.show?.status?.armedCue || '',
		current_cue: self.show?.status?.currentCue || '',
		show_fallback_active: self.show?.status?.fallbackActive === true,
		test_pattern_active: self.status?.warp?.testPattern?.enabled === true,
		test_pattern: self.status?.warp?.testPattern?.pattern || '',
		mqtt_state: self.status?.control?.mqtt?.state || '',
		mqtt_connected: self.status?.control?.mqtt?.connected === true,
		surface_ids: self.warpLayers
			.filter(videoSurface)
			.map((layer) => layer.id)
			.filter(Boolean)
			.join(', '),
		main_grid_color: String(self.getSurface('__main__')?.gridColor || '#00FF00'),
	}
	for (let i = 0; i < 4; i++) {
		const source = self.sources?.sources?.[i]
		const prefix = `source_${i + 1}_`
		Object.assign(values, {
			[`${prefix}id`]: source?.id || '',
			[`${prefix}name`]: source?.name || '',
			[`${prefix}state`]: source?.state || '',
			[`${prefix}item`]: source?.item || '',
			[`${prefix}cue`]: source ? safeNumber(source.index) + 1 : 0,
			[`${prefix}playlist_id`]: source?.playlist?.id || '',
			[`${prefix}error`]: source?.lastError || '',
		})
	}
	return values
}
