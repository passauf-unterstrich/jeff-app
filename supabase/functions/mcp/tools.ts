import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { MealInput, PantryChange, RecipeInput, ShoppingInput } from '../_shared/schema.ts';

type Result = { content: { type: 'text'; text: string }[]; isError?: boolean };

const ok = (value: unknown): Result => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const fail = (message: string): Result => ({ content: [{ type: 'text', text: message }], isError: true });
const key = (s: string) => s.trim().toLowerCase();

/** Runs a tool body and turns thrown or database errors into a readable tool error. */
async function run(body: () => Promise<unknown>): Promise<Result> {
	try {
		return ok(await body());
	} catch (e) {
		return fail(e instanceof Error ? e.message : 'Unbekannter Fehler');
	}
}

function must<T>(res: { data: T; error: { message: string } | null }): T {
	if (res.error) throw new Error(res.error.message);
	return res.data;
}

/** Like must, for queries that return rows or a single created row. */
function rows<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
	const data = must(res);
	if (data === null || data === undefined) throw new Error('Keine Daten erhalten');
	return data;
}

const uuids = z.array(z.uuid()).max(100).default([]);
const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export function registerTools(server: McpServer, db: SupabaseClient) {
	server.registerTool(
		'get_kitchen',
		{
			title: 'Küche lesen',
			description:
				'Read everything Jeff knows: profile (kitchen equipment, preferences), pantry, open shopping list, current recipe, recently cooked and favourite recipes, meals of the last 14 days. Call this before planning.',
			annotations: READ
		},
		() =>
			run(async () => {
				const since = new Date(Date.now() - 14 * 864e5).toISOString();
				const [profile, pantry, shopping, active, recent, meals] = await Promise.all([
					db.from('profiles').select('kitchen, preferences').maybeSingle(),
					db
						.from('pantry_items')
						.select('id, name, tracking, quantity, unit, level, location, best_before, is_leftover, note')
						.order('location')
						.order('name'),
					db
						.from('shopping_items')
						.select('id, name, amount, category, note, checked')
						.order('category')
						.order('created_at'),
					db.from('recipes').select('id, title, created_at').eq('status', 'active').maybeSingle(),
					db
						.from('recipes')
						.select('id, title, cooked_at, is_favorite')
						.eq('status', 'cooked')
						.order('cooked_at', { ascending: false })
						.limit(30),
					db
						.from('meals')
						.select('id, eaten_at, meal_type, title, contains_lactose, feeling, feeling_note')
						.gte('eaten_at', since)
						.order('eaten_at', { ascending: false })
				]);
				return {
					today: new Date().toISOString().slice(0, 10),
					profile: must(profile) ?? { kitchen: '', preferences: '' },
					pantry: must(pantry),
					shopping_list: must(shopping),
					current_recipe: must(active),
					cooked_recipes: must(recent),
					recent_meals: must(meals)
				};
			})
	);

	server.registerTool(
		'update_pantry',
		{
			title: 'Vorrat ändern',
			description:
				'Change the pantry when the user reports something (e.g. "oil is running low", "I still have 2 bananas"). Items are matched by id, else by name. Set absolute quantity for exact items, level (ok/low/out) for basics. Never use this to book purchases or cooking; the app does that.',
			inputSchema: { changes: z.array(PantryChange).max(50).default([]), delete_ids: uuids },
			annotations: WRITE
		},
		({ changes, delete_ids }: { changes: z.infer<typeof PantryChange>[]; delete_ids: string[] }) =>
			run(async () => {
				const existing = rows(await db.from('pantry_items').select('id, name, tracking'));
				const byName = new Map(existing.map((p) => [key(p.name), p]));
				const byId = new Map(existing.map((p) => [p.id, p]));
				const done: string[] = [];

				for (const c of changes) {
					const current = (c.id && byId.get(c.id)) || (c.name && byName.get(key(c.name))) || null;
					const tracking = c.tracking ?? current?.tracking;
					if (!tracking)
						throw new Error(`"${c.name ?? c.id}": tracking (exact/basic) fehlt für neuen Artikel`);
					const row: Record<string, unknown> = { tracking };
					if (c.name) row.name = c.name;
					if (c.unit !== undefined) row.unit = c.unit;
					if (c.location) row.location = c.location;
					if (c.best_before !== undefined) row.best_before = c.best_before;
					if (c.note !== undefined) row.note = c.note;
					if (tracking === 'basic') {
						row.quantity = null;
						if (c.level) row.level = c.level;
					} else if (c.quantity !== undefined) {
						row.quantity = c.quantity;
						row.level = c.quantity > 0 ? (c.level ?? 'ok') : 'out';
					} else if (!current || current.tracking !== 'exact') {
						throw new Error(`"${c.name ?? current?.name}": quantity fehlt für gezählten Artikel`);
					}

					if (current) {
						must(await db.from('pantry_items').update(row).eq('id', current.id));
						done.push(`geändert: ${c.name ?? current.name}`);
					} else {
						if (!c.name) throw new Error(`Artikel ${c.id} nicht gefunden`);
						must(await db.from('pantry_items').insert(row));
						done.push(`neu: ${c.name}`);
					}
				}
				if (delete_ids.length) {
					must(await db.from('pantry_items').delete().in('id', delete_ids));
					done.push(`gelöscht: ${delete_ids.length}`);
				}
				return { ok: true, done };
			})
	);

	server.registerTool(
		'update_shopping_list',
		{
			title: 'Einkaufsliste ändern',
			description:
				'Add items to or remove items from the single rolling shopping list. Items already on the list (same name) are updated, not duplicated. Use the store walking order categories. Adding does not change the pantry.',
			inputSchema: { add: z.array(ShoppingInput).max(60).default([]), remove_ids: uuids },
			annotations: WRITE
		},
		({ add, remove_ids }: { add: z.infer<typeof ShoppingInput>[]; remove_ids: string[] }) =>
			run(async () => {
				const [open, pantry] = await Promise.all([
					db.from('shopping_items').select('id, name'),
					db.from('pantry_items').select('id')
				]);
				const onList = new Map(rows(open).map((s) => [key(s.name), s.id]));
				const pantryIds = new Set(rows(pantry).map((p) => p.id));
				const added: string[] = [];
				const updated: string[] = [];

				for (const item of add) {
					const row = {
						name: item.name,
						amount: item.amount,
						category: item.category,
						note: item.note,
						storage_tip: item.storage_tip,
						pantry_item_id:
							item.pantry_item_id && pantryIds.has(item.pantry_item_id) ? item.pantry_item_id : null,
						stock_tracking: item.stock?.tracking ?? null,
						stock_quantity: item.stock?.tracking === 'exact' ? (item.stock.quantity ?? 1) : null,
						stock_unit: item.stock?.unit ?? '',
						stock_location: item.stock?.location ?? 'pantry'
					};
					const id = onList.get(key(item.name));
					if (id) {
						must(await db.from('shopping_items').update(row).eq('id', id));
						updated.push(item.name);
					} else {
						const inserted = rows(await db.from('shopping_items').insert(row).select('id').single());
						onList.set(key(item.name), inserted.id);
						added.push(item.name);
					}
				}
				if (remove_ids.length) must(await db.from('shopping_items').delete().in('id', remove_ids));
				return { ok: true, added, updated, removed: remove_ids.length };
			})
	);

	server.registerTool(
		'create_recipe',
		{
			title: 'Rezept anlegen',
			description:
				'Put a new recipe on the cooking board. It becomes the current recipe immediately; the previous open recipe is set aside (nothing is deducted). Quantities must already fit the requested servings.',
			inputSchema: RecipeInput.shape,
			annotations: WRITE
		},
		(input: z.infer<typeof RecipeInput>) =>
			run(async () => {
				const pantryIds = new Set(rows(await db.from('pantry_items').select('id')).map((p) => p.id));
				const unknown: string[] = [];
				for (const ing of input.content.ingredients) {
					if (ing.pantry_item_id && !pantryIds.has(ing.pantry_item_id)) {
						unknown.push(ing.name);
						delete ing.pantry_item_id;
						delete ing.use_quantity;
					}
				}
				const recipe = rows(
					await db
						.from('recipes')
						.insert({
							title: input.title,
							servings: input.servings,
							total_minutes: input.total_minutes ?? null,
							content: input.content,
							status: 'active'
						})
						.select('id')
						.single()
				);
				return {
					ok: true,
					id: recipe.id,
					note: unknown.length ? `Ohne Vorratsbezug gespeichert: ${unknown.join(', ')}` : undefined
				};
			})
	);

	server.registerTool(
		'get_recipe',
		{
			title: 'Rezept lesen',
			description: 'Read a full recipe by id, e.g. to cook a favourite again or to adapt it.',
			inputSchema: { id: z.uuid() },
			annotations: READ
		},
		({ id }: { id: string }) =>
			run(async () =>
				must(
					await db
						.from('recipes')
						.select('id, title, status, servings, total_minutes, content, is_favorite, created_at, cooked_at')
						.eq('id', id)
						.single()
				)
			)
	);

	server.registerTool(
		'log_meal',
		{
			title: 'Mahlzeit notieren',
			description:
				'Log something the user ate (also outside Jeff), or add how they felt afterwards to an existing meal (pass id). feeling: 1 bad … 5 great.',
			inputSchema: MealInput.shape,
			annotations: WRITE
		},
		({ id, ...fields }: z.infer<typeof MealInput>) =>
			run(async () => {
				const row = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
				if (id) {
					must(await db.from('meals').update(row).eq('id', id));
					return { ok: true, id };
				}
				if (!fields.title) throw new Error('title fehlt');
				const meal = rows(await db.from('meals').insert(row).select('id').single());
				return { ok: true, id: meal.id };
			})
	);

	server.registerTool(
		'update_profile',
		{
			title: 'Profil ändern',
			description:
				'Replace the kitchen equipment text and/or the preferences text (taste, intolerances, goals, routines). Read the current text with get_kitchen first and keep what is still true.',
			inputSchema: {
				kitchen: z.string().max(4000).optional(),
				preferences: z.string().max(4000).optional()
			},
			annotations: WRITE
		},
		(fields: { kitchen?: string; preferences?: string }) =>
			run(async () => {
				const row = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
				if (!Object.keys(row).length) throw new Error('Nichts zu ändern');
				must(await db.from('profiles').upsert(row, { onConflict: 'user_id' }));
				return { ok: true };
			})
	);
}
