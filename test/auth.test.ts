/* eslint-disable @typescript-eslint/unbound-method -- Companion methods are Vitest spies; assertions do not invoke them unbound. */
import { createServer, type Server } from 'node:http'
import { once } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstanceStatus } from '@companion-module/base'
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

const servers: Server[] = [],
	instances: ModuleInstance[] = []

/** QMapper with an admin PIN: every API answers 401 without the session cookie, as AdminAuth does. */
async function pinProtected(pin = '2468') {
	const state = { token: 'v1.111.aaa', logins: 0, unauthorized: 0, pinHeaders: 0, posts: [] as string[] }
	const server = createServer((request, response) => {
		const chunks: Buffer[] = []
		request.on('data', (chunk: Buffer) => chunks.push(chunk))
		request.on('end', () => {
			response.setHeader('Content-Type', 'application/json')
			if (request.headers['x-qmapper-pin']) state.pinHeaders++
			if (request.url === '/api/auth/login' && request.method === 'POST') {
				state.logins++
				const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { pin?: string }
				if (body.pin !== pin) {
					response.statusCode = 401
					response.end('{"success":false,"ok":false,"error":"auth_wrong_pin"}')
					return
				}
				response.setHeader(
					'Set-Cookie',
					`qmapper_admin=${state.token}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`,
				)
				response.end('{"success":true}')
				return
			}
			if (request.headers.cookie !== `qmapper_admin=${state.token}`) {
				state.unauthorized++
				response.statusCode = 401
				response.end('{"success":false,"ok":false,"error":"auth_required"}')
				return
			}
			if (request.method === 'POST') {
				state.posts.push(String(request.url))
				response.end('{"success":true}')
				return
			}
			response.end(
				request.url === '/api/status'
					? JSON.stringify({ status: 'running', playlist: { isPlaying: true, current: { filename: 'A.mov' } } })
					: '{}',
			)
		})
	})
	server.listen(0, '127.0.0.1')
	servers.push(server)
	await once(server, 'listening')
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('Fixture failed')
	return { port: address.port, state }
}
async function start(port: number, pin?: string) {
	const value = new ModuleInstance({})
	instances.push(value)
	await value.init({ host: '127.0.0.1', port, pollInterval: 10000, animate: false }, false, { pin })
	return value
}
afterEach(async () => {
	for (const value of instances.splice(0)) await value.destroy()
	for (const server of servers.splice(0)) {
		server.closeAllConnections()
		await new Promise<void>((resolve) => server.close(() => resolve()))
	}
})

describe('admin PIN (QMapper 2026.12)', () => {
	it('signs in once, then reuses the session for polls and commands without resending the PIN', async () => {
		const { port, state } = await pinProtected()
		const value = await start(port, '2468')
		await vi.waitFor(() => expect(value.isConnected).toBe(true))
		await value.refreshState()
		await value.postCmd('/api/playlist/play')
		await value.refreshState()
		expect(state.logins).toBe(1)
		expect(state.pinHeaders).toBe(0)
		expect(state.posts).toEqual(['/api/playlist/play'])
		expect(value.authState).toBe('signed_in')
	})
	it('signs in again when the session is no longer valid (PIN changed on the device)', async () => {
		const { port, state } = await pinProtected()
		const value = await start(port, '2468')
		await vi.waitFor(() => expect(value.isConnected).toBe(true))
		state.token = 'v1.222.bbb'
		await value.postCmd('/api/playlist/next')
		expect(state.logins).toBe(2)
		expect(state.posts).toEqual(['/api/playlist/next'])
	})
	it('explains a missing PIN as a configuration problem without trying to sign in', async () => {
		const { port, state } = await pinProtected()
		const value = await start(port)
		await vi.waitFor(() =>
			expect(value.updateStatus).toHaveBeenCalledWith(InstanceStatus.BadConfig, expect.stringContaining('admin PIN')),
		)
		expect(value.isConnected).toBe(false)
		expect(state.logins).toBe(0)
		expect(value.authState).toBe('pin_required')
	})
	it('never repeats a rejected PIN, so polling cannot lock the computer out', async () => {
		const { port, state } = await pinProtected()
		const value = await start(port, '1111')
		await vi.waitFor(() =>
			expect(value.updateStatus).toHaveBeenCalledWith(InstanceStatus.BadConfig, expect.stringContaining('rejected')),
		)
		await value.refreshState()
		await value.refreshState()
		await expect(value.postCmd('/api/playlist/play')).rejects.toThrow('rejected')
		expect(state.logins).toBe(1)
		expect(state.posts).toEqual([])
		expect(vi.mocked(value.log).mock.calls.filter(([level]) => level === 'warn')).toHaveLength(1)
	})
})
