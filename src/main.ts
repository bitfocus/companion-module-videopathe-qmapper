import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import {
	InstanceBase,
	InstanceStatus,
	type CompanionVariableValues,
	type SomeCompanionConfigField,
	runEntrypoint,
} from '@companion-module/base'
import { AuthError, buildBaseUrl, fetchJson, postCommand, signIn, HttpStatusError, TransportError } from './api.js'
import { UpdateActions } from './actions.js'
import { GetConfigFields, HOST_REGEX, type ModuleConfig, type ModuleSecrets } from './config.js'
import { UpdateFeedbacks } from './feedbacks.js'
import { UpdatePresets } from './presets.js'
import {
	clampNumber,
	findLayerByName,
	mainLayer,
	namedLayers,
	progressRatio,
	safeNumber,
	isObject,
	videoSurface,
	type QMapperStatus,
	type WarpLayer,
	type PlaylistLibrary,
	type SourcesState,
	type ShowState,
	type VolumeState,
	type HotspotState,
	type InterfacesState,
	type DeviceState,
	type WatchdogState,
	type DistributionState,
	type DmxState,
	type ScheduleState,
} from './state.js'
import { UpgradeScripts } from './upgrades.js'
import { buildVariableValues, UpdateVariableDefinitions } from './variables.js'

// Progress bar and blackout pulse: 4 refreshes a second, only while playing or blacked out.
const ANIMATION_INTERVAL_MS = 250
const AUXILIARY_INTERVAL_MS = 5000
// Slow reads: the interface catalogue (it also lists media and devices), the schedule, the media
// distribution (every 5 s while one runs) and the DMX input (every 5 s while it is enabled).
const SLOW_INTERVAL_MS = 15000
const CONFIG_MESSAGE =
	'Enter the Android device IP address or hostname, without http:// or :port, and a port from 1 to 65535'
const PIN_MISSING = 'QMapper asks for its admin PIN: enter it in this connection’s settings'
const PIN_REJECTED = 'QMapper rejected the admin PIN: correct it in this connection’s settings'
const HOST_PATTERN = new RegExp(HOST_REGEX.slice(1, -1))

/** Error text of a refused command: QMapper's message, its error code, or the first failed device of an interface. */
function rejection(result: Record<string, unknown>): string {
	if (typeof result.error === 'string' && result.error) return result.error
	if (typeof result.message === 'string' && result.message) return result.message
	if (Array.isArray(result.results)) {
		const failed = result.results.find((entry) => isObject(entry) && entry.ok === false) as
			| Record<string, unknown>
			| undefined
		if (failed) {
			const device = [failed.label, failed.target].find((entry) => typeof entry === 'string' && entry) as
				| string
				| undefined
			const reason = typeof failed.error === 'string' && failed.error ? failed.error : 'failed'
			return `${device ?? 'device'}: ${reason}`
		}
	}
	return 'Command rejected'
}

/** open: no PIN asked so far; signed_in: session from the PIN; the rest stop the connection. */
export type AuthState = 'open' | 'signed_in' | 'pin_required' | 'wrong_pin' | 'locked'

export class ModuleInstance extends InstanceBase<ModuleConfig, ModuleSecrets> {
	config!: ModuleConfig
	status: QMapperStatus | undefined
	warpLayers: WarpLayer[] = []
	library: PlaylistLibrary | undefined
	sources: SourcesState | undefined
	show: ShowState | undefined
	volume: VolumeState | undefined
	hotspot: HotspotState | undefined
	interfaces: InterfacesState | undefined
	interfacesSampledAt = 0
	device: DeviceState | undefined
	watchdog: WatchdogState | undefined
	distribution: DistributionState | undefined
	dmx: DmxState | undefined
	schedule: ScheduleState | undefined
	authState: AuthState = 'open'
	blackout = false
	language = ''
	lastError: string | null = null
	pulsePhase = 0.5
	private pin = ''
	private authCookie = ''
	private authRetryAt = 0
	private signingIn: Promise<void> | undefined
	private loggedAuthProblem: AuthState | '' = ''
	private slowDue = 0
	private definitionsSignature = ''
	private benchmarkKey: string | undefined
	private pollTimer: NodeJS.Timeout | undefined
	private animationTimer: NodeJS.Timeout | undefined
	private pollInFlight = false
	private abortController = new AbortController()
	private readonly actionLifecycle = new AsyncLocalStorage<AbortController>()
	private mutationQueue: Promise<void> = Promise.resolve()
	private connected = false
	private failures = 0
	private auxiliaryDue = 0
	private unsupported = new Set<string>()
	private optionalErrors = new Set<string>()
	private connectionStatus: InstanceStatus | undefined
	private connectionMessage = ''
	private sentVariables: CompanionVariableValues = {}
	private lastPositionMs = 0
	private lastDurationMs = 0
	private lastPollAt = 0
	private lastPlaying = false

