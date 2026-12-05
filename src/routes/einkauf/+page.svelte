<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import { kitchen, type ShoppingItem } from '#lib/kitchen.svelte.ts';
	import { CATEGORY_LABEL, LOCATION_LABEL } from '#lib/labels.ts';
	import { supabase } from '#lib/supabase.ts';
	import { notify } from '#lib/toast.svelte.ts';
	import { CATEGORIES, LOCATIONS } from '#shared/schema.ts';

	const groups = $derived(
		CATEGORIES.map((category) => ({
			category,
			items: kitchen.shopping.filter((i) => i.category === category)
		})).filter((g) => g.items.length)
	);
	const checked = $derived(kitchen.shopping.filter((i) => i.checked));

	function toggle(item: ShoppingItem) {
		item.checked = !item.checked;
		const value = item.checked;
		kitchen.write('shopping_items', () =>
			supabase.from('shopping_items').update({ checked: value }).eq('id', item.id)
		);
	}

	// ---------------------------------------------------------------- quick add
	let quick = $state('');
	async function quickAdd(event: SubmitEvent) {
		event.preventDefault();
		const name = quick.trim();
		if (!name) return;
		quick = '';
		await kitchen.write('shopping_items', () =>
			supabase.from('shopping_items').insert({ name: name.slice(0, 80) })
		);
	}

	// ---------------------------------------------------------------- edit
	type Draft = Omit<ShoppingItem, 'created_at' | 'checked' | 'pantry_item_id'>;
	let draft = $state<Draft | null>(null);
	let editOpen = $state(false);

	function edit(item: ShoppingItem) {
		draft = {
			id: item.id,
			name: item.name,
			amount: item.amount,
			category: item.category,
			note: item.note,
			storage_tip: item.storage_tip,
			stock_tracking: item.stock_tracking,
			stock_quantity: item.stock_quantity,
			stock_unit: item.stock_unit,
			stock_location: item.stock_location
		};
		editOpen = true;
	}

	async function save() {
		if (!draft || !draft.name.trim()) return;
		const { id, ...row } = $state.snapshot(draft);
		if (row.stock_tracking !== 'exact') row.stock_quantity = null;
		else row.stock_quantity ||= 1;
		editOpen = false;
		await kitchen.write('shopping_items', () => supabase.from('shopping_items').update(row).eq('id', id));
	}

	async function remove() {
		if (!draft) return;
		const id = draft.id;
		editOpen = false;
		await kitchen.write('shopping_items', () => supabase.from('shopping_items').delete().eq('id', id));
	}

	// ---------------------------------------------------------------- checkout
	let reviewOpen = $state(false);
	let tipsOpen = $state(false);
	let tips = $state<{ name: string; storage_tip: string }[]>([]);
	let busy = $state(false);

	async function checkout() {
		busy = true;
		const { data, error } = await supabase.rpc('checkout');
		busy = false;
		if (error) return notify(error.message, 'error');
		reviewOpen = false;
		const bought = (data ?? []) as { name: string; storage_tip: string }[];
		tips = bought.filter((b) => b.storage_tip);
		if (tips.length) tipsOpen = true;
		else notify(`${bought.length} ${bought.length === 1 ? 'Artikel' : 'Artikel'} im Vorrat`);
	}
</script>

<svelte:head><title>Einkauf · Jeff</title></svelte:head>

