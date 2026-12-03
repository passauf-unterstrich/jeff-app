<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import RecipeView from '#lib/components/RecipeView.svelte';
	import { kitchen, unwrap, type Recipe } from '#lib/kitchen.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import { notify } from '#lib/toast.svelte.ts';

	const id = $derived(page.url.searchParams.get('id') ?? '');
	let recipe = $state<Recipe | null>(null);
	let missing = $state(false);

	$effect(() => {
		const known = kitchen.cooked.find((r) => r.id === id);
		if (known) recipe = known;
		else if (id)
			supabase
				.from('recipes')
				.select('*')
				.eq('id', id)
				.maybeSingle()
				.then((res) => ((recipe = res.data as Recipe | null), (missing = !res.data)));
	});

	async function cookAgain() {
		if (!recipe) return;
		try {
			unwrap(
				await supabase.from('recipes').insert({
					title: recipe.title,
					servings: recipe.servings,
					total_minutes: recipe.total_minutes,
					content: recipe.content,
					status: 'active'
				})
			);
			goto(resolve('/'));
		} catch (e) {
			notify(e instanceof Error ? e.message : 'Fehler', 'error');
		}
	}
</script>

<svelte:head><title>{recipe?.title ?? 'Rezept'} · Jeff</title></svelte:head>

<div class="page">
	<a class="back" href={resolve('/verlauf')}><Icon name="back" size={18} /> Verlauf</a>
	{#if recipe}
		<RecipeView {recipe} />
		<button class="btn primary block" onclick={cookAgain}><Icon name="cook" /> Nochmal kochen</button>
	{:else if missing}
		<p class="muted">Rezept nicht gefunden.</p>
	{/if}
</div>

<style>
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--accent);
		text-decoration: none;
		font-weight: 500;
	}
</style>
