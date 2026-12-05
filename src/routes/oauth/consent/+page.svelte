<script lang="ts">
	// Supabase Auth sends the chat app here when it asks for access to Jeff.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { kitchen } from '#lib/kitchen.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import type { OAuthAuthorizationDetails } from '@supabase/supabase-js';

	const id = page.url.searchParams.get('authorization_id') ?? '';
	// GitHub Pages cannot send X-Frame-Options, so refuse to run inside a frame (clickjacking).
	const framed = typeof window !== 'undefined' && window.top !== window.self;

	let details = $state<OAuthAuthorizationDetails | null>(null);
	let error = $state('');
	let busy = $state(false);

	$effect(() => {
		if (!kitchen.ready || framed) return;
		if (!id) {
			error = 'Ungültige Anfrage.';
			return;
		}
		if (!kitchen.session) {
			const back = `/oauth/consent?authorization_id=${encodeURIComponent(id)}`;
			goto(`${resolve('/login')}?redirect=${encodeURIComponent(back)}`, { replaceState: true });
			return;
		}
		void load();
	});

	async function load() {
		const { data, error: e } = await supabase.auth.oauth.getAuthorizationDetails(id);
		if (e || !data)
			error = `Die Anfrage ist abgelaufen oder ungültig. Starte die Verbindung im Chat neu. (${e?.message ?? 'keine Daten'})`;
		else if ('authorization_id' in data) details = data;
		else location.assign(data.redirect_url);
	}

	async function decide(approve: boolean) {
		busy = true;
		const opts = { skipBrowserRedirect: true };
		const { data, error: e } = approve
			? await supabase.auth.oauth.approveAuthorization(id, opts)
			: await supabase.auth.oauth.denyAuthorization(id, opts);
		if (e || !data?.redirect_url) {
			busy = false;
			error = `Das hat nicht geklappt. Bitte versuche es erneut. (${e?.message ?? 'keine Weiterleitung'})`;
			return;
		}
		location.assign(data.redirect_url);
	}

	const clientName = $derived(details?.client.name || 'Eine App');
	const host = $derived.by(() => {
		try {
			return details ? new URL(details.redirect_uri).host : '';
		} catch {
			return details?.redirect_uri ?? '';
		}
	});
</script>

<svelte:head><title>Zugriff erlauben · Jeff</title></svelte:head>

<main>
	<section class="card">
		{#if framed}
			<p>Diese Seite kann aus Sicherheitsgründen nicht eingebettet werden.</p>
		{:else if error}
			<h2>Verbindung nicht möglich</h2>
			<p class="muted">{error}</p>
		{:else if details}
			<p class="eyebrow">Chat verbinden</p>
			<h1>{clientName} möchte auf Jeff zugreifen</h1>
			<p class="muted">
				Die App kann dann deinen Vorrat, deine Einkaufsliste, Rezepte, dein Profil und dein Essens-Log lesen
				und ändern – nur für <strong>{kitchen.session?.user.email}</strong>.
			</p>
			<p class="tiny muted">Rückleitung an <strong>{host}</strong></p>
			<div class="actions">
				<button class="btn" disabled={busy} onclick={() => decide(false)}>Ablehnen</button>
				<button class="btn primary" disabled={busy} onclick={() => decide(true)}>Erlauben</button>
			</div>
			<p class="tiny muted">Du kannst den Zugriff jederzeit im Profil widerrufen.</p>
		{:else}
			<p class="muted">Lädt…</p>
		{/if}
	</section>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 24px 16px;
	}
	section {
		max-width: 420px;
		display: grid;
		gap: 14px;
		padding: 28px 24px;
	}
	h1 {
		font-size: 26px;
	}
	.actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
		margin-top: 6px;
	}
</style>