	constructor(internal: unknown) {
		super(internal)
	}
	get isConnected(): boolean {
		return this.connected
	}
	async init(config: ModuleConfig, _isFirstInit = false, secrets?: ModuleSecrets): Promise<void> {
		this.config = config
		this.pin = String(secrets?.pin ?? '').trim()
		this.updateActions()
		this.updateFeedbacks()
		this.updatePresets()
		UpdateVariableDefinitions(this)
		this.pushVariables()
		this.startPolling()
		this.startAnimation()
	}
	async destroy(): Promise<void> {
		this.abortController.abort()
		this.stopPolling()
		this.stopAnimation()
	}
	async configUpdated(config: ModuleConfig, secrets?: ModuleSecrets): Promise<void> {
		this.abortController.abort()
		this.stopPolling()
		this.stopAnimation()
		this.abortController = new AbortController()
		this.pollInFlight = false
		this.config = config
		this.pin = String(secrets?.pin ?? '').trim()
		this.authCookie = ''
		this.authState = 'open'
		this.authRetryAt = 0
		this.signingIn = undefined
		this.loggedAuthProblem = ''
		this.status = undefined
		this.warpLayers = []
		this.library = undefined
		this.sources = undefined
		this.show = undefined
		this.volume = undefined
		this.hotspot = undefined
		this.interfaces = undefined
		this.interfacesSampledAt = 0
		this.device = undefined
		this.watchdog = undefined
		this.distribution = undefined
		this.dmx = undefined
		this.schedule = undefined
		this.slowDue = 0
		this.connected = false
		this.blackout = false
		this.language = ''
		this.lastError = null
		this.lastPlaying = false
		this.lastPollAt = 0
		this.lastDurationMs = 0
		this.lastPositionMs = 0
		this.failures = 0
		this.auxiliaryDue = 0
		this.benchmarkKey = undefined
		this.unsupported.clear()
		this.optionalErrors.clear()
		this.definitionsSignature = ''
		this.sentVariables = {}
		this.connectionStatus = undefined
		this.updateActions()
		this.updateFeedbacks()
		this.updatePresets()
		this.pushVariables()
		this.checkFeedbacks()
		this.startPolling()
		this.startAnimation()
	}
	getConfigFields(): SomeCompanionConfigField[] {
		return GetConfigFields()
	}
	updateActions(): void {
		UpdateActions(this)
	}
	updateFeedbacks(): void {
		UpdateFeedbacks(this)
	}
	updatePresets(): void {
		UpdatePresets(this)
	}
	getBaseUrl(): string {
		return this.hasValidConfig() ? buildBaseUrl(this.config.host, this.config.port) : ''
	}
	private hasValidConfig(): boolean {
		const host = this.config?.host?.trim()
		const port = this.config?.port
		if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !HOST_PATTERN.test(host)) return false
		try {
			const url = new URL(buildBaseUrl(host, port))
			return !!url.hostname && !url.username && !url.password && url.pathname === '/'
		} catch {
			return false
		}
	}
	private setStatus(status: InstanceStatus, message = ''): void {
		if (this.connectionStatus === status && this.connectionMessage === message) return
		this.connectionStatus = status
		this.connectionMessage = message
		this.updateStatus(status, message || undefined)
	}
	private startPolling(): void {
		if (!this.hasValidConfig()) {
			this.setStatus(InstanceStatus.BadConfig, CONFIG_MESSAGE)
			return
		}
		this.setStatus(InstanceStatus.Connecting)
		void this.refreshState()
	}
	private schedulePoll(): void {
		this.stopPolling()
		if (!this.hasValidConfig() || this.abortController.signal.aborted) return
		const normal = clampNumber(safeNumber(this.config.pollInterval, 1000), 250, 10000)
		const delay = this.failures ? Math.max(normal, Math.min(60000, 1000 * 2 ** Math.min(6, this.failures - 1))) : normal
		this.pollTimer = setTimeout(() => {
			this.pollTimer = undefined
			void this.refreshState()
		}, delay)
	}
	private stopPolling(): void {
		clearTimeout(this.pollTimer)
		this.pollTimer = undefined
	}
	private active(controller: AbortController): boolean {
		return controller === this.abortController && !controller.signal.aborted
	}
	private assertActive(controller: AbortController): void {
		if (!this.active(controller)) throw new Error('Action cancelled: connection changed or module stopped')
	}
	/** Session cookie after signing in with the admin PIN; nothing otherwise. */
	private authHeaders(): Record<string, string> {
		return this.authCookie ? { Cookie: this.authCookie } : {}
	}
	/**
	 * Runs a request; when QMapper answers 401 (admin PIN set on the device), signs in once with the
	 * configured PIN and repeats it. A missing or rejected PIN becomes an AuthError.
	 */
	private async authorized<T>(
		controller: AbortController,
		run: (headers: Record<string, string>) => Promise<T>,
	): Promise<T> {
		const sent = this.authCookie
		try {
			return await run(this.authHeaders())
		} catch (error) {
			if (!(error instanceof HttpStatusError) || error.status !== 401 || !this.active(controller)) throw error
			// Another request may have signed in meanwhile.
			if (!this.authCookie || this.authCookie === sent) await this.authenticate(controller)
			this.assertActive(controller)
			return run(this.authHeaders())
		}
	}
	private async authenticate(controller: AbortController): Promise<void> {
		this.authCookie = ''
		if (!this.pin) {
			this.authState = 'pin_required'
			throw new AuthError(PIN_MISSING)
		}
		// Never repeat a rejected PIN: each attempt counts towards QMapper's lockout of this computer.
		if (this.authState === 'wrong_pin') throw new AuthError(PIN_REJECTED)
		if (Date.now() < this.authRetryAt) throw new AuthError(this.lockedMessage())
		this.signingIn ??= (async () => {
			try {
				this.authCookie = await signIn(this.getBaseUrl(), this.pin, controller.signal)
				if (!this.active(controller)) return
				this.authState = this.authCookie ? 'signed_in' : 'open'
				this.log(
					'info',
					this.authCookie ? 'Signed in to QMapper with the admin PIN' : 'QMapper no longer asks for a PIN',
				)
			} catch (error) {
				if (!this.active(controller) || !(error instanceof HttpStatusError)) throw error
				if (error.code === 'auth_locked' || error.status === 429) {
					this.authState = 'locked'
					this.authRetryAt = Date.now() + Math.max(30, error.retryAfter) * 1000
					throw new AuthError(this.lockedMessage())
				}
				if (error.code === 'auth_wrong_pin' || error.status === 401) {
					this.authState = 'wrong_pin'
					throw new AuthError(PIN_REJECTED)
				}
				throw error
			}
		})().finally(() => {
			this.signingIn = undefined
		})
		await this.signingIn
	}
	private lockedMessage(): string {
		const seconds = Math.max(1, Math.ceil((this.authRetryAt - Date.now()) / 1000))
		return `QMapper paused PIN attempts after several errors: retrying in ${seconds} s`
	}
	private async optional<T>(path: string, controller: AbortController): Promise<T | undefined> {
		if (this.unsupported.has(path)) return undefined
		try {
			const value = await fetchJson<T>(`${this.getBaseUrl()}${path}`, {
				signal: controller.signal,
				headers: this.authHeaders(),
			})
			if (!this.active(controller)) return undefined
			this.optionalErrors.delete(path)
			return value
		} catch (error) {
			if (!this.active(controller)) return undefined
			if (error instanceof HttpStatusError && error.status === 404) this.unsupported.add(path)
			if (!this.optionalErrors.has(path)) {
				this.optionalErrors.add(path)
				this.log('debug', `${path} is unavailable; existing controls remain usable`)
			}
			return undefined
		}
	}
	async refreshState(forceAuxiliary = false, forceSlow = false): Promise<void> {
		if (this.abortController.signal.aborted || !this.hasValidConfig()) return
		if (forceAuxiliary) this.auxiliaryDue = 0
		if (forceSlow) this.slowDue = 0
		if (this.pollInFlight) return
		this.pollInFlight = true
		const controller = this.abortController
		try {
			// Probe the canonical endpoint alone before opening secondary reads.
			const response = await this.authorized(controller, async (headers) =>
				fetchJson<unknown>(`${this.getBaseUrl()}/api/status`, { signal: controller.signal, headers }),
			)
			if (!this.active(controller)) return
			if (
				!isObject(response) ||
				(response.status !== 'running' && !isObject(response.playlist) && !isObject(response.system))
			)
				throw new Error('Invalid QMapper status response')
			const status = response as QMapperStatus
			const statusSampledAt = Date.now()
			const playback = await this.optional<QMapperStatus['playlist']>('/api/playlist/status', controller)
			if (!this.active(controller)) return
			const playbackSampledAt = isObject(playback) ? Date.now() : statusSampledAt
			let warp: { layers?: WarpLayer[] } | undefined
			if (Date.now() >= this.auxiliaryDue) {
				this.auxiliaryDue = Date.now() + AUXILIARY_INTERVAL_MS
				const readSlow = Date.now() >= this.slowDue
				if (readSlow) this.slowDue = Date.now() + SLOW_INTERVAL_MS
				const readDistribution = readSlow || this.distribution?.job?.running === true
				const readDmx = readSlow || this.dmx?.config?.enabled === true
				const skip = Promise.resolve(undefined)
				const [mapping, blackout, language, library, sources, show, volume, hotspot, interfaces] = await Promise.all([
					this.optional<{ layers?: WarpLayer[] }>('/api/warp', controller),
					this.optional<{ isBlackout?: boolean }>('/api/blackout', controller),
					this.optional<{ language?: string }>('/api/language', controller),
					this.optional<PlaylistLibrary>('/api/playlist-library', controller),
					this.optional<SourcesState>('/api/sources', controller),
					this.optional<ShowState>('/api/show', controller),
					this.optional<VolumeState>('/api/remote/volume', controller),
					this.optional<HotspotState>('/api/hotspot', controller),
					readSlow ? this.optional<InterfacesState>('/api/panel', controller) : skip,
				])
				if (!this.active(controller)) return
				const interfacesSampledAt = Date.now()
				const [device, watchdog, distribution, dmx, schedule] = await Promise.all([
					this.optional<DeviceState>('/api/panel/state-local', controller),
					this.optional<WatchdogState>('/api/watchdog', controller),
					readDistribution ? this.optional<DistributionState>('/api/distribute', controller) : skip,
					readDmx ? this.optional<DmxState>('/api/dmx', controller) : skip,
					readSlow ? this.optional<ScheduleState>('/api/schedule', controller) : skip,
				])
				if (!this.active(controller)) return
				if (isObject(device)) this.device = device
				if (isObject(watchdog)) this.watchdog = watchdog
				if (isObject(distribution)) this.distribution = distribution
				if (isObject(dmx)) this.dmx = dmx
				if (isObject(schedule)) this.schedule = schedule
				warp = mapping
				if (typeof blackout?.isBlackout === 'boolean') this.blackout = blackout.isBlackout
				if (typeof language?.language === 'string') this.language = language.language
				if (isObject(library) && Array.isArray(library.playlists)) this.library = library
				if (isObject(sources) && Array.isArray(sources.sources)) this.sources = sources
				if (isObject(show) && isObject(show.config)) this.show = show
				if (isObject(volume) && typeof volume.level === 'number') this.volume = volume
				if (isObject(hotspot) && typeof hotspot.enabled === 'boolean') this.hotspot = hotspot
				if (isObject(interfaces) && isObject(interfaces.config) && Array.isArray(interfaces.config.panels)) {
					// Keep what the module uses: the catalogue also lists media, devices and choices.
					const { config, access, status } = interfaces as InterfacesState
					this.interfaces = {
						config,
						access: isObject(access) ? access : undefined,
						status: isObject(status) ? status : undefined,
					}
					this.interfacesSampledAt = interfacesSampledAt
				}
			}
			// Keep aggregate current-item metadata: /playlist/status omits it.
			this.status = {
				...status,
				playlist: { ...status.playlist, ...(isObject(playback) ? playback : {}), current: status.playlist?.current },
			}
			if (Array.isArray(warp?.layers) && warp.layers.every(isObject)) this.warpLayers = warp.layers
			this.lastPositionMs = safeNumber(this.status.playlist?.currentPosition)
			this.lastDurationMs = safeNumber(this.status.playlist?.duration)
			this.lastPlaying = this.status.playlist?.isPlaying === true
			this.lastPollAt = playbackSampledAt
			if (this.failures) {
				this.unsupported.clear()
				this.optionalErrors.clear()
				this.log('info', 'QMapper connection restored')
			}
			this.connected = true
			this.lastError = null
			this.failures = 0
			if (this.authState !== 'signed_in') this.authState = 'open'
			this.loggedAuthProblem = ''
			this.setStatus(InstanceStatus.Ok)
			this.refreshDefinitions()
			this.pushVariables()
			this.checkFeedbacks()
		} catch (error) {
			if (this.active(controller)) this.connectionFailure(error)
		} finally {
			// An old request must never release the new connection's poll lock.
			if (this.active(controller)) {
				this.pollInFlight = false
				this.schedulePoll()
			}
		}
	}
	private connectionFailure(error: unknown): void {
		this.connected = false
		if (error instanceof AuthError) {
			// A PIN problem is reported as such (and logged when it changes), not as an outage.
			if (this.loggedAuthProblem !== this.authState) this.log('warn', error.message)
			this.loggedAuthProblem = this.authState
			this.lastError = error.message
			this.failures++
			this.setStatus(InstanceStatus.BadConfig, error.message)
		} else {
			if (!this.failures) {
				this.lastError = error instanceof Error ? error.message : String(error)
				this.log('warn', `QMapper is unreachable: ${this.lastError}. Retrying with backoff.`)
			}
			this.failures++
			this.setStatus(InstanceStatus.ConnectionFailure, this.lastError || 'QMapper is unreachable')
		}
		try {
			this.pushVariables()
			this.checkFeedbacks()
		} catch {
			/* malformed optional state must not escape the poll */
		}
	}
	async runAction(run: () => Promise<void>): Promise<void> {
		const controller = this.actionLifecycle.getStore() || this.abortController
		if (!this.active(controller)) return
		try {
			await this.actionLifecycle.run(controller, run)
		} catch (error) {
			if (this.active(controller)) throw error
		}
	}
	async read<T>(path: string): Promise<T> {
		const controller = this.actionLifecycle.getStore() || this.abortController
		this.assertActive(controller)
		if (!this.hasValidConfig()) throw new Error(CONFIG_MESSAGE)
		const result = await this.authorized(controller, async (headers) =>
			fetchJson<T>(`${this.getBaseUrl()}${path}`, { signal: controller.signal, headers }),
		)
		this.assertActive(controller)
		return result
	}
	async postCmd(
		path: string,
		body?: unknown,
		method: 'POST' | 'DELETE' = 'POST',
		/** slow: also re-read the slow catalogues (interfaces, schedule, distribution, DMX) right away. */
		refresh: { slow?: boolean } = {},
	): Promise<void> {
		const controller = this.actionLifecycle.getStore() || this.abortController
		this.assertActive(controller)
		if (!this.hasValidConfig()) throw new Error(CONFIG_MESSAGE)
		try {
			const result = await this.authorized(controller, async (headers) =>
				postCommand(this.getBaseUrl(), path, body, controller.signal, method, headers),
			)
			this.assertActive(controller)
			if (isObject(result) && (result.success === false || result.ok === false || result.status === 'error'))
				throw new HttpStatusError(400, rejection(result))
			void this.refreshState(true, refresh.slow === true)
		} catch (error) {
			if (!this.active(controller)) throw error
			if (error instanceof TransportError || error instanceof AuthError) this.connectionFailure(error)
			else this.log('warn', `${path}: ${error instanceof Error ? error.message : String(error)}`)
			throw error
		}
	}
	private startAnimation(): void {
		if (this.config.animate === false || !this.hasValidConfig()) return
		this.animationTimer = setInterval(() => {
			if (!this.connected || (!this.lastPlaying && !this.blackout)) return
			try {
				this.pulsePhase = 0.5 + 0.5 * Math.sin(Date.now() / 350)
				this.checkFeedbacks(
					...(this.lastPlaying ? ['playlist_progress'] : []),
					...(this.blackout ? ['blackout_pulse'] : []),
				)
			} catch (error) {
				this.log('error', `Readout update failed: ${error instanceof Error ? error.message : String(error)}`)
			}
		}, ANIMATION_INTERVAL_MS)
	}
	private stopAnimation(): void {
		clearInterval(this.animationTimer)
		this.animationTimer = undefined
	}
	getAnimatedProgress(): number {
		if (this.lastDurationMs <= 0) return progressRatio(this.status)
		// Stop inventing movement if the authoritative samples stop arriving.
		const elapsed = this.connected && this.lastPlaying ? Math.min(2000, Math.max(0, Date.now() - this.lastPollAt)) : 0
		return clampNumber((this.lastPositionMs + elapsed) / this.lastDurationMs, 0, 1)
	}
	private refreshDefinitions(): void {
		const signature = JSON.stringify([
			this.warpLayers.map(({ id, type, name }) => [id, type, name]),
			this.library?.playlists?.map(({ id, name }) => [id, name]),
			this.sources?.sources?.map(({ id, name }) => [id, name]),
			this.show?.config,
			this.interfaces?.config?.panels?.map(({ id, name, title, widgets }) => [
				id,
				name,
				title,
				widgets?.map(({ id: widget, type, label, cmd, bind }) => [widget, type, label, cmd, bind]),
			]),
			// Device dropdowns and presets of the distribution and monitoring controls.
			Array.isArray(this.distribution?.candidates)
				? this.distribution.candidates.map((candidate) => [candidate?.key, candidate?.label, candidate?.kind])
				: [],
			Array.isArray(this.watchdog?.devices) ? this.watchdog.devices.map((device) => [device?.key, device?.label]) : [],
		])
		if (signature === this.definitionsSignature) return
		this.definitionsSignature = signature
		this.updateActions()
		this.updateFeedbacks()
		this.updatePresets()
	}
	getLayerNames(): string[] {
		return namedLayers(this.warpLayers).map((layer) => String(layer.name))
	}
	getMainVisible(): boolean {
		const layer = mainLayer(this.warpLayers)
		return !!layer && layer.visible !== false
	}
	getLayerVisible(name: string): boolean {
		const layer = findLayerByName(this.warpLayers, name)
		return !!layer && layer.visible !== false
	}
	getSurface(id: string): WarpLayer | undefined {
		return id === '__main__' ? mainLayer(this.warpLayers) : this.warpLayers.find((layer) => layer.id === id)
	}
	/** The current API writes a layer list. Fetch it fresh and serialize our own
	 * edits so grid/colour changes preserve points, soft edges and other layers. */
	async mutateWarp(change: (layers: WarpLayer[]) => void): Promise<void> {
		const controller = this.actionLifecycle.getStore() || this.abortController
		const task = this.mutationQueue
			.catch(() => {})
			.then(async () =>
				this.actionLifecycle.run(controller, async () => {
					this.assertActive(controller)
					const warp = await this.read<{ layers?: WarpLayer[] }>('/api/warp')
					if (!isObject(warp) || !Array.isArray(warp.layers) || !warp.layers.every(isObject))
						throw new Error('QMapper returned an invalid layer list')
					change(warp.layers)
					await this.postCmd('/api/warp', { layers: warp.layers })
					this.assertActive(controller)
					this.warpLayers = warp.layers
					this.refreshDefinitions()
					this.pushVariables()
					this.checkFeedbacks()
				}),
			)
		this.mutationQueue = task.catch(() => {})
		await task
	}
	async patchSurface(id: string, patch: (layer: WarpLayer) => void, cloneOnly = false): Promise<void> {
		if (!id) throw new Error('Select a surface')
		await this.mutateWarp((layers) => {
			const layer = id === '__main__' ? mainLayer(layers) : layers.find((entry) => entry.id === id)
			if (!layer || !videoSurface(layer) || (cloneOnly && layer.type !== 'clone'))
				throw new Error('Surface is unavailable or does not support this operation')
			patch(layer)
		})
	}
	async duplicateSurface(id: string, name: string): Promise<void> {
		if (!name.trim()) throw new Error('Enter a name for the new surface')
		await this.mutateWarp((layers) => {
			const layer = id === '__main__' ? mainLayer(layers) : layers.find((entry) => entry.id === id)
			if (!layer || !videoSurface(layer)) throw new Error('Select a video surface')
			const copy = JSON.parse(JSON.stringify(layer)) as WarpLayer
			copy.id = randomUUID()
			copy.type = 'clone'
			copy.name = name.trim()
			copy.sourceId = layer.type === 'main' ? null : layer.sourceId
			layers.push(copy)
		})
	}
	async testSecondaryCapacity(request?: { playlist: { kind: string; id: string }; startIndex: number }): Promise<void> {
		this.benchmarkKey = undefined
		if (!request) {
			await this.postCmd('/api/sources/benchmark/cancel')
			return
		}
		const state = await this.read<SourcesState>('/api/sources')
		await this.postCmd('/api/sources/benchmark', request)
		this.benchmarkKey = JSON.stringify([request, state.sources?.map((source) => source.id)])
	}
	async createSecondary(body: {
		playlist: { kind: string; id: string }
		startIndex: number
		name: string
		transition: string
		fadeMs: number
	}): Promise<void> {
		const state = await this.read<SourcesState>('/api/sources')
		const request = { playlist: body.playlist, startIndex: body.startIndex }
		const benchmark = state.benchmark
		if (
			this.benchmarkKey !== JSON.stringify([request, state.sources?.map((source) => source.id)]) ||
			benchmark?.phase !== 'done' ||
			!['ok', 'limit'].includes(benchmark.result?.verdict || '') ||
			benchmark.running === true ||
			benchmark.request?.playlist?.kind !== request.playlist.kind ||
			(benchmark.request?.playlist?.id || '') !== request.playlist.id ||
			benchmark.request?.startIndex !== request.startIndex
		) {
			throw new Error(
				'Run the capacity test from Companion for this playlist and starting cue before adding a source; the result must be sufficient or borderline',
			)
		}
		this.benchmarkKey = undefined
		await this.postCmd('/api/sources', body)
	}
	private pushVariables(): void {
		const values = buildVariableValues(this)
		const changed = Object.fromEntries(Object.entries(values).filter(([id, value]) => this.sentVariables[id] !== value))
		if (Object.keys(changed).length) {
			this.setVariableValues(changed)
			this.sentVariables = values
		}
	}
}
runEntrypoint(ModuleInstance, UpgradeScripts)
