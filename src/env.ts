import { defineEnvVars } from '@sveltejs/kit/env';
import { z } from 'zod';

// Both values are public by design (they ship to the browser). The data is
// protected by row level security, not by keeping these secret.
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: {
		public: true,
		static: true,
		schema: z.url({ protocol: /^https?$/ }),
		description: 'Supabase project URL, e.g. https://abcd.supabase.co'
	},
	PUBLIC_SUPABASE_KEY: {
		public: true,
		static: true,
		schema: z.string().min(20),
		description: 'Supabase publishable (or legacy anon) key — never the secret/service-role key'
	}
});
