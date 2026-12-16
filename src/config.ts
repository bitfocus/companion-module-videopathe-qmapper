import { Regex, type SomeCompanionConfigField } from '@companion-module/base'

// Keep IPv6 support for devices entered with or without URL brackets.
const HOSTNAME = Regex.HOSTNAME.slice(2, -2)
const IPV6 = '[a-fA-F0-9.]*:[a-fA-F0-9:.]+'
export const HOST_REGEX = `/^(?:${HOSTNAME}|(?:${IPV6})|\\[${IPV6}\\])?$/`

export interface ModuleConfig {
	host: string
	port: number
	pollInterval: number
	animate: boolean
}

/** Kept in Companion's secrets store, not in the exported configuration. */
export interface ModuleSecrets {
	pin?: string
}

export function GetConfigFields(): SomeCompanionConfigField[] {
	return [
		{
			type: 'static-text',
			id: 'info',
			width: 12,
			label: 'QMapper HTTP API',
			value:
				'Point this module at the Android device running QMapper. The web server listens on port 2226 by default. Open QMapper → API Documentation (in the web interface) to explore the endpoints.',
		},
		{
			type: 'textinput',
			id: 'host',
			label: 'QMapper host / IP',
			tooltip:
				'Enter the Android device IP address or hostname, without http:// or :port. No requests are sent until a host is configured.',
			width: 8,
			default: '',
			regex: HOST_REGEX,
		},
		{
			type: 'number',
			id: 'port',
			label: 'Port',
			width: 4,
			default: 2226,
			min: 1,
			max: 65535,
		},
		{
			type: 'secret-text',
			id: 'pin',
			label: 'Admin PIN (only if one is set in QMapper)',
			tooltip:
				'QMapper 2026.12 can protect its web administration with a 4 to 8 digit PIN (Control tab). Enter the same PIN here; leave blank otherwise. The module signs in once and reuses the session. After a rejected PIN it does not retry until you change this field, so it cannot lock out the device.',
			width: 6,
			default: '',
			regex: '/^([0-9]{4,8})?$/',
		},
		{
			type: 'number',
			id: 'pollInterval',
			label: 'Poll interval (ms)',
			width: 6,
			default: 1000,
			min: 250,
			max: 10000,
		},
		{
			type: 'checkbox',
			id: 'animate',
			label: 'Animate progress bar & blackout button',
			width: 6,
			default: true,
		},
	]
}
