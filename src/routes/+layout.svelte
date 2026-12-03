<script lang="ts">
	import '../app.css';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { kitchen } from '#lib/kitchen.svelte.ts';
	import { toast } from '#lib/toast.svelte.ts';

	let { children } = $props();

	const PUBLIC = ['/login', '/oauth/consent'];
	const TABS: {
		href: '/' | '/einkauf' | '/vorrat' | '/verlauf' | '/profil';
		label: string;
		icon: IconName;
	}[] = [
		{ href: '/', label: 'Kochen', icon: 'cook' },
		{ href: '/einkauf', label: 'Einkauf', icon: 'cart' },
		{ href: '/vorrat', label: 'Vorrat', icon: 'box' },
		{ href: '/verlauf', label: 'Verlauf', icon: 'clock' },
		{ href: '/profil', label: 'Profil', icon: 'person' }
	];

	const route = $derived(page.route.id ?? '/');
	const isPublic = $derived(PUBLIC.includes(route));
	const openItems = $derived(kitchen.shopping.length);

	kitchen.start();

	$effect(() => {
		if (kitchen.ready && !kitchen.session && !isPublic) {
			const here = page.url.pathname.slice(resolve('/').length - 1) + page.url.search;
			goto(`${resolve('/login')}?redirect=${encodeURIComponent(here)}`, { replaceState: true });
		}
	});
</script>

{#if isPublic}
	{@render children()}
{:else if kitchen.session && kitchen.loaded}
	<main>{@render children()}</main>
	<nav aria-label="Bereiche">
		{#each TABS as tab (tab.href)}
			<a href={resolve(tab.href)} aria-current={route === tab.href ? 'page' : undefined}>
				<span class="icon">
					<Icon name={tab.icon} size={24} />
					{#if tab.href === '/einkauf' && openItems}<span class="badge">{openItems}</span>{/if}
				</span>
				<span>{tab.label}</span>
			</a>
		{/each}
	</nav>
{:else}
	<div class="loading" aria-live="polite"><span class="spinner"></span></div>
{/if}

{#if toast.text}
	<div class="toast" class:error={toast.tone === 'error'} role="status">{toast.text}</div>
{/if}

<style>
	nav {
		position: fixed;
		inset: auto 0 0;
		display: flex;
		justify-content: center;
		padding: 6px 8px calc(6px + var(--safe-bottom));
		background: color-mix(in srgb, var(--bg) 80%, transparent);
		backdrop-filter: saturate(180%) blur(20px);
		-webkit-backdrop-filter: saturate(180%) blur(20px);
		border-top: 0.5px solid var(--line);
		z-index: 10;
	}
	nav a {
		flex: 1;
		max-width: 120px;
		display: grid;
		justify-items: center;
		gap: 2px;
		padding: 4px 0;
		font-size: 11px;
		font-weight: 500;
		color: var(--faint);
		text-decoration: none;
	}
	nav a[aria-current='page'] {
		color: var(--accent);
	}
	.icon {
		position: relative;
		display: grid;
	}
	.badge {
		position: absolute;
		top: -4px;
		right: -10px;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		border-radius: 9px;
		background: var(--accent);
		color: #fff;
		font-size: 11px;
		font-weight: 700;
		display: grid;
		place-items: center;
	}
	.loading {
		min-height: 100dvh;
		display: grid;
		place-items: center;
	}
	.spinner {
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 3px solid var(--fill-strong);
		border-top-color: var(--accent);
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.toast {
		position: fixed;
		left: 50%;
		bottom: calc(90px + var(--safe-bottom));
		transform: translateX(-50%);
		max-width: calc(100% - 32px);
		padding: 12px 18px;
		border-radius: 14px;
		background: var(--text);
		color: var(--bg);
		font-size: 15px;
		font-weight: 500;
		z-index: 100;
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.2);
	}
	.toast.error {
		background: var(--red);
		color: #fff;
	}
</style>
