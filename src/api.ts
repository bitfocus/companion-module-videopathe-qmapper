export class HttpStatusError extends Error {
	constructor(
		public readonly status: number,
		message: string,
		/** QMapper's own error code from a JSON body, e.g. `auth_required` or `panel_widget_not_found`. */
		public readonly code = '',
		/** Seconds to wait, when QMapper sends `retryAfter` (PIN attempts locked). */
		public readonly retryAfter = 0,
	) {
		super(message)
		this.name = 'HttpStatusError'
	}
}

/** QMapper asks for its admin PIN and the module cannot sign in: a configuration problem, not an outage. */
export class AuthError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'AuthError'
	}
}

export class TransportError extends Error {
	constructor(message: string, cause: unknown) {
		super(message, { cause })
		this.name = 'TransportError'
	}
}

export function buildBaseUrl(host: string, port: number): string {
	const normalizedHost = String(host || '').trim()
	const address =
		normalizedHost.includes(':') && !normalizedHost.startsWith('[') ? `[${normalizedHost}]` : normalizedHost
	return `http://${address}:${port}`
}

function errorDetails(text: string): { code: string; retryAfter: number } {
	try {
		const parsed: unknown = JSON.parse(text)
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			const record = parsed as Record<string, unknown>
			return {
				code: typeof record.error === 'string' ? record.error : '',
				retryAfter: Number.isFinite(Number(record.retryAfter)) ? Number(record.retryAfter) : 0,
			}
		}
	} catch {
		/* not JSON */
	}
	return { code: '', retryAfter: 0 }
}

/** Fetch with a timeout that also follows the caller's abort signal. Returns the response and its text. */
async function request(url: string, init: RequestInit | undefined, timeoutMs: number): Promise<[Response, string]> {
	const controller = new AbortController()
	const abortSignal = init?.signal
	const onAbort = (): void => controller.abort()

	if (abortSignal) {
		if (abortSignal.aborted) controller.abort()
		else abortSignal.addEventListener('abort', onAbort, { once: true })
	}

	const timer = setTimeout(() => controller.abort(), timeoutMs)

	try {
		const response = await fetch(url, { ...init, signal: controller.signal })
		const text = await response.text()
		if (!response.ok) {
			const { code, retryAfter } = errorDetails(text)
			throw new HttpStatusError(
				response.status,
				`HTTP ${response.status} ${response.statusText}${text ? `: ${text}` : ''}`,
				code,
				retryAfter,
			)
		}
		return [response, text]
	} catch (error) {
		if (error instanceof HttpStatusError || abortSignal?.aborted) throw error
		if (error instanceof Error && error.name === 'AbortError') {
			throw new TransportError(`Request timed out after ${timeoutMs}ms`, error)
		}
		const detail = error instanceof Error ? error.message : String(error)
		throw new TransportError(detail, error)
	} finally {
		clearTimeout(timer)
		abortSignal?.removeEventListener('abort', onAbort)
	}
}

export async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 8_000): Promise<T> {
	const [, text] = await request(url, init, timeoutMs)
	return (text ? JSON.parse(text) : {}) as T
}

// QMapper commands are POST (optionally with a JSON body). Reads are GET.
export async function postCommand(
	baseUrl: string,
	path: string,
	body?: unknown,
	signal?: AbortSignal,
	method: 'POST' | 'DELETE' = 'POST',
	headers: Record<string, string> = {},
): Promise<unknown> {
	const init: RequestInit = { method, signal, headers: { ...headers } }
	if (body !== undefined) {
		init.body = JSON.stringify(body)
		init.headers = { ...headers, 'Content-Type': 'application/json' }
	}
	return fetchJson<unknown>(`${baseUrl}${path}`, init)
}

/**
 * Signs in with QMapper's admin PIN (QMapper 2026.12 and later) and returns the session cookie
 * to send with later requests (`qmapper_admin=…`), or an empty string when the device has no PIN.
 * A session lasts 30 days. Signing in once avoids sending the PIN, and paying its slow check, on
 * every poll.
 */
export async function signIn(baseUrl: string, pin: string, signal?: AbortSignal, timeoutMs = 8_000): Promise<string> {
	const [response, text] = await request(
		`${baseUrl}/api/auth/login`,
		{ method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) },
		timeoutMs,
	)
	const result = (text ? JSON.parse(text) : {}) as { success?: boolean; enabled?: boolean; error?: string }
	if (result.success === false) throw new HttpStatusError(401, result.error || 'Sign-in refused', result.error || '')
	if (result.enabled === false) return ''
	const headers = response.headers as Headers & { getSetCookie?: () => string[] }
	const cookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []
	if (!cookies.length) {
		const single = headers.get('set-cookie')
		if (single) cookies.push(single)
	}
	const session = cookies
		.map((cookie) => cookie.split(';')[0].trim())
		.find((cookie) => cookie.startsWith('qmapper_admin=') && cookie.length > 'qmapper_admin='.length)
	if (!session) throw new Error('QMapper accepted the PIN but returned no session')
	return session
}
