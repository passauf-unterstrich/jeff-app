<script lang="ts">
	import type { Recipe } from '#lib/kitchen.svelte.ts';
	import { kitchen } from '#lib/kitchen.svelte.ts';
	import { timers } from '#lib/timers.svelte.ts';
	import { LOCATION_LABEL } from '#lib/labels.ts';
	import Icon from './Icon.svelte';

	let {
		recipe,
		progress = {},
		ontoggle
	}: {
		recipe: Recipe;
		progress?: Record<string, boolean>;
		/** Without it the recipe is read-only (history view). */
		ontoggle?: (key: string) => void;
	} = $props();

	const c = $derived(recipe.content);
	const interactive = $derived(Boolean(ontoggle));
	const current = $derived(c.steps.findIndex((_, i) => !progress[`s${i}`]));
	const prepDone = $derived(c.prep.filter((_, i) => progress[`p${i}`]).length);
	let openScience = $state<number | null>(null);

	const pantryById = $derived(new Map(kitchen.pantry.map((p) => [p.id, p])));
</script>

<article class="stack">
	<header class="page-head">
		<p class="eyebrow">
			{recipe.servings}
			{recipe.servings === 1
				? 'Portion'
				: 'Portionen'}{#if recipe.total_minutes}&ensp;·&ensp;{recipe.total_minutes} Min.{/if}
		</p>
		<h1>{recipe.title}</h1>
		{#if c.summary}<p class="muted">{c.summary}</p>{/if}
		{#if c.learning_focus}
			<p><span class="pill accent"><Icon name="spark" size={14} /> {c.learning_focus}</span></p>
		{/if}
	</header>

	{#if c.flavor_logic}
		<section class="card tint">
			<h3>Warum es schmeckt</h3>
			<p class="small">{c.flavor_logic}</p>
		</section>
	{/if}

	<section>
		<h2 class="section-title">Zutaten</h2>
		<ul class="list">
			{#each c.ingredients as ing, i (i)}
				{@const stock = ing.pantry_item_id ? pantryById.get(ing.pantry_item_id) : undefined}
				<li class="list-item">
					<span class="grow">
						{ing.name}{#if ing.optional}<span class="muted"> · optional</span>{/if}
					</span>
					{#if stock}
						<span class="tiny muted">{LOCATION_LABEL[stock.location]}</span>
					{/if}
					<span class="amount">{ing.amount}</span>
				</li>
			{/each}
		</ul>
		{#if c.equipment.length}
			<p class="tiny muted pad">Du brauchst: {c.equipment.join(', ')}</p>
		{/if}
	</section>

	{#if c.prep.length}
		<section>
			<h2 class="section-title spread">
				<span>Mise en Place</span><span>{prepDone}/{c.prep.length}</span>
			</h2>
			<ul class="list">
				{#each c.prep as text, i (i)}
					{@const done = progress[`p${i}`]}
					<li>
						<button
							class="list-item"
							disabled={!interactive}
							onclick={() => ontoggle?.(`p${i}`)}
							aria-pressed={done}
						>
							{#if interactive}<span class="check" class:on={done}>
									{#if done}<Icon name="check" size={16} />{/if}
								</span>{/if}
							<span class:done>{text}</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section>
		<h2 class="section-title">Ablauf</h2>
		<ol class="steps">
			{#each c.steps as step, i (i)}
				{@const done = progress[`s${i}`]}
				{@const active = interactive && i === current}
				<li class="card step" class:active class:done>
					<div class="spread top">
						<span class="num">{i + 1}</span>
						<h3 class="grow">{step.title}</h3>
						{#if interactive}
							<button
								class="check"
								class:on={done}
								onclick={() => ontoggle?.(`s${i}`)}
								aria-label="Schritt erledigt"
							>
								{#if done}<Icon name="check" size={16} />{/if}
							</button>
						{/if}
					</div>

					{#if !done || !interactive}
						<p>{step.instruction}</p>
						<div class="row wrap">
							{#if step.heat}<span class="pill"><Icon name="flame" size={14} /> {step.heat}</span>{/if}
							{#if step.background}<span class="pill blue">läuft nebenher</span>{/if}
							{#if step.timer_min}
								{#if interactive}
									{@const id = `${recipe.id}-${i}`}
									<button
										class="pill accent"
										onclick={() =>
											timers.running(id)
												? timers.stop(id)
												: timers.start(id, step.title, step.timer_min ?? 1)}
									>
										<Icon name="timer" size={14} />
										{timers.running(id) ? 'Timer stoppen' : `${step.timer_min} Min. Timer`}
									</button>
								{:else}
									<span class="pill"><Icon name="timer" size={14} /> {step.timer_min} Min.</span>
								{/if}
							{/if}
						</div>
						{#if step.goal}
							<p class="goal small"><strong>Ziel:</strong> {step.goal}</p>
						{/if}
						{#if step.science}
							<button class="why small" onclick={() => (openScience = openScience === i ? null : i)}>
								<Icon name="spark" size={16} /> Warum?
							</button>
							{#if openScience === i}<p class="science small">{step.science}</p>{/if}
						{/if}
					{/if}
				</li>
			{/each}
		</ol>
	</section>

	{#if c.serving || c.leftovers}
		<section class="card stack">
			{#if c.serving}
				<div>
					<h3>Anrichten</h3>
					<p class="small">{c.serving}</p>
				</div>
			{/if}
			{#if c.leftovers}
				<div>
					<h3>Reste</h3>
					<p class="small">{c.leftovers}</p>
				</div>
			{/if}
		</section>
	{/if}
</article>

<style>
	.grow {
		flex: 1;
		min-width: 0;
	}
	.amount {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.pad {
		padding: 8px 16px 0;
	}
	.tint {
		background: var(--accent-soft);
		box-shadow: none;
		display: grid;
		gap: 4px;
	}
	ul,
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.list-item:disabled {
		cursor: default;
		color: inherit;
	}
	.done {
		color: var(--faint);
		text-decoration: line-through;
	}
	.steps {
		display: grid;
		gap: 10px;
	}
	.step {
		display: grid;
		gap: 10px;
		transition: box-shadow 0.2s ease;
	}
	.step.active {
		box-shadow:
			0 0 0 2px var(--accent),
			var(--shadow);
	}
	.step.done {
		padding: 12px 16px;
		text-decoration: none;
	}
	.step.done h3 {
		color: var(--faint);
	}
	.top {
		justify-content: flex-start;
	}
	.num {
		flex: none;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--fill);
		font-size: 14px;
		font-weight: 700;
		color: var(--muted);
	}
	.active .num {
		background: var(--accent);
		color: #fff;
	}
	.wrap {
		flex-wrap: wrap;
		gap: 6px;
	}
	.goal {
		padding: 10px 12px;
		border-radius: var(--radius-sm);
		background: var(--green-soft);
	}
	.why {
		justify-self: start;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--accent);
		font-weight: 600;
	}
	.science {
		padding: 12px 14px;
		border-radius: var(--radius-sm);
		background: var(--accent-soft);
	}
</style>
