// Shared data contract between the chat connector (Deno) and the app (browser).
// Every value the chat writes is validated here before it reaches the database.
import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max);
const name = z.string().trim().min(1).max(80);

export const LOCATIONS = ['fridge', 'freezer', 'pantry', 'counter'] as const;
export const CATEGORIES = [
	'produce',
	'bakery_dry',
	'chilled',
	'meat_cheese',
	'frozen',
	'drinks_snacks',
	'household',
	'other'
] as const;
export const LEVELS = ['ok', 'low', 'out'] as const;
export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack', 'other'] as const;

export const Location = z.enum(LOCATIONS);
export const Category = z.enum(CATEGORIES);
export const Level = z.enum(LEVELS);
export const MealType = z.enum(MEAL_TYPES);

export const Ingredient = z.object({
	name,
	amount: text(40).describe('Display amount for this recipe, e.g. "180 g" or "1 Bund"'),
	pantry_item_id: z
		.uuid()
		.optional()
		.describe('Pantry row this uses up. Only for exact-tracked main ingredients, never spices or basics.'),
	use_quantity: z
		.number()
		.positive()
		.max(100000)
		.optional()
		.describe('Amount to deduct, in the pantry item unit'),
	optional: z.boolean().optional()
});

export const Step = z.object({
	title: z.string().trim().min(1).max(100),
	instruction: z
		.string()
		.trim()
		.min(1)
		.max(1500)
		.describe(
			'Exact action, amounts, heat, sensory cue for the right moment, most likely mistake and its fix'
		),
	goal: text(300).optional().describe('Checkable result of the step'),
	heat: text(60).optional().describe('e.g. "Stufe 7 von 9" or "Ofen 200 °C Umluft"'),
	timer_min: z.number().min(0.25).max(600).optional(),
	background: z
		.boolean()
		.optional()
		.describe(
			'true if this step starts something that runs on its own (water boiling, rice) while the next steps continue'
		),
	science: text(900)
		.optional()
		.describe('Short, correct explanation of the chemistry/physics behind the step')
});

export const RecipeContent = z.object({
	summary: text(400).default(''),
	learning_focus: text(200).default(''),
	flavor_logic: text(600)
		.default('')
		.describe('Why the dish tastes good: balance of salt, acid, fat, heat, texture'),
	ingredients: z.array(Ingredient).max(40),
	equipment: z.array(text(60)).max(15).default([]),
	prep: z
		.array(z.string().trim().min(1).max(300))
		.max(30)
		.describe('Mise en place, in the order it should be done'),
	steps: z.array(Step).min(1).max(30),
	serving: text(400).optional().describe('How to plate it so it feels like a restaurant'),
	leftovers: text(400).optional().describe('What is deliberately kept back and how to store and use it')
});

export const RecipeInput = z.object({
	title: z.string().trim().min(1).max(120),
	servings: z.number().int().min(1).max(12).default(1),
	total_minutes: z.number().int().min(1).max(600).optional(),
	content: RecipeContent
});

export const ShoppingInput = z.object({
	name,
	amount: text(40).default(''),
	category: Category,
	note: text(200).default(''),
	storage_tip: text(300)
		.default('')
		.describe('How to store it after shopping so it lasts; shown after checkout'),
	pantry_item_id: z.uuid().optional().describe('Existing pantry row this restocks'),
	stock: z
		.object({
			tracking: z.enum(['exact', 'basic']),
			quantity: z.number().positive().max(100000).optional(),
			unit: text(20).default(''),
			location: Location
		})
		.optional()
		.describe('What goes into the pantry at checkout. Omit for non-food (paper towels).')
});

export const PantryChange = z.object({
	id: z.uuid().optional().describe('Existing item; omit to create a new one'),
	name: name.optional(),
	tracking: z.enum(['exact', 'basic']).optional(),
	quantity: z.number().min(0).max(100000).optional().describe('Set the absolute amount (exact items)'),
	unit: text(20).optional(),
	level: Level.optional().describe('ok / low / out, for basics'),
	location: Location.optional(),
	best_before: z.iso.date().nullable().optional(),
	note: text(300).optional()
});

export const MealInput = z.object({
	id: z.uuid().optional().describe('Existing meal to add feedback to'),
	title: z.string().trim().min(1).max(120).optional(),
	meal_type: MealType.optional(),
	eaten_at: z.iso.datetime({ offset: true }).optional(),
	notes: text(500).optional(),
	contains_lactose: z.boolean().optional(),
	feeling: z.number().int().min(1).max(5).optional().describe('1 = bad … 5 = great'),
	feeling_note: text(500).optional()
});

export type RecipeContent = z.infer<typeof RecipeContent>;
export type RecipeInput = z.infer<typeof RecipeInput>;
export type Ingredient = z.infer<typeof Ingredient>;
export type Step = z.infer<typeof Step>;
export type LocationT = (typeof LOCATIONS)[number];
export type CategoryT = (typeof CATEGORIES)[number];
export type LevelT = (typeof LEVELS)[number];
export type MealTypeT = (typeof MEAL_TYPES)[number];
