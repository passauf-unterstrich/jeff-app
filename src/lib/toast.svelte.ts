/** Tiny global notice for errors and confirmations. */
export const toast = $state({ text: '', tone: 'ok' as 'ok' | 'error' });
let timer: ReturnType<typeof setTimeout> | undefined;

export function notify(text: string, tone: 'ok' | 'error' = 'ok') {
	toast.text = text;
	toast.tone = tone;
	clearTimeout(timer);
	timer = setTimeout(() => (toast.text = ''), tone === 'error' ? 5000 : 2500);
}
