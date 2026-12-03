<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import { kitchen, type Meal } from '#lib/kitchen.svelte.ts';
	import { FEELINGS, MEAL_LABEL } from '#lib/labels.ts';
	import { supabase } from '#lib/supabase.ts';
	import { mealTypeNow, relativeDay } from '#lib/util.ts';
	import { MEAL_TYPES, type MealTypeT } from '#shared/schema.ts';

	let view = $state<'meals' | 'recipes'>('meals');
	let favoritesOnly = $state(false);

	const days = $derived.by(() => {
		const map: Record<string, Meal[]> = {};
		for (const m of kitchen.meals) (map[relativeDay(m.eaten_at)] ??= []).push(m);
		return Object.entries(map);
	});
	const recipes = $derived(kitchen.cooked.filter((r) => !favoritesOnly || r.is_favorite));

	function patch(meal: Meal, row: Partial<Meal>) {
		Object.assign(meal, row);
		kitchen.write('meals', () => supabase.from('meals').update(row).eq('id', meal.id));
	}

	// ---------------------------------------------------------------- add / note
	let addOpen = $state(false);
	let title = $state('');
	let mealType = $state<MealTypeT>('lunch');
	let lactose = $state(false);

	function openAdd() {
		title = '';
		mealType = mealTypeNow();
		lactose = false;
		addOpen = true;
	}

	async function add() {
		if (!title.trim()) return;
		addOpen = false;
		await kitchen.write('meals', () =>
			supabase.from('meals').insert({ title: title.trim(), meal_type: mealType, contains_lactose: lactose })
		);
	}

	let noteMeal = $state<Meal | null>(null);
	let noteText = $state('');
	let noteOpen = $state(false);
	function openNote(meal: Meal) {
		noteMeal = meal;
		noteText = meal.feeling_note;
		noteOpen = true;
	}
</script>

<svelte:head><title>Verlauf · Jeff</title></svelte:head>

<div class="page">
	<header class="page-head spread">
		<div>
			<p class="eyebrow">Letzte Wochen</p>
			<h1>Verlauf</h1>
		</div>
		{#if view === 'meals'}<button class="btn small" onclick={openAdd}>
				<Icon name="plus" size={18} /> Essen
			</button>{/if}
	</header>

	<div class="segmented" role="group" aria-label="Ansicht">
		<button aria-pressed={view === 'meals'} onclick={() => (view = 'meals')}>Gegessen</button>
		<button aria-pressed={view === 'recipes'} onclick={() => (view = 'recipes')}>Rezepte</button>
	</div>

	{#if view === 'meals'}
		<p class="muted small hint">
			Wie ging es dir danach? Ein Tipp genügt – Jeff erkennt mit der Zeit Muster.
		</p>
		{#each days as [day, meals] (day)}
			<section>
				<h2 class="section-title">{day}</h2>
				<ul class="list">
					{#each meals as meal (meal.id)}
						<li class="meal">
							<div class="spread">
								<div class="grow">
									<span class="tiny muted">{MEAL_LABEL[meal.meal_type]}</span>
									<p>{meal.title}</p>
								</div>
								<button
									class="pill"
									class:yellow={meal.contains_lactose}
									onclick={() => patch(meal, { contains_lactose: !meal.contains_lactose })}
									aria-pressed={meal.contains_lactose === true}
								>
									Laktose
								</button>
							</div>
							<div class="spread">
								<div class="faces" role="group" aria-label="Wie ging es dir danach?">
									{#each FEELINGS as face, i (i)}
										<button
											class="face"
											aria-pressed={meal.feeling === i + 1}
											aria-label="Gefühl {i + 1} von 5"
											onclick={() => patch(meal, { feeling: meal.feeling === i + 1 ? null : i + 1 })}
										>
											{face}
										</button>
									{/each}
								</div>
								<button class="btn small" onclick={() => openNote(meal)}>
									{meal.feeling_note ? 'Notiz ✓' : 'Notiz'}
								</button>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<div class="card empty">
				<Icon name="clock" size={40} />
				<h2>Noch nichts notiert</h2>
				<p class="muted">
					Gekochte Rezepte landen automatisch hier. Anderes Essen kannst du ergänzen oder dem Chat erzählen.
				</p>
			</div>
		{/each}
	{:else}
		<label class="row small">
			<input type="checkbox" bind:checked={favoritesOnly} /> Nur Favoriten
		</label>
		{#if recipes.length}
			<ul class="list">
				{#each recipes as r (r.id)}
					<li>
						<a class="list-item link" href="{resolve('/rezept')}?id={r.id}">
							<span class="grow">
								{r.title}<br /><span class="tiny muted">{r.cooked_at ? relativeDay(r.cooked_at) : ''}</span>
							</span>
							{#if r.is_favorite}<span class="fav"><Icon name="star" filled size={16} /></span>{/if}
							<Icon name="chevron" size={18} />
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">Noch keine gekochten Rezepte.</p>
		{/if}
	{/if}
</div>

<Sheet bind:open={addOpen} title="Was hast du gegessen?">
	<input class="input" placeholder="z. B. Döner, Müsli mit Banane" bind:value={title} maxlength="120" />
	<div class="segmented" role="group" aria-label="Mahlzeit">
		{#each MEAL_TYPES as m (m)}
			<button aria-pressed={mealType === m} onclick={() => (mealType = m)}>{MEAL_LABEL[m]}</button>
		{/each}
	</div>
	<label class="row"><input type="checkbox" bind:checked={lactose} /> Enthielt Laktose</label>
	<button class="btn primary block" onclick={add}>Notieren</button>
</Sheet>

<Sheet bind:open={noteOpen} title="Wie ging es dir?">
	<textarea
		class="input"
		bind:value={noteText}
		maxlength="500"
		placeholder="z. B. Bauch leicht gebläht nach 1 h"></textarea>
	<button
		class="btn primary block"
		onclick={() => {
			if (noteMeal) patch(noteMeal, { feeling_note: noteText });
			noteOpen = false;
		}}
	>
		Sichern
	</button>
</Sheet>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.hint {
		padding: 0 4px;
	}
	.meal {
		display: grid;
		gap: 10px;
		padding: 12px 16px;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.faces {
		display: flex;
		gap: 4px;
	}
	.face {
		width: 38px;
		height: 38px;
		border-radius: 50%;
		font-size: 20px;
		filter: grayscale(1);
		opacity: 0.45;
		transition:
			transform 0.12s ease,
			opacity 0.12s ease;
	}
	.face[aria-pressed='true'] {
		filter: none;
		opacity: 1;
		background: var(--accent-soft);
		transform: scale(1.08);
	}
	.link {
		color: inherit;
		text-decoration: none;
	}
	.fav {
		color: var(--yellow);
		display: grid;
	}
	input[type='checkbox'] {
		width: 20px;
		height: 20px;
		accent-color: var(--accent);
	}
</style>
