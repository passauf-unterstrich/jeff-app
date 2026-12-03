import type { CategoryT, LevelT, LocationT, MealTypeT } from '#shared/schema.ts';

export const LOCATION_LABEL: Record<LocationT, string> = {
	fridge: 'Kühlschrank',
	freezer: 'Gefrierfach',
	pantry: 'Vorratsschrank',
	counter: 'Arbeitsfläche'
};

/** Store walking order (Edeka). */
export const CATEGORY_LABEL: Record<CategoryT, string> = {
	produce: 'Obst & Gemüse',
	bakery_dry: 'Brot, Trockenware & Saucen',
	chilled: 'Kühlregal',
	meat_cheese: 'Fleisch & Käse',
	frozen: 'Tiefkühl',
	drinks_snacks: 'Getränke & Snacks',
	household: 'Haushalt',
	other: 'Sonstiges'
};

export const LEVEL_LABEL: Record<LevelT, string> = { ok: 'Da', low: 'Wenig', out: 'Leer' };
export const LEVEL_TONE: Record<LevelT, string> = { ok: 'green', low: 'yellow', out: 'red' };

export const MEAL_LABEL: Record<MealTypeT, string> = {
	breakfast: 'Frühstück',
	lunch: 'Mittag',
	dinner: 'Abend',
	snack: 'Snack',
	other: 'Essen'
};

export const FEELINGS = ['😣', '😕', '😐', '🙂', '😄'] as const;
