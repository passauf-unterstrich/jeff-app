import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

// Unit tests never talk to Supabase; give the required env vars harmless values.
if (process.env.VITEST) {
	process.env.PUBLIC_SUPABASE_URL ??= 'http://localhost:54321';
	process.env.PUBLIC_SUPABASE_KEY ??= 'test-key-not-used-anywhere';
}

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'PUBLIC_');
	const supabase = env.PUBLIC_SUPABASE_URL ? new URL(env.PUBLIC_SUPABASE_URL) : null;
	const realtime = supabase && `${supabase.protocol === 'https:' ? 'wss' : 'ws'}://${supabase.host}`;
	// The browser may only talk to this site and your Supabase project.
	const connect = (
		supabase && realtime ? [supabase.origin, realtime] : []
	) as `https://${string}.${string}`[];

	return {
		plugins: [
			sveltekit({
				// Static files only: hosted on GitHub Pages (or any static host).
				adapter: adapter({ fallback: '404.html' }),
				paths: { base: (process.env.BASE_PATH ?? '') as '' | `/${string}` },
				csp: {
					mode: 'hash',
					directives: {
						'default-src': ['self'],
						'script-src': ['self'],
						'style-src': ['self', 'unsafe-inline'],
						'img-src': ['self', 'data:'],
						'font-src': ['self'],
						'connect-src': ['self', ...connect],
						'form-action': ['self'],
						'base-uri': ['self'],
						'object-src': ['none']
					}
				}
			})
		],
		test: { include: ['src/**/*.test.ts'] }
	};
});
