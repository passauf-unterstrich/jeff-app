<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import { kitchen, type PantryItem } from '#lib/kitchen.svelte.ts';
	import { LEVEL_LABEL, LEVEL_TONE, LOCATION_LABEL } from '#lib/labels.ts';
	import { supabase } from '#lib/supabase.ts';
	import { daysUntil, num } from '#lib/util.ts';
	import { LEVELS, LOCATIONS, type LocationT } from '#shared/schema.ts';

	let search = $state('');
	let place = $state<LocationT | 'all'>('all');

	const groups = $derived.by(() => {
		const q = search.trim().toLowerCase();
		const items = kitchen.pantry.filter(
			(p) => (place === 'all' || p.location === place) && (!q || p.name.toLowerCase().includes(q))
		);
		return LOCATIONS.map((location) => ({
			location,
			items: items.filter((i) => i.location === location)
		})).filter((g) => g.items.length);
	});

	const onList = $derived(new Set(kitchen.shopping.map((s) => s.name.trim().toLowerCase())));

	function expiry(item: PantryItem): { text: string; tone: string } | null {
		const d = daysUntil(item.best_before);
		if (d === null || d > 3) return null;
		if (d < 0) return { text: 'abgelaufen', tone: 'red' };
		return { text: d === 0 ? 'heute' : d === 1 ? 'morgen' : `${d} Tage`, tone: 'yellow' };
	}

	function patch(item: PantryItem, row: Partial<PantryItem>) {
		Object.assign(item, row);
		kitchen.write('pantry_items', () => supabase.from('pantry_items').update(row).eq('id', item.id));
	}

	/** Sensible +/- increment: 50 for grams and millilitres, otherwise 1. */
	const increment = (unit: string) => (/^(g|ml)$/i.test(unit.trim()) ? 50 : 1);

	function step(item: PantryItem, direction: 1 | -1) {
		const delta = direction * increment(item.unit);
		const quantity = Math.max(0, Number(((item.quantity ?? 0) + delta).toFixed(2)));
		patch(item, { quantity, level: quantity > 0 ? 'ok' : 'out' });
	}

	function cycle(item: PantryItem) {
		patch(item, { level: LEVELS[(LEVELS.indexOf(item.level) + 1) % LEVELS.length] });
	}

	async function addToList(item: PantryItem) {
		await kitchen.write('shopping_items', () =>
			supabase.from('shopping_items').insert({
				name: item.name,
				pantry_item_id: item.id,
				stock_tracking: item.tracking,
				stock_quantity: item.tracking === 'exact' ? 1 : null,
				stock_unit: item.unit,
				stock_location: item.location
			})
		);
	}

	// ---------------------------------------------------------------- edit / create
	type Draft = Omit<PantryItem, 'id' | 'is_leftover'> & { id: string | null };
	let draft = $state<Draft | null>(null);
	let editOpen = $state(false);

	function open(item?: PantryItem) {
		draft = item
			? { ...$state.snapshot(item), best_before: item.best_before ?? '' }
			: {
					id: null,
					name: search.trim(),
					tracking: 'exact',
					quantity: 1,
					unit: 'Stück',
					level: 'ok',
					location: place === 'all' ? 'fridge' : place,
					best_before: '',
					note: ''
				};
		editOpen = true;
	}

	async function save() {
		if (!draft || !draft.name.trim()) return;
		const { id, ...row } = $state.snapshot(draft);
		const clean = {
			...row,
			name: row.name.trim(),
			quantity: row.tracking === 'exact' ? Math.max(0, Number(row.quantity) || 0) : null,
			best_before: row.best_before || null
		};
		if (clean.tracking === 'exact') clean.level = (clean.quantity ?? 0) > 0 ? 'ok' : 'out';
		editOpen = false;
		await kitchen.write('pantry_items', () =>
			id
				? supabase.from('pantry_items').update(clean).eq('id', id)
				: supabase.from('pantry_items').insert(clean)
		);
	}

	async function remove() {
		if (!draft?.id) return;
		const id = draft.id;
		editOpen = false;
		await kitchen.write('pantry_items', () => supabase.from('pantry_items').delete().eq('id', id));
	}
</script>

<svelte:head><title>Vorrat · Jeff</title></svelte:head>

