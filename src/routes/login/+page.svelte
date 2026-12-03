<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { kitchen } from '#lib/kitchen.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import { safeRedirect } from '#lib/util.ts';

	let email = $state('');
	let password = $state('');
	let mode = $state<'password' | 'link'>('password');
	let busy = $state(false);
	let message = $state('');
	let error = $state('');

	const target = $derived(safeRedirect(page.url.searchParams.get('redirect')));
	const base = resolve('/').replace(/\/$/, '');

	$effect(() => {
		if (kitchen.session) goto(base + target, { replaceState: true });
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		error = message = '';
		const result =
			mode === 'password'
				? await supabase.auth.signInWithPassword({ email, password })
				: await supabase.auth.signInWithOtp({
						email,
						options: { emailRedirectTo: location.origin + base + target, shouldCreateUser: false }
					});
		busy = false;
		if (result.error) error = 'Anmeldung fehlgeschlagen. Prüfe E-Mail und Passwort.';
		else if (mode === 'link') message = 'Der Link ist unterwegs. Öffne ihn auf diesem Gerät.';
	}
</script>

<svelte:head><title>Anmelden · Jeff</title></svelte:head>

<main>
	<form class="card" onsubmit={submit}>
		<img src="{base}/icon.svg" alt="" width="64" height="64" />
		<h1>Jeff</h1>
		<p class="muted">Dein Küchen-Gedächtnis.</p>

		<div class="segmented" role="group" aria-label="Anmeldeart">
			<button type="button" aria-pressed={mode === 'password'} onclick={() => (mode = 'password')}>
				Passwort
			</button>
			<button type="button" aria-pressed={mode === 'link'} onclick={() => (mode = 'link')}>
				E-Mail-Link
			</button>
		</div>

		<input class="input" type="email" autocomplete="email" placeholder="E-Mail" required bind:value={email} />
		{#if mode === 'password'}
			<input
				class="input"
				type="password"
				autocomplete="current-password"
				placeholder="Passwort"
				required
				bind:value={password}
			/>
		{/if}
		<button class="btn primary block" disabled={busy}>{busy ? 'Einen Moment…' : 'Anmelden'}</button>
		{#if error}<p class="note error" role="alert">{error}</p>{/if}
		{#if message}<p class="note" role="status">{message}</p>{/if}
	</form>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 24px 16px;
	}
	form {
		width: 100%;
		max-width: 380px;
		display: grid;
		gap: 14px;
		justify-items: center;
		padding: 32px 24px;
		text-align: center;
	}
	img {
		border-radius: 16px;
	}
	.segmented {
		width: 100%;
	}
	.note {
		font-size: 15px;
		color: var(--muted);
	}
	.note.error {
		color: var(--red);
	}
</style>
