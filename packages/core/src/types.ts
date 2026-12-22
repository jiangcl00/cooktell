export type Lang = 'zh' | 'en';

export type Location = 'fridge' | 'freezer' | 'pantry';

export type Category =
  | 'veg'
  | 'fruit'
  | 'meat'
  | 'seafood'
  | 'egg_dairy'
  | 'soy'
  | 'grain'
  | 'dry'
  | 'seasoning'
  | 'other';

/** A row of public.inventory_items */
export interface InventoryItem {
  id: string;
  family_id: string;
  name: string;
  ingredient_key: string | null;
  quantity: number;
  unit: string;
  location: Location;
  expires_on: string | null; // YYYY-MM-DD
  note: string | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

/** A row of public.shopping_items */
export interface ShoppingItem {
  id: string;
  family_id: string;
  name: string;
  ingredient_key: string | null;
  quantity: number | null;
  unit: string | null;
  checked: boolean;
  checked_by: string | null;
  source: string | null; // e.g. recipe title that put it on the list
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

export interface RecipeIngredient {
  key: string | null; // catalog key, null for free-text ingredients
  name: string;
  qty: number | null; // null = 适量 / to taste
  unit: string;
  optional?: boolean;
}

export interface Recipe {
  id: string;
  family_id: string | null; // null = built-in recipe shipped with the app
  title: string;
  title_en?: string | null;
  servings: number;
  minutes: number | null;
  tags: string[];
  ingredients: RecipeIngredient[];
  steps: string[];
  steps_en?: string[] | null;
  note?: string | null;
  created_at?: string;
  updated_at?: string;
  updated_by?: string | null;
}

export interface FamilySettings {
  /** 盐糖油酱醋等基础调味料默认视为家里有 */
  assumeStaples?: boolean;
  /** 葱姜蒜默认视为家里有 */
  assumeAromatics?: boolean;
  /** 隐藏 App 自带的菜谱，只看自家菜谱 */
  hideBuiltin?: boolean;
}

export interface Family {
  id: string;
  name: string;
  invite_code: string;
  settings: FamilySettings;
  created_at: string;
  updated_at: string;
}

export interface Member {
  family_id: string;
  user_id: string;
  display_name: string;
  role: 'owner' | 'member';
  joined_at: string;
}

export interface FamilyData {
  family: Family | null;
  members: Member[];
  inventory: InventoryItem[];
  shopping: ShoppingItem[];
  recipes: Recipe[]; // family recipes only; built-ins come from BUILTIN_RECIPES
}

export const DEFAULT_SETTINGS: Required<FamilySettings> = {
  assumeStaples: true,
  assumeAromatics: false,
  hideBuiltin: false,
};

export function settingsOf(f: Family | null | undefined): Required<FamilySettings> {
  return { ...DEFAULT_SETTINGS, ...(f?.settings ?? {}) };
}