<div class="page">
	<header class="page-head spread">
		<div>
			<p class="eyebrow">{kitchen.pantry.length} Artikel</p>
			<h1>Vorrat</h1>
		</div>
		<button class="btn small" onclick={() => open()}><Icon name="plus" size={18} /> Neu</button>
	</header>

	<div class="stack">
		<label class="search">
			<Icon name="search" size={18} />
			<input
				class="input"
				type="search"
				placeholder="Suchen"
				bind:value={search}
				aria-label="Vorrat durchsuchen"
			/>
		</label>
		<div class="segmented" role="group" aria-label="Lagerort">
			<button aria-pressed={place === 'all'} onclick={() => (place = 'all')}>Alle</button>
			{#each LOCATIONS as l (l)}
				<button aria-pressed={place === l} onclick={() => (place = l)}>{LOCATION_LABEL[l]}</button>
			{/each}
		</div>
	</div>

	{#each groups as group (group.location)}
		<section>
			<h2 class="section-title">{LOCATION_LABEL[group.location]}</h2>
			<ul class="list">
				{#each group.items as item (item.id)}
					{@const exp = expiry(item)}
					{@const empty = item.tracking === 'exact' ? item.quantity === 0 : item.level === 'out'}
					<li class="list-item">
						<button class="name" onclick={() => open(item)}>
							<span class:faint={empty}>{item.name}</span>
							<span class="meta">
								{#if item.is_leftover}<span class="pill blue">Rest</span>{/if}
								{#if exp}<span class="pill {exp.tone}">{exp.text}</span>{/if}
								{#if item.note}<span class="tiny muted">{item.note}</span>{/if}
							</span>
						</button>

						{#if empty && !onList.has(item.name.trim().toLowerCase())}
							<button class="pill accent" onclick={() => addToList(item)}>
								<Icon name="cart" size={14} /> Liste
							</button>
						{/if}

						{#if item.tracking === 'exact'}
							<div class="stepper">
								<button
									class="icon-btn"
									onclick={() => step(item, -1)}
									aria-label="{item.name} weniger"
									disabled={!item.quantity}
								>
									<Icon name="minus" size={18} />
								</button>
								<span class="qty">{num(item.quantity)} <span class="muted tiny">{item.unit}</span></span>
								<button class="icon-btn" onclick={() => step(item, 1)} aria-label="{item.name} mehr">
									<Icon name="plus" size={18} />
								</button>
							</div>
						{:else}
							<button
								class="pill {LEVEL_TONE[item.level]}"
								onclick={() => cycle(item)}
								aria-label="Stand von {item.name} ändern"
							>
								{LEVEL_LABEL[item.level]}
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<div class="card empty">
			<Icon name="box" size={40} />
			<h2>{search ? 'Nichts gefunden' : 'Vorrat ist leer'}</h2>
			<p class="muted">Erzähl deinem Chat, was in deiner Küche ist, oder lege Artikel hier an.</p>
		</div>
	{/each}
</div>

<Sheet bind:open={editOpen} title={draft?.id ? 'Artikel bearbeiten' : 'Neuer Artikel'}>
	{#if draft}
		<label class="field">Name<input class="input" bind:value={draft.name} maxlength="80" /></label>
		<div class="segmented" role="group" aria-label="Erfassung">
			<button aria-pressed={draft.tracking === 'exact'} onclick={() => draft && (draft.tracking = 'exact')}>
				Gezählt
			</button>
			<button aria-pressed={draft.tracking === 'basic'} onclick={() => draft && (draft.tracking = 'basic')}>
				Basic (Da/Wenig/Leer)
			</button>
		</div>
		{#if draft.tracking === 'exact'}
			<div class="row">
				<label class="field grow">
					Menge<input class="input" type="number" min="0" step="any" bind:value={draft.quantity} />
				</label>
				<label class="field grow">
					Einheit<input class="input" bind:value={draft.unit} maxlength="20" />
				</label>
			</div>
		{:else}
			<div class="segmented" role="group" aria-label="Stand">
				{#each LEVELS as l (l)}
					<button aria-pressed={draft.level === l} onclick={() => draft && (draft.level = l)}>
						{LEVEL_LABEL[l]}
					</button>
				{/each}
			</div>
		{/if}
		<div class="row">
			<label class="field grow">
				Lagerort
				<select class="input" bind:value={draft.location}>
					{#each LOCATIONS as l (l)}<option value={l}>{LOCATION_LABEL[l]}</option>{/each}
				</select>
			</label>
			<label class="field grow">
				Haltbar bis<input class="input" type="date" bind:value={draft.best_before} />
			</label>
		</div>
		<label class="field">Notiz<input class="input" bind:value={draft.note} maxlength="300" /></label>
		<button class="btn primary block" onclick={save}>Sichern</button>
		{#if draft.id}<button class="btn block danger" onclick={remove}>
				<Icon name="trash" size={18} /> Löschen
			</button>{/if}
	{/if}
</Sheet>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.search {
		position: relative;
		display: block;
		color: var(--muted);
	}
	.search :global(svg) {
		position: absolute;
		left: 12px;
		top: 50%;
		transform: translateY(-50%);
	}
	.search .input {
		padding-left: 38px;
	}
	.name {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 2px;
		text-align: left;
	}
	.meta {
		display: flex;
		gap: 6px;
		align-items: center;
		flex-wrap: wrap;
	}
	.meta:empty {
		display: none;
	}
	.faint {
		color: var(--faint);
	}
	.stepper {
		display: flex;
		align-items: center;
	}
	.qty {
		min-width: 64px;
		text-align: center;
		font-variant-numeric: tabular-nums;
		font-weight: 600;
	}
	.icon-btn:disabled {
		opacity: 0.3;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
</style>
