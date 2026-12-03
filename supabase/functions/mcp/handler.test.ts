// Tests for the chat connector over real MCP JSON-RPC, with a fake database.
// Run: npm run test:mcp
import type { SupabaseClient } from '@supabase/supabase-js';
import { handle, type Deps } from './handler.ts';

type Call = { table: string; op: string; payload?: unknown; filters: unknown[][] };

/** Minimal stand-in for the supabase-js query builder that records calls. */
function fakeDb(data: Record<string, unknown[]>, calls: Call[]) {
	return {
		from(table: string) {
			const call: Call = { table, op: 'select', filters: [] };
			let single = false;
			const builder: Record<string, unknown> = {
				then(resolve: (v: unknown) => void) {
					calls.push(call);
					const rows = data[table] ?? [];
					const value = call.op === 'insert' ? [{ id: 'new-id' }] : rows;
					resolve({ data: single ? (value[0] ?? null) : value, error: null });
				}
			};
			for (const op of ['insert', 'update', 'upsert', 'delete'])
				builder[op] = (payload?: unknown) => ((call.op = op), (call.payload = payload), builder);
			for (const f of ['select', 'order', 'eq', 'gte', 'in', 'limit'])
				builder[f] = (...args: unknown[]) => (f !== 'select' && call.filters.push([f, ...args]), builder);
			builder.single = builder.maybeSingle = () => ((single = true), builder);
			return builder;
		}
	} as unknown as SupabaseClient;
}

const PANTRY_ID = '11111111-1111-4111-8111-111111111111';

function setup() {
	const calls: Call[] = [];
	const data = {
		pantry_items: [{ id: PANTRY_ID, name: 'Eier', tracking: 'exact' }],
		shopping_items: [{ id: 'shop-1', name: 'Ingwer' }]
	};
	const deps: Deps = {
		supabaseUrl: 'https://ref.supabase.co',
		publicUrl: 'https://ref.supabase.co/functions/v1/mcp',
		verify: (token) => Promise.resolve(token === 'good' ? 'user-1' : null),
		database: () => fakeDb(data, calls)
	};
	return { calls, deps };
}

let nextId = 1;
async function rpc(deps: Deps, method: string, params: unknown = {}, token = 'good') {
	const res = await handle(
		new Request('https://ref.supabase.co/functions/v1/mcp', {
			method: 'POST',
			headers: {
				authorization: `Bearer ${token}`,
				'content-type': 'application/json',
				accept: 'application/json, text/event-stream',
				'mcp-protocol-version': '2025-06-18'
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params })
		}),
		deps
	);
	return {
		status: res.status,
		headers: res.headers,
		body: res.status === 200 ? await res.json() : await res.text()
	};
}

const assert = (ok: unknown, msg: string) => {
	if (!ok) throw new Error(msg);
};

Deno.test('publishes protected resource metadata pointing at Supabase Auth', async () => {
	const { deps } = setup();
	const res = await handle(
		new Request('https://x/functions/v1/mcp/.well-known/oauth-protected-resource'),
		deps
	);
	const body = await res.json();
	assert(body.authorization_servers[0] === 'https://ref.supabase.co/auth/v1', 'auth server');
	assert(body.resource === deps.publicUrl, 'resource');
});

Deno.test('rejects missing or invalid tokens with an OAuth challenge', async () => {
	const { deps, calls } = setup();
	const res = await rpc(deps, 'tools/list', {}, 'bad');
	assert(res.status === 401, `status ${res.status}`);
	assert(res.headers.get('www-authenticate')?.includes('resource_metadata='), 'challenge header');
	assert(calls.length === 0, 'no database access');
});

Deno.test('initialize returns coach instructions', async () => {
	const { deps } = setup();
	const res = await rpc(deps, 'initialize', {
		protocolVersion: '2025-06-18',
		capabilities: {},
		clientInfo: { name: 'test', version: '1' }
	});
	assert(res.body.result.instructions.includes('get_kitchen'), 'instructions');
});

Deno.test('lists all tools with input schemas', async () => {
	const { deps } = setup();
	const res = await rpc(deps, 'tools/list');
	const names = res.body.result.tools.map((t: { name: string }) => t.name).sort();
	assert(
		JSON.stringify(names) ===
			JSON.stringify([
				'create_recipe',
				'get_kitchen',
				'get_recipe',
				'log_meal',
				'update_pantry',
				'update_profile',
				'update_shopping_list'
			]),
		`tools: ${names}`
	);
	const recipe = res.body.result.tools.find((t: { name: string }) => t.name === 'create_recipe');
	assert(recipe.inputSchema.properties.content.properties.steps, 'nested recipe schema exposed');
});

Deno.test('create_recipe validates input and drops unknown pantry links', async () => {
	const { deps, calls } = setup();
	const bad = await rpc(deps, 'tools/call', { name: 'create_recipe', arguments: { title: '' } });
	assert(bad.body.result?.isError || bad.body.error, 'invalid recipe rejected');
	assert(!calls.some((c) => c.op === 'insert'), 'nothing inserted for invalid input');

	const good = await rpc(deps, 'tools/call', {
		name: 'create_recipe',
		arguments: {
			title: 'Shakshuka',
			content: {
				ingredients: [
					{ name: 'Eier', amount: '2', pantry_item_id: PANTRY_ID, use_quantity: 2 },
					{
						name: 'Feta',
						amount: '50 g',
						pantry_item_id: '22222222-2222-4222-8222-222222222222',
						use_quantity: 50
					}
				],
				prep: ['Zwiebel würfeln'],
				steps: [{ title: 'Anbraten', instruction: 'Zwiebel glasig braten', timer_min: 4, background: false }]
			}
		}
	});
	assert(!good.body.result.isError, JSON.stringify(good.body));
	const insert = calls.find((c) => c.table === 'recipes' && c.op === 'insert');
	const content = (insert?.payload as { content: { ingredients: { pantry_item_id?: string }[] } }).content;
	assert(content.ingredients[0].pantry_item_id === PANTRY_ID, 'known link kept');
	assert(content.ingredients[1].pantry_item_id === undefined, 'foreign link dropped');
	assert(good.body.result.content[0].text.includes('Feta'), 'user is told');
});

Deno.test('update_shopping_list updates existing names instead of duplicating', async () => {
	const { deps, calls } = setup();
	const res = await rpc(deps, 'tools/call', {
		name: 'update_shopping_list',
		arguments: {
			add: [
				{ name: 'ingwer', amount: '2 Stück', category: 'produce' },
				{ name: 'Küchenpapier', category: 'household' }
			]
		}
	});
	const out = JSON.parse(res.body.result.content[0].text);
	assert(out.updated[0] === 'ingwer' && out.added[0] === 'Küchenpapier', JSON.stringify(out));
	const insert = calls.find((c) => c.table === 'shopping_items' && c.op === 'insert');
	assert((insert?.payload as { stock_tracking: unknown }).stock_tracking === null, 'household skips pantry');
});

Deno.test('update_pantry requires a quantity for new counted items', async () => {
	const { deps } = setup();
	const res = await rpc(deps, 'tools/call', {
		name: 'update_pantry',
		arguments: { changes: [{ name: 'Bananen', tracking: 'exact' }] }
	});
	assert(res.body.result.isError, 'rejected');
});
