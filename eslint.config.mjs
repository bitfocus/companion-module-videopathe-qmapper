import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'

const baseConfig = await generateEslintConfig({
	enableTypescript: true,
})

export default [
	...baseConfig,
	{
		files: ['test/**/*.ts', 'vitest.config.ts'],
		rules: {
			// Vitest is a development dependency: the tests are never part of the module package.
			'n/no-unpublished-import': 'off',
		},
	},
]
