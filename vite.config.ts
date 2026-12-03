import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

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
