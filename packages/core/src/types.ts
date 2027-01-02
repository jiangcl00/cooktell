import type { PotRecord } from './pot';

export type Lang = 'zh' | 'en';

export type Location = 'fridge' | 'freezer' | 'pantry';

export type Category =
  | 'veg'
  /** 葱姜蒜 */
  | 'aromatic'
  | 'fruit'
  | 'meat'
  | 'seafood'
  | 'egg_dairy'
  | 'soy'
  | 'grain'
  | 'dry'
  | 'seasoning'
  /** paper, soap, bin bags: see home.ts */
  | 'home'
  | 'other'
  /** not in the catalog, and the family has not said what it is yet */
  | 'unsorted';

/** A row of public.inventory_items */
export interface InventoryItem {
  id: string;
  family_id: string;
  name: string;
  ingredient_key: string | null;
  quantity: number;
  unit: string;
  /** size of one portion, in `unit`, for food stored in portions (see packs.ts); absent when the database does not have the column yet */
  pack?: number | null;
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

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** A row of public.meal_plans: a dish the family means to cook on a given day */
export interface PlanItem {
  id: string;
  family_id: string;
  day: string; // YYYY-MM-DD
  recipe_id: string; // 'builtin:…' or a family recipe id
  servings: number;
  done: boolean;
  note: string | null;
  /** which meal it is for; nothing = nobody said */
  meal?: Meal | null;
  /** how much of the dish each one ate, in percent, for whom it was said; see splitDish */
  shares?: Record<string, number> | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

/** A row of public.cook_log: a meal that was cooked ("做完了") */
export interface CookEntry {
  id: string;
  family_id: string;
  recipe_id: string;
  recipe_title: string;
  servings: number;
  cooked_by: string | null;
  cooked_at: string;
}

/** 大菜 / 家常 / 请客; a dish can be several */
export type DishKind = 'main' | 'home' | 'guest';

export interface FamilySettings {
  /** 火锅这类吃完后记下放了什么：做菜记录 id → 用了哪些（全家共享），见 withPotChange */
  pots?: Record<string, PotRecord>;
  /** 盐糖油酱醋等基础调味料默认视为家里有 */
  assumeStaples?: boolean;
  /** 葱姜蒜默认视为家里有 */
  assumeAromatics?: boolean;
  /** 日用品（纸巾、洗衣液）单独看，买之前提醒家里还有多少 */
  homeGoods?: boolean;
  /** 隐藏 App 自带的菜谱，只看自家菜谱 */
  hideBuiltin?: boolean;
  /** 单独隐藏的内置菜谱 id（全家共享） */
  hiddenRecipes?: string[];
  /** 我家对食材的叫法：食材 key → 名称（全家共享） */
  nicknames?: Record<string, string>;
  /** 我家对食材的其他叫法，可以有多个：食材（见 foodKey）→ 名字（全家共享） */
  aliases?: Record<string, string[]>;
  /** 我家给食材选的分类：见 categoryKey（全家共享） */
  categories?: Record<string, string>;
  /** 我家不吃的东西：名字（全家共享），见 isAvoided */
  avoid?: string[];
  /** 我家给菜定的分类：菜谱 id → 大菜/家常/请客（全家共享），见 dishKinds */
  dishKinds?: Record<string, DishKind[]>;
  /** 平时几个人吃；0 = 没说过，按家庭成员数 */
  people?: number;
  /** 某一天人数不一样（请客）：日期 → 人数 */
  dayPeople?: Record<string, number>;
  /** 我家自己填的每 100 克营养数值：食材（见 matchKeyOf）→ 数值；没填的用默认（全家共享） */
  nutrients?: Record<string, Partial<Record<string, number>>>;
  /** 每个人自己的偏好：user_id → 偏好 */
  personal?: Record<string, PersonalSettings>;
}

/** What each member chooses for themselves; the others see no difference. */
export interface PersonalSettings {
  /** 健康模式：显示每道菜的营养估算 */
  health?: boolean;
  /** 健康模式里另外想看的营养成分，见 EXTRA_NUTRIENTS */
  healthExtras?: string[];
  /** 看过（或跳过）新手引导；在一个家看过，这个账号就算看过，见 hasToured */
  toured?: boolean;
  /** 我给这个家起的名字，只有自己看到；空 = 用家庭名称，见 familyLabel */
  familyNick?: string;
  /** 打开 App 先进这个家；几个家里最后一次说的算数，见 primaryFamily */
  primary?: boolean;
  /** `primary` 是什么时候说的（毫秒） */
  primaryAt?: number;
}

export interface Family {
  id: string;
  name: string;
  invite_code: string;
  settings: FamilySettings;
  /** who created it (null once that account is gone) */
  created_by?: string | null;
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
  /** meal plan, from a couple of weeks back onwards */
  plans: PlanItem[];
  /** recent cooking history, newest first */
  cooked: CookEntry[];
}

export const DEFAULT_SETTINGS: Required<FamilySettings> = {
  pots: {},
  assumeStaples: true,
  assumeAromatics: false,
  homeGoods: false,
  hideBuiltin: false,
  hiddenRecipes: [],
  nicknames: {},
  aliases: {},
  categories: {},
  avoid: [],
  dishKinds: {},
  people: 0,
  dayPeople: {},
  nutrients: {},
  personal: {},
};

export const DEFAULT_PERSONAL: Required<PersonalSettings> = { health: false, healthExtras: [], toured: false, familyNick: '', primary: false, primaryAt: 0 };

/** The family's settings, with what `userId` chose for themselves. (Health mode was once the family's: that value is not used any more.) */
export function settingsOf(f: Family | null | undefined, userId?: string | null): Required<FamilySettings & PersonalSettings> {
  const all = f?.settings?.personal ?? {};
  const mine = userId && Object.prototype.hasOwnProperty.call(all, userId) ? all[userId] : {};
  return { ...DEFAULT_SETTINGS, ...(f?.settings ?? {}), ...DEFAULT_PERSONAL, ...mine };
}

/** What `userId` calls this family: their own name for it, else the one everybody sees. */
export function familyLabel(f: Family, userId: string | null | undefined): string {
  return settingsOf(f, userId).familyNick || f.name;
}

/**
 * The family the app opens with for `userId`. Whoever is in a family always has one: what they chose, else the one they
 * created, else the oldest. Every family keeps its own answer, so choosing one does not have to write to the others
 * (they may be out of reach): the latest counts. "No longer", which earlier versions could say, is no choice.
 */
export function primaryFamily(families: readonly Family[], userId: string | null | undefined): Family | null {
  let last: Family | null = null;
  for (const f of families) if (settingsOf(f, userId).primaryAt > (last ? settingsOf(last, userId).primaryAt : 0)) last = f;
  if (last && settingsOf(last, userId).primary) return last;
  const oldest = [...families].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return oldest.find((f) => !!userId && f.created_by === userId) ?? oldest[0] ?? null;
}

/**
 * Whether `userId` has had (or closed) the welcome. It is about the person, not the family: said in any one of their
 * families, it counts in all of them.
 */
export function hasToured(families: ReadonlyArray<Family | null>, userId: string | null | undefined): boolean {
  return families.some((f) => settingsOf(f, userId).toured);
}

/** a copy of `map` with some of one member's own settings changed */
export function withPersonal(map: FamilySettings['personal'], userId: string, patch: PersonalSettings): Record<string, PersonalSettings> {
  return { ...map, [userId]: { ...map?.[userId], ...patch } };
}
