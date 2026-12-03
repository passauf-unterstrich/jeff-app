// Jeff chat connector: a remote MCP server running as a Supabase Edge Function.
// Claude / ChatGPT connect with OAuth (Supabase Auth is the authorization server).
// Every database call runs with the user's own access token, so row level
// security applies exactly as in the app. No service-role key is used.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { registerTools } from './tools.ts';
import { COACH_PROMPT } from '../_shared/coach.ts';

const METADATA_PATH = '/.well-known/oauth-protected-resource';
const MAX_BODY = 512 * 1024;

const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
	'Access-Control-Allow-Headers':
		'authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id',
	'Access-Control-Expose-Headers': 'www-authenticate, mcp-session-id'
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { ...cors, 'content-type': 'application/json', ...headers }
	});

export type Deps = {
	supabaseUrl: string;
	/** Public address of this function (inside Supabase the request URL can be internal). */
	publicUrl: string;
	/** Returns the user id for a valid user access token, otherwise null. */
	verify: (token: string) => Promise<string | null>;
	/** Database client acting as the token's user, so RLS applies. */
	database: (token: string) => SupabaseClient;
};

export async function handle(req: Request, deps: Deps): Promise<Response> {
	if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

	// RFC 9728: tells the chat client where to log in.
	if (new URL(req.url).pathname.endsWith(METADATA_PATH)) {
		return json({
			resource: deps.publicUrl,
			authorization_servers: [`${deps.supabaseUrl}/auth/v1`],
			bearer_methods_supported: ['header'],
			scopes_supported: ['openid', 'email', 'profile'],
			resource_name: 'Jeff'
		});
	}

	const token = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
	if (!token || !(await deps.verify(token))) {
		return json({ error: 'invalid_token', error_description: 'Anmeldung fehlt oder ist abgelaufen' }, 401, {
			'www-authenticate': `Bearer error="invalid_token", resource_metadata="${deps.publicUrl}${METADATA_PATH}"`
		});
	}
	if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) {
		return json({ error: 'payload_too_large' }, 413);
	}

	const server = new McpServer({ name: 'jeff', version: '0.2.0' }, { instructions: COACH_PROMPT });
	registerTools(server, deps.database(token));

	// Stateless: one transport per request, plain JSON responses (no open streams).
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true
	});
	await server.connect(transport);
	try {
		const res = await transport.handleRequest(req);
		const headers = new Headers(res.headers);
		for (const [k, v] of Object.entries(cors)) headers.set(k, v);
		return new Response(await res.text(), { status: res.status, headers });
	} finally {
		await server.close();
	}
}
