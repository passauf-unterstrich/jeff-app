<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { OAuthGrant } from '@supabase/supabase-js';
	import { COACH_PROMPT } from '#shared/coach.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { kitchen } from '#lib/kitchen.svelte.ts';
	import { connectorUrl, supabase } from '#lib/supabase.ts';
	import { notify } from '#lib/toast.svelte.ts';

	let kitchenText = $state(kitchen.profile.kitchen);
	let preferences = $state(kitchen.profile.preferences);
	let saving = $state(false);
	const dirty = $derived(
		kitchenText !== kitchen.profile.kitchen || preferences !== kitchen.profile.preferences
	);

	async function save() {
		saving = true;
		const ok = await kitchen.write('profiles', () =>
			supabase.from('profiles').upsert({ kitchen: kitchenText, preferences }, { onConflict: 'user_id' })
		);
		saving = false;
		if (ok) {
			kitchen.profile = { kitchen: kitchenText, preferences };
			notify('Gespeichert');
		}
	}

	async function copy(text: string, label: string) {
		await navigator.clipboard.writeText(text);
		notify(`${label} kopiert`);
	}

	// ---------------------------------------------------------------- connected chats
	let grants = $state<OAuthGrant[]>([]);
	async function loadGrants() {
		const { data } = await supabase.auth.oauth.listGrants();
		grants = data ?? [];
	}
	$effect(() => void loadGrants());

	async function revoke(grant: OAuthGrant) {
		const { error } = await supabase.auth.oauth.revokeGrant({ clientId: grant.client.id });
		if (error) notify(error.message, 'error');
		else {
			notify('Zugriff widerrufen');
			loadGrants();
		}
	}

	async function signOut() {
		await kitchen.signOut();
		goto(resolve('/login'));
	}
</script>

<svelte:head><title>Profil · Jeff</title></svelte:head>

<div class="page">
	<header class="page-head">
		<p class="eyebrow">{kitchen.session?.user.email}</p>
		<h1>Profil</h1>
	</header>

	<section class="card stack">
		<div>
			<h2>Was Jeff über dich weiß</h2>
			<p class="muted small">
				Der Chat liest das vor jeder Planung und ergänzt es, wenn du ihm etwas Neues erzählst.
			</p>
		</div>
		<label class="field">
			Küche & Ausstattung
			<textarea
				class="input"
				bind:value={kitchenText}
				maxlength="4000"
				placeholder="z. B. 2 schwache Ceranplatten, kein Ofen, 1 große Pfanne (28 cm), kleiner Topf, Stabmixer, wenig Arbeitsfläche"
			></textarea>
		</label>
		<label class="field">
			Geschmack, Ziele & Verträglichkeit
			<textarea
				class="input"
				bind:value={preferences}
				maxlength="4000"
				placeholder="z. B. Koche für 1, will zunehmen, leicht laktoseintolerant (laktosefrei bevorzugt), liebe Joghurt, Frühstück mal süß mal herzhaft"
			></textarea>
		</label>
		<button class="btn primary" disabled={!dirty || saving} onclick={save}>Sichern</button>
	</section>

	<section class="card stack">
		<div>
			<h2>Chat verbinden</h2>
			<p class="muted small">
				Damit planst du per Sprache oder Text in Claude oder ChatGPT – ohne API-Kosten, mit deinem normalen
				Abo.
			</p>
		</div>
		<div class="url">
			<code>{connectorUrl}</code>
			<button class="icon-btn" onclick={() => copy(connectorUrl, 'Adresse')} aria-label="Adresse kopieren">
				<Icon name="copy" size={18} />
			</button>
		</div>
		<details>
			<summary>Claude</summary>
			<ol class="small">
				<li>claude.ai → Einstellungen → Connectors → <em>Benutzerdefinierten Connector hinzufügen</em>.</li>
				<li>Name „Jeff“, die Adresse oben einfügen, hinzufügen.</li>
				<li><em>Verbinden</em> tippen, mit deinem Jeff-Konto anmelden und erlauben.</li>
				<li>Optional: ein Projekt „Jeff“ anlegen und die Anleitung unten als Projektanweisung einfügen.</li>
			</ol>
		</details>
		<details>
			<summary>ChatGPT</summary>
			<ol class="small">
				<li>Einstellungen → Apps & Connectors → Erweitert → Entwicklermodus einschalten.</li>
				<li><em>Erstellen</em>: Name „Jeff“, die Adresse oben, Authentifizierung OAuth.</li>
				<li>
					Anmelden und erlauben. Anleitung unten als Projektanweisung oder in einen eigenen GPT einfügen.
				</li>
			</ol>
		</details>
		<button class="btn" onclick={() => copy(COACH_PROMPT, 'Coach-Anleitung')}>
			<Icon name="copy" size={18} /> Coach-Anleitung kopieren
		</button>

		{#if grants.length}
			<div class="stack">
				<h3>Verbundene Apps</h3>
				<ul class="list inner">
					{#each grants as g (g.client.id)}
						<li class="list-item">
							<span class="grow">
								{g.client.name || 'Unbenannte App'}<br />
								<span class="tiny muted">seit {new Date(g.granted_at).toLocaleDateString('de-DE')}</span>
							</span>
							<button class="btn small danger" onclick={() => revoke(g)}>Widerrufen</button>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</section>

	<button class="btn block" onclick={signOut}>Abmelden</button>
</div>

<style>
	.url {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 6px 10px 14px;
		border-radius: var(--radius-sm);
		background: var(--fill);
	}
	code {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font-size: 14px;
	}
	details {
		border-top: 0.5px solid var(--line);
		padding-top: 10px;
	}
	summary {
		cursor: pointer;
		font-weight: 600;
	}
	ol {
		margin: 8px 0 0;
		padding-left: 20px;
		display: grid;
		gap: 4px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.inner {
		box-shadow: none;
		background: var(--fill);
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
</style>
