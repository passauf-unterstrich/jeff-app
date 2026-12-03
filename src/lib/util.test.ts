import { describe, expect, it } from 'vitest';
import { daysUntil, mealTypeNow, num, safeRedirect } from './util.ts';

describe('safeRedirect', () => {
	it('keeps same-site paths', () => {
		expect(safeRedirect('/oauth/consent?authorization_id=abc')).toBe('/oauth/consent?authorization_id=abc');
	});
	it.each(['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '', null])(
		'rejects %s',
		(value) => expect(safeRedirect(value)).toBe('/')
	);
});

describe('helpers', () => {
	it('formats numbers', () => expect(num(1.5)).toBe('1,5'));
	it('counts days', () => expect(daysUntil('2026-12-05', new Date(2026, 11, 3, 22))).toBe(2));
	it('picks meal type', () => {
		expect(mealTypeNow(new Date(2026, 0, 1, 8))).toBe('breakfast');
		expect(mealTypeNow(new Date(2026, 0, 1, 19))).toBe('dinner');
	});
});
