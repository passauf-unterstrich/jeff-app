<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import RecipeView from '#lib/components/RecipeView.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import { kitchen } from '#lib/kitchen.svelte.ts';
	import { LOCATIONS, MEAL_TYPES, type LocationT, type MealTypeT } from '#shared/schema.ts';
	import { LOCATION_LABEL, MEAL_LABEL } from '#lib/labels.ts';
	import { supabase } from '#lib/supabase.ts';
	import { clock, timers } from '#lib/timers.svelte.ts';
	import { notify } from '#lib/toast.svelte.ts';
	import { isoDate, mealTypeNow, num } from '#lib/util.ts';

	const recipe = $derived(kitchen.recipe);

	// ---------------------------------------------------------------- progress
	let progress = $state<Record<string, boolean>>({});
	let progressFor = '';
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		if (recipe && recipe.id !== progressFor) {
			progressFor = recipe.id;
			progress = { ...recipe.progress };
		}
	});

	function toggle(key: string) {
		if (!recipe) return;
		progress[key] = !progress[key];
		const id = recipe.id;
		const snapshot = $state.snapshot(progress);
		clearTimeout(saveTimer);
		saveTimer = setTimeout(
			() =>
				kitchen.write('recipes', () => supabase.from('recipes').update({ progress: snapshot }).eq('id', id)),
			600
		);
	}

	// ---------------------------------------------------------------- finish
	type Usage = { pantry_item_id: string; name: string; unit: string; quantity: number; available: number };
	type Leftover = { name: string; quantity: number; unit: string; location: LocationT; best_before: string };

	let finishOpen = $state(false);
	let usages = $state<Usage[]>([]);
	let leftovers = $state<Leftover[]>([]);
	let mealType = $state<MealTypeT>('dinner');
	let finishing = $state(false);

	function openFinish() {
		if (!recipe) return;
		const pantry = new Map(kitchen.pantry.map((p) => [p.id, p]));
		usages = recipe.content.ingredients.flatMap((ing) => {
			const item = ing.pantry_item_id ? pantry.get(ing.pantry_item_id) : undefined;
			if (!item || item.tracking !== 'exact') return [];
			return [
				{
					pantry_item_id: item.id,
					name: item.name,
					unit: item.unit,
					quantity: ing.use_quantity ?? 0,
					available: item.quantity ?? 0
				}
			];
		});
		leftovers = [];
		mealType = mealTypeNow();
		finishOpen = true;
	}

	function addLeftover() {
		leftovers.push({
			name: `Rest: ${recipe?.title ?? ''}`.slice(0, 80),
			quantity: 1,
			unit: 'Portion',
			location: 'fridge',
			best_before: isoDate(2)
		});
	}

	async function finish() {
		if (!recipe) return;
		finishing = true;
		const { error } = await supabase.rpc('finish_cooking', {
			p_recipe_id: recipe.id,
			p_usages: usages
				.filter((u) => u.quantity > 0)
				.map(({ pantry_item_id, quantity }) => ({ pantry_item_id, quantity })),
			p_leftovers: leftovers.filter((l) => l.name.trim() && l.quantity > 0),
			p_meal_type: mealType
		});
		finishing = false;
		if (error) return notify(error.message, 'error');
		finishOpen = false;
		timers.list.forEach((t) => t.id.startsWith(recipe.id) && timers.stop(t.id));
		notify('Guten Appetit! Vorrat ist aktualisiert.');
	}

	// ---------------------------------------------------------------- other actions
	let discardOpen = $state(false);

	async function discard() {
		if (!recipe) return;
		const id = recipe.id;
		discardOpen = false;
		await kitchen.write('recipes', () =>
			supabase.from('recipes').update({ status: 'discarded' }).eq('id', id)
		);
	}

	function toggleFavorite() {
		if (!recipe) return;
		const value = !recipe.is_favorite;
		recipe.is_favorite = value;
		kitchen.write('recipes', () =>
			supabase.from('recipes').update({ is_favorite: value }).eq('id', recipe.id)
		);
	}
</script>

<svelte:head><title>Kochen · Jeff</title></svelte:head>

