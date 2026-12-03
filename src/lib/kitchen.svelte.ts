// Client-side state for the signed-in user. Loads once, then stays live via
// Supabase Realtime, so whatever the chat writes appears immediately.
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import type { CategoryT, LevelT, LocationT, MealTypeT, RecipeContent } from '#shared/schema.ts';
import { supabase } from './supabase.ts';
import { notify } from './toast.svelte.ts';

export type PantryItem = {
	id: string;
	name: string;
	tracking: 'exact' | 'basic';
	quantity: number | null;
	unit: string;
	level: LevelT;
	location: LocationT;
	best_before: string | null;
	is_leftover: boolean;
	note: string;
};

export type ShoppingItem = {
	id: string;
	name: string;
	amount: string;
	category: CategoryT;
	note: string;
	storage_tip: string;
	checked: boolean;
	pantry_item_id: string | null;
	stock_tracking: 'exact' | 'basic' | null;
	stock_quantity: number | null;
	stock_unit: string;
	stock_location: LocationT;
	created_at: string;
};

export type Recipe = {
	id: string;
	title: string;
	status: 'active' | 'cooked' | 'discarded';
	servings: number;
	total_minutes: number | null;
	content: RecipeContent;
	progress: Record<string, boolean>;
	is_favorite: boolean;
	created_at: string;
	cooked_at: string | null;
};

export type Meal = {
	id: string;
	recipe_id: string | null;
	eaten_at: string;
	meal_type: MealTypeT;
	title: string;
	notes: string;
	contains_lactose: boolean | null;
	feeling: number | null;
	feeling_note: string;
};

export type Profile = { kitchen: string; preferences: string };

type Table = 'pantry_items' | 'shopping_items' | 'recipes' | 'meals' | 'profiles';

/** Throws on Supabase errors so callers can handle them in one place. */
export function unwrap<T>(res: { data: T; error: { message: string } | null }): T {
	if (res.error) throw new Error(res.error.message);
	return res.data;
}

/** Postgres numeric arrives as a string; turn it back into a number. */
function numeric<T extends { quantity?: unknown; stock_quantity?: unknown }>(row: T): T {
	if (row.quantity != null) row.quantity = Number(row.quantity);
	if (row.stock_quantity != null) row.stock_quantity = Number(row.stock_quantity);
	return row;
}

class Kitchen {
	session = $state<Session | null>(null);
	ready = $state(false);
	loaded = $state(false);
	pantry = $state<PantryItem[]>([]);
	shopping = $state<ShoppingItem[]>([]);
	recipe = $state<Recipe | null>(null);
	cooked = $state<Recipe[]>([]);
	meals = $state<Meal[]>([]);
	profile = $state<Profile>({ kitchen: '', preferences: '' });

	#channel: RealtimeChannel | null = null;
	#timers = new Map<Table, ReturnType<typeof setTimeout>>();

	/** Call once from the root layout. */
	async start() {
		const { data } = await supabase.auth.getSession();
		this.#setSession(data.session);
		this.ready = true;
		supabase.auth.onAuthStateChange((_event, session) => {
			if (session?.user.id !== this.session?.user.id) this.#setSession(session);
			else this.session = session;
		});
	}

	#setSession(session: Session | null) {
		this.session = session;
		this.#channel?.unsubscribe();
		this.#channel = null;
		this.loaded = false;
		if (session) void this.#loadAll(session.user.id);
	}

	async #loadAll(userId: string) {
		try {
			await Promise.all(
				(['pantry_items', 'shopping_items', 'recipes', 'meals', 'profiles'] as Table[]).map((t) =>
					this.#load(t)
				)
			);
			this.loaded = true;
		} catch (e) {
			notify(e instanceof Error ? e.message : 'Laden fehlgeschlagen', 'error');
		}
		this.#channel = supabase.channel(`jeff-${userId}`);
		for (const table of ['pantry_items', 'shopping_items', 'recipes', 'meals', 'profiles'] as Table[]) {
			this.#channel.on(
				'postgres_changes',
				{ event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` },
				() => this.#reloadSoon(table)
			);
		}
		this.#channel.subscribe();
	}

	/** Batches bursts of realtime events (e.g. a whole shopping list) into one reload. */
	#reloadSoon(table: Table) {
		clearTimeout(this.#timers.get(table));
		this.#timers.set(
			table,
			setTimeout(() => this.#load(table).catch(() => {}), 200)
		);
	}

	async #load(table: Table) {
		switch (table) {
			case 'pantry_items':
				this.pantry = (unwrap(await supabase.from('pantry_items').select('*').order('name')) ?? []).map(
					(r: PantryItem) => numeric(r)
				);
				break;
			case 'shopping_items':
				this.shopping = (
					unwrap(await supabase.from('shopping_items').select('*').order('created_at')) ?? []
				).map((r: ShoppingItem) => numeric(r));
				break;
			case 'recipes': {
				const rows = (unwrap(
					await supabase
						.from('recipes')
						.select('*')
						.in('status', ['active', 'cooked'])
						.order('created_at', { ascending: false })
						.limit(200)
				) ?? []) as Recipe[];
				this.recipe = rows.find((r) => r.status === 'active') ?? null;
				this.cooked = rows
					.filter((r) => r.status === 'cooked')
					.sort((a, b) => (b.cooked_at ?? '').localeCompare(a.cooked_at ?? ''));
				break;
			}
			case 'meals':
				this.meals =
					unwrap(
						await supabase.from('meals').select('*').order('eaten_at', { ascending: false }).limit(100)
					) ?? [];
				break;
			case 'profiles':
				this.profile = unwrap(
					await supabase.from('profiles').select('kitchen, preferences').maybeSingle()
				) ?? {
					kitchen: '',
					preferences: ''
				};
				break;
		}
	}

	/** Runs a write; on failure reloads the table so the UI shows the truth again. */
	async write(table: Table, action: () => PromiseLike<{ error: { message: string } | null }>) {
		const { error } = await action();
		if (error) {
			notify(error.message, 'error');
			await this.#load(table).catch(() => {});
			return false;
		}
		this.#reloadSoon(table);
		return true;
	}

	async signOut() {
		await supabase.auth.signOut();
		this.pantry = [];
		this.shopping = [];
		this.recipe = null;
		this.cooked = [];
		this.meals = [];
	}
}

export const kitchen = new Kitchen();
