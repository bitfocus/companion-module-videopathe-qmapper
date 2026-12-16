/* eslint-disable @typescript-eslint/unbound-method -- Companion methods are Vitest spies; assertions do not invoke them unbound. */
import { createServer, type Server } from 'node:http'
import { once } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CompanionOptionValues } from '@companion-module/base'
vi.mock('@companion-module/base', async (original) => ({
	...(await original<typeof import('@companion-module/base')>()),
	runEntrypoint: vi.fn(),
	InstanceBase: class {
		log = vi.fn()
		updateStatus = vi.fn()
		checkFeedbacks = vi.fn()
		setVariableValues = vi.fn()
		setVariableDefinitions = vi.fn()
		setActionDefinitions = vi.fn()
		setFeedbackDefinitions = vi.fn()
		setPresetDefinitions = vi.fn()
	},
}))
import { ModuleInstance } from '../src/main.js'
import { HttpStatusError } from '../src/api.js'
import type { WarpLayer } from '../src/state.js'
const servers: Server[] = [],
	instances: ModuleInstance[] = []
async function fixture() {
	let layers: WarpLayer[] = [
		{
			id: 'surface-a',
			type: 'main',
			name: 'Main',
			points: [{ x: 13, y: 27 }],
			softEdge: { left: 19 },
			gridColor: '#00FF00',
		},
		{ id: 'copy-a', type: 'clone', name: 'Face', sourceId: 'src-a', gridColor: '#0000FF', visible: true },
	]
	const requests: { method?: string; path?: string; body?: unknown }[] = []
	const sources = [{ id: 'src-a', name: 'Second playlist', state: 'paused', index: 2, count: 7 }]
	const server = createServer((request, response) => {
		const chunks: Buffer[] = []
		request.on('data', (chunk: Buffer) => chunks.push(chunk))
		request.on('end', () => {
			const body: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined
			requests.push({ method: request.method, path: request.url, body })
			response.setHeader('Content-Type', 'application/json')
			if (request.method === 'GET') {
				const payload =
					request.url === '/api/status'
						? {
								status: 'running',
								playlist: { isPlaying: false, current: { filename: 'Primary.mov', currentIndex: 0 } },
								warp: { gridVisible: false },
							}
						: request.url === '/api/playlist/status'
							? { isPlaying: false, currentPosition: 250, duration: 1000 }
							: request.url === '/api/warp'
								? { layers }
								: request.url === '/api/blackout'
									? { isBlackout: false }
									: request.url === '/api/language'
										? { language: 'fr' }
										: request.url === '/api/playlist-library'
											? { playlists: [{ id: 'bank-a', name: 'Playlist B' }], activeId: 'bank-a' }
											: request.url === '/api/sources'
												? { sources }
												: request.url === '/api/show'
													? {
															config: { scenes: [{ id: 'scene-a', name: 'Opening' }], cues: [] },
															status: { busy: false },
														}
													: undefined
				if (payload) {
					response.end(JSON.stringify(payload))
					return
				}
			}
			if (request.url === '/api/warp' && request.method === 'POST') {
				layers = (body as { layers: WarpLayer[] }).layers
				response.end('{"success":true}')
				return
			}
			if (request.url === '/api/sources/src-a/control' && request.method === 'POST') {
				const command = body as { action: string }
				if (command.action === 'play') sources[0].state = 'playing'
				response.end('{"id":"src-a","state":"playing"}')
				return
			}
			response.statusCode = 400
			response.end('{"success":false,"error":"Unknown command"}')
		})
	})
	server.listen(0, '127.0.0.1')
	servers.push(server)
	await once(server, 'listening')
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('Fixture failed')
	const value = new ModuleInstance({})
	instances.push(value)
	await value.init({ host: '127.0.0.1', port: address.port, pollInterval: 10000, animate: false })
	await vi.waitFor(() => expect(value.isConnected).toBe(true))
	const press = async (id: string, options: CompanionOptionValues) => {
		const definitions = vi.mocked(value.setActionDefinitions).mock.calls.at(-1)![0]
		const action = definitions[id]!
		const defaults = Object.fromEntries(
			action.options.map((field) => [field.id, 'default' in field ? field.default : undefined]),
		)
		await action.callback(
			{ options: { ...defaults, ...options } } as Parameters<typeof action.callback>[0],
			{} as Parameters<typeof action.callback>[1],
		)
	}
	return { value, requests, press, layers: () => layers, sources }
}
afterEach(async () => {
	for (const value of instances.splice(0)) await value.destroy()
	for (const server of servers.splice(0)) {
		server.closeAllConnections()
		await new Promise<void>((resolve) => server.close(() => resolve()))
	}
})
describe('real HTTP against an isolated QMapper protocol fixture', () => {
	it('only reads on connection, then applies grid colour to the selected surface without changing geometry', async () => {
		const { requests, press, layers } = await fixture()
		expect(requests.every(({ method }) => method === 'GET')).toBe(true)
		const before = structuredClone(layers())
		await press('surface_grid_color', { surface: 'copy-a', color: 0xff0000 })
		expect(layers()[0]).toEqual(before[0])
		expect(layers()[1]).toEqual({ ...before[1], gridColor: '#FF0000' })
		expect(requests.find(({ method }) => method === 'POST')).toMatchObject({ path: '/api/warp' })
	})
	it('routes secondary playback over HTTP independently of the primary playlist', async () => {
		const { press, sources, requests, value } = await fixture()
		await press('secondary_control', { source: 'src-a', operation: 'play' })
		expect(sources[0].state).toBe('playing')
		expect(requests.some(({ path }) => path === '/api/playlist/play')).toBe(false)
		expect(value.status?.playlist?.current?.filename).toBe('Primary.mov')
	})
	it('turns a server rejection into a typed action error while keeping the connection online', async () => {
		const { value } = await fixture()
		await expect(value.postCmd('/api/no-such-action')).rejects.toBeInstanceOf(HttpStatusError)
		expect(value.isConnected).toBe(true)
	})
})
