<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		open = $bindable(false),
		title,
		children
	}: { open: boolean; title: string; children: Snippet } = $props();

	let dialog: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<!-- Native dialog: focus trap, Escape and screen readers for free. -->
<dialog
	bind:this={dialog}
	onclose={() => (open = false)}
	onclick={(e) => e.target === dialog && (open = false)}
	aria-label={title}
>
	{#if open}
		<div class="sheet">
			<header class="spread">
				<h2>{title}</h2>
				<button class="icon-btn" onclick={() => (open = false)} aria-label="Schließen">
					<Icon name="close" />
				</button>
			</header>
			<div class="body">{@render children()}</div>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		margin: auto auto 0;
		padding: 0;
		border: 0;
		width: 100%;
		max-width: 560px;
		max-height: 92dvh;
		border-radius: 22px 22px 0 0;
		background: var(--bg);
		color: var(--text);
	}
	dialog::backdrop {
		background: rgba(0, 0, 0, 0.32);
	}
	dialog[open] {
		animation: up 0.28s cubic-bezier(0.2, 0.9, 0.3, 1);
	}
	@media (min-width: 640px) {
		dialog {
			margin: auto;
			border-radius: 22px;
		}
	}
	.sheet {
		display: grid;
		grid-template-rows: auto 1fr;
		max-height: 92dvh;
	}
	header {
		padding: 18px 16px 10px 20px;
	}
	.body {
		overflow-y: auto;
		padding: 6px 16px calc(20px + var(--safe-bottom));
		display: grid;
		gap: 16px;
	}
	@keyframes up {
		from {
			transform: translateY(40px);
			opacity: 0;
		}
	}
</style>