<div class="page">
	<header class="page-head">
		<p class="eyebrow">{kitchen.shopping.length} offen</p>
		<h1>Einkauf</h1>
	</header>

	<form class="row" onsubmit={quickAdd}>
		<input
			class="input"
			placeholder="Hinzufügen …"
			bind:value={quick}
			maxlength="80"
			aria-label="Artikel hinzufügen"
		/>
		<button class="btn" aria-label="Hinzufügen"><Icon name="plus" /></button>
	</form>

	{#each groups as group (group.category)}
		<section>
			<h2 class="section-title">{CATEGORY_LABEL[group.category]}</h2>
			<ul class="list">
				{#each group.items as item (item.id)}
					<li class="item">
						<button class="list-item main" onclick={() => toggle(item)} aria-pressed={item.checked}>
							<span class="check" class:on={item.checked}>
								{#if item.checked}<Icon name="check" size={16} />{/if}
							</span>
							<span class="text" class:done={item.checked}>
								<span>{item.name}</span>
								{#if item.note}<span class="tiny muted">{item.note}</span>{/if}
							</span>
							{#if item.amount}<span class="amount muted small">{item.amount}</span>{/if}
						</button>
						<button class="icon-btn" onclick={() => edit(item)} aria-label="{item.name} bearbeiten">
							<Icon name="more" />
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<div class="card empty">
			<Icon name="bag" size={40} />
			<h2>Liste ist leer</h2>
			<p class="muted">Sag deinem Chat „Ich geh gleich einkaufen“ – Jeff plant mit deinem Vorrat.</p>
		</div>
	{/each}
</div>

{#if checked.length}
	<div class="spacer"></div>
	<div class="checkout">
		<button class="btn primary block" onclick={() => (reviewOpen = true)}>
			<Icon name="cart" /> Einkauf abschließen ({checked.length})
		</button>
	</div>
{/if}

<Sheet bind:open={reviewOpen} title="Einkauf abschließen">
	<section class="stack">
		<h3>Kommt in den Vorrat</h3>
		<ul class="list">
			{#each checked as item (item.id)}
				<li class="list-item">
					<span class="grow">{item.name}</span>
					<span class="muted small">
						{#if item.stock_tracking === 'exact'}+{item.stock_quantity} {item.stock_unit}
						{:else if item.stock_tracking === 'basic'}aufgefüllt
						{:else}nicht im Vorrat{/if}
					</span>
				</li>
			{/each}
		</ul>
	</section>
	{#if kitchen.shopping.length > checked.length}
		<p class="muted small">
			{kitchen.shopping.length - checked.length} nicht gekaufte Artikel bleiben auf der Liste für das nächste Mal.
		</p>
	{/if}
	<button class="btn primary block" disabled={busy} onclick={checkout}>
		{busy ? 'Bucht…' : 'So gekauft'}
	</button>
</Sheet>

<Sheet bind:open={tipsOpen} title="Richtig lagern">
	<ul class="list">
		{#each tips as tip, i (i)}
			<li class="list-item tip">
				<strong>{tip.name}</strong>
				<span class="small muted">{tip.storage_tip}</span>
			</li>
		{/each}
	</ul>
	<button class="btn primary block" onclick={() => (tipsOpen = false)}>Alles verstaut</button>
</Sheet>

<Sheet bind:open={editOpen} title="Artikel">
	{#if draft}
		<label class="field">Name<input class="input" bind:value={draft.name} maxlength="80" /></label>
		<div class="row">
			<label class="field grow">Menge<input class="input" bind:value={draft.amount} maxlength="40" /></label>
			<label class="field grow">
				Abteilung
				<select class="input" bind:value={draft.category}>
					{#each CATEGORIES as c (c)}<option value={c}>{CATEGORY_LABEL[c]}</option>{/each}
				</select>
			</label>
		</div>
		<label class="field">Notiz<input class="input" bind:value={draft.note} maxlength="200" /></label>

		<fieldset class="card stack">
			<legend class="tiny muted">Nach dem Kauf im Vorrat</legend>
			<div class="segmented" role="group" aria-label="Vorrat">
				<button
					type="button"
					aria-pressed={draft.stock_tracking === 'exact'}
					onclick={() => draft && (draft.stock_tracking = 'exact')}
				>
					Gezählt
				</button>
				<button
					type="button"
					aria-pressed={draft.stock_tracking === 'basic'}
					onclick={() => draft && (draft.stock_tracking = 'basic')}
				>
					Basic
				</button>
				<button
					type="button"
					aria-pressed={draft.stock_tracking === null}
					onclick={() => draft && (draft.stock_tracking = null)}
				>
					Nicht erfassen
				</button>
			</div>
			{#if draft.stock_tracking === 'exact'}
				<div class="row">
					<input
						class="input"
						type="number"
						min="0"
						step="any"
						bind:value={draft.stock_quantity}
						aria-label="Menge im Vorrat"
					/>
					<input
						class="input"
						bind:value={draft.stock_unit}
						placeholder="Einheit"
						maxlength="20"
						aria-label="Einheit"
					/>
				</div>
			{/if}
			{#if draft.stock_tracking}
				<select class="input" bind:value={draft.stock_location} aria-label="Lagerort">
					{#each LOCATIONS as l (l)}<option value={l}>{LOCATION_LABEL[l]}</option>{/each}
				</select>
			{/if}
		</fieldset>

		<button class="btn primary block" onclick={save}>Sichern</button>
		<button class="btn block danger" onclick={remove}><Icon name="trash" size={18} /> Löschen</button>
	{/if}
</Sheet>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.item {
		display: flex;
		align-items: center;
		padding-right: 8px;
	}
	.main {
		flex: 1;
		min-width: 0;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: grid;
		overflow-wrap: anywhere;
	}
	/* Long amounts ("1 kleiner Laib / geschnitten") wrap instead of covering the name. */
	.amount {
		flex: 0 1 auto;
		max-width: 40%;
		text-align: right;
		line-height: 1.25;
		overflow-wrap: break-word;
	}
	.done {
		color: var(--faint);
		text-decoration: line-through;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.checkout {
		position: fixed;
		left: 0;
		right: 0;
		bottom: calc(64px + var(--safe-bottom));
		padding: 10px 16px;
		max-width: 720px;
		margin: 0 auto;
		z-index: 9;
	}
	.spacer {
		height: 72px;
	}
	.checkout .btn {
		box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
	}
	.tip {
		display: grid;
		gap: 2px;
	}
	fieldset {
		border: 0;
		margin: 0;
		box-shadow: none;
	}
	legend {
		padding: 0;
		margin-bottom: 4px;
	}
</style>
