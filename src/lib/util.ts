/** Only allow same-site relative paths after login (prevents open redirects). */
export function safeRedirect(target: string | null | undefined, fallback = '/'): string {
	if (!target || !target.startsWith('/') || target.startsWith('//') || target.includes('\\')) return fallback;
	try {
		const url = new URL(target, 'https://jeff.invalid');
		return url.origin === 'https://jeff.invalid' ? url.pathname + url.search + url.hash : fallback;
	} catch {
		return fallback;
	}
}

/** Format a number with up to two decimals, German style. */
export function num(value: number | null | undefined): string {
	if (value === null || value === undefined) return '';
	return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(value);
}

/** Days until a date (negative = past). */
export function daysUntil(date: string | null, now = new Date()): number | null {
	if (!date) return null;
	const target = new Date(`${date}T00:00:00`);
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	return Math.round((target.getTime() - today.getTime()) / 864e5);
}

export function isoDate(daysFromNow = 0, now = new Date()): string {
	const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromNow);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Meal type that fits the current time of day. */
export function mealTypeNow(now = new Date()): 'breakfast' | 'lunch' | 'dinner' | 'snack' {
	const h = now.getHours();
	if (h < 11) return 'breakfast';
	if (h < 15) return 'lunch';
	if (h >= 17) return 'dinner';
	return 'snack';
}

export function relativeDay(iso: string, now = new Date()): string {
	const days = -(daysUntil(iso.slice(0, 10), now) ?? 0);
	if (days === 0) return 'Heute';
	if (days === 1) return 'Gestern';
	if (days < 7) return new Date(iso).toLocaleDateString('de-DE', { weekday: 'long' });
	return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}