{#if timers.list.length}
	<div class="timers" role="timer">
		{#each timers.list as t (t.id)}
			<button
				class="timer"
				class:ring={t.done}
				onclick={() => timers.stop(t.id)}
				aria-label="Timer {t.label} stoppen"
			>
				<Icon name="timer" size={16} />
				<span class="label">{t.label}</span>
				<strong>{t.done ? 'Fertig!' : clock(timers.remaining(t))}</strong>
			</button>
		{/each}
	</div>
{/if}

<div class="page">
	{#if recipe}
		<RecipeView {recipe} {progress} ontoggle={toggle} />

		<div class="stack">
			<button class="btn primary block" onclick={openFinish}><Icon name="check" /> Fertig gekocht</button>
			<div class="row">
				<button class="btn block" onclick={toggleFavorite}>
					<Icon name="star" filled={recipe.is_favorite} size={18} />
					{recipe.is_favorite ? 'Favorit' : 'Merken'}
				</button>
				<button class="btn block danger" onclick={() => (discardOpen = true)}>Verwerfen</button>
			</div>
		</div>
	{:else}
		<header class="page-head">
			<p class="eyebrow">
				{new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}
			</p>
			<h1>Was kochen wir?</h1>
		</header>
		<div class="card empty">
			<Icon name="cook" size={40} />
			<h2>Noch kein Rezept</h2>
			<p class="muted">
				Sag deinem Chat, wie viel Zeit und Lust du hast. Jeff kennt deinen Vorrat, und das Rezept erscheint
				sofort hier.
			</p>
			<p class="tiny muted">„Ich hab 25 Minuten und Bock auf was Herzhaftes.“</p>
		</div>
		{#if kitchen.cooked.length}
			<section>
				<h2 class="section-title">Zuletzt gekocht</h2>
				<div class="list">
					{#each kitchen.cooked.slice(0, 5) as r (r.id)}
						<a class="list-item link" href="{resolve('/rezept')}?id={r.id}">
							<span class="grow">{r.title}</span>
							{#if r.is_favorite}<span class="fav"><Icon name="star" filled size={16} /></span>{/if}
							<Icon name="chevron" size={18} />
						</a>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</div>

<Sheet bind:open={finishOpen} title="Kochen abschließen">
	{#if usages.length}
		<section class="stack">
			<p class="muted small">So viel wird vom Vorrat abgezogen. Passe an, was du wirklich verbraucht hast.</p>
			<div class="list">
				{#each usages as u (u.pantry_item_id)}
					<label class="list-item">
						<span class="grow">
							{u.name}<br /><span class="tiny muted">noch {num(u.available)} {u.unit}</span>
						</span>
						<input
							class="input qty"
							type="number"
							min="0"
							step="any"
							inputmode="decimal"
							bind:value={u.quantity}
						/>
						<span class="unit muted small">{u.unit}</span>
					</label>
				{/each}
			</div>
		</section>
	{:else}
		<p class="muted small">Keine gezählten Zutaten in diesem Rezept – es wird nichts abgezogen.</p>
	{/if}

	<section class="stack">
		<div class="spread">
			<h3>Reste aufheben</h3>
			<button class="btn small" onclick={addLeftover}><Icon name="plus" size={16} /> Rest</button>
		</div>
		{#each leftovers as l, i (i)}
			<div class="card leftover">
				<input class="input" bind:value={l.name} aria-label="Name" maxlength="80" />
				<div class="row">
					<input
						class="input qty"
						type="number"
						min="0"
						step="any"
						bind:value={l.quantity}
						aria-label="Menge"
					/>
					<input class="input" bind:value={l.unit} aria-label="Einheit" maxlength="20" />
				</div>
				<div class="row">
					<select class="input" bind:value={l.location} aria-label="Lagerort">
						{#each LOCATIONS as loc (loc)}<option value={loc}>{LOCATION_LABEL[loc]}</option>{/each}
					</select>
					<input class="input" type="date" bind:value={l.best_before} aria-label="Haltbar bis" />
				</div>
				<button class="btn small danger" onclick={() => leftovers.splice(i, 1)}>Entfernen</button>
			</div>
		{/each}
	</section>

	<label class="field">
		Mahlzeit
		<select class="input" bind:value={mealType}>
			{#each MEAL_TYPES as m (m)}<option value={m}>{MEAL_LABEL[m]}</option>{/each}
		</select>
	</label>

	<button class="btn primary block" disabled={finishing} onclick={finish}>
		{finishing ? 'Speichert…' : 'Bestätigen und Vorrat aktualisieren'}
	</button>
</Sheet>

<Sheet bind:open={discardOpen} title="Rezept verwerfen?">
	<p class="muted">Das Rezept wird abgelegt, ohne etwas vom Vorrat abzuziehen.</p>
	<button class="btn block danger" onclick={discard}>Verwerfen</button>
</Sheet>

<style>
	.timers {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding: calc(8px + env(safe-area-inset-top, 0px)) 16px 8px;
		background: color-mix(in srgb, var(--bg) 85%, transparent);
		backdrop-filter: blur(20px);
		-webkit-backdrop-filter: blur(20px);
	}
	.timer {
		flex: none;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 14px;
		border-radius: 999px;
		background: var(--card);
		box-shadow: var(--shadow);
		font-size: 15px;
		font-variant-numeric: tabular-nums;
	}
	.timer .label {
		max-width: 140px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
	}
	.timer.ring {
		background: var(--accent);
		color: #fff;
		animation: pulse 1s ease-in-out infinite;
	}
	.timer.ring .label {
		color: #fff;
	}
	@keyframes pulse {
		50% {
			transform: scale(1.05);
		}
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.link {
		color: inherit;
		text-decoration: none;
	}
	.fav {
		color: var(--yellow);
		display: grid;
	}
	.qty {
		width: 90px;
		flex: none;
		text-align: right;
	}
	.unit {
		width: 56px;
	}
	.leftover {
		display: grid;
		gap: 8px;
		box-shadow: none;
	}
	.leftover .btn {
		justify-self: start;
	}
</style>
