import { parseItemLine, readNumber } from './parse';

const START = '^[\\s#*•·【\\[]*';
const END = '[】\\]*\\s]*';
const ING = new RegExp(`${START}(?:(?:所需|准备)?(?:食材|用料|材料|原料|配料|主料|辅料|调料|调味料)(?:清单|准备)?|ingredients?)\\s*(?:[（(][^）)]*[）)])?${END}(?:[:：]\\s*(.*))?$`, 'i');
const STEP = new RegExp(`${START}(?:(?:制作|烹饪|烹调|具体|详细)?(?:做法|步骤|方法)(?:步骤)?|directions?|instructions?|method|steps|preparation)\\s*(?:[（(][^）)]*[）)])?${END}(?:[:：]\\s*(.*))?$`, 'i');
const NUMBERED = /^\s*(?:\d{1,2}\s*[.、)）:：]\s*(?!\d)|[（(]\d{1,2}[)）]\s*|第[一二三四五六七八九十\d]+步\s*[:：.、]?\s*|step\s*\d+\s*[:.]?\s*|[①-⑳]\s*)/i;

export interface RecipeText {
  title: string | null;
  servings: number | null;
  minutes: number | null;
  /** one a line, as written */
  ingredients: string[];
  steps: string[];
}

/** "45 分钟", "1 hour 15 mins", "Prep 10 min | Total 1 hr" (the last one counts) */
function minutesIn(line: string): number | null {
  const s = /total|总/i.test(line) ? line.slice(line.search(/total|总/i)) : line;
  const m = /(?:(\d{1,2}(?:\.5)?)\s*(?:小时|hours?\b|hrs?\b|h\b)\s*)?(?:(\d{1,3})\s*(?:分钟|min(?:ute)?s?\b))?/gi;
  for (const [, h, min] of s.matchAll(m)) if (h || min) return Math.round(Number(h ?? 0) * 60 + Number(min ?? 0));
  return null;
}

/** 食材 or 做法 on a line of its own: says what follows, and is no food */
export function isRecipeHeading(line: string): boolean {
  const m = ING.exec(line.trim()) ?? STEP.exec(line.trim());
  return !!m && !m[1]?.trim();
}

/**
 * A whole recipe as people keep it in their notes: a name, the ingredients under 食材, the steps under 做法. null when it
 * has no steps with a heading, so a plain list of ingredients is left as it is.
 */
export function splitRecipe(text: string): RecipeText | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.some((l) => STEP.test(l))) return null;
  const out: RecipeText = { title: null, servings: null, minutes: null, ingredients: [], steps: [] };
  const asIngredients = (l: string) => out.ingredients.push(...l.split(/[、；;]|，(?![^（(]*[）)])/).map((x) => x.trim()).filter(Boolean));
  const asStep = (l: string) => {
    const s = l.replace(NUMBERED, '').trim();
    if (s) out.steps.push(s);
  };
  let at: 'top' | 'ingredients' | 'steps' = 'top';
  for (const l of lines) {
    if (at !== 'steps') {
      const people = /(\d{1,2}|[一二两三四五六七八九十]+)\s*人[份食]|(?:serves|servings?|yield)\s*[:：]?\s*(\d{1,2})/i.exec(l);
      if (people) out.servings ??= readNumber(people[1] ?? people[2]);
      // the whole time, when it says so; not just the preparation
      const time = minutesIn(l);
      if (time != null && (out.minutes == null || /total|总/i.test(l))) out.minutes = time;
    }
    const ing = ING.exec(l);
    const step = ing ? null : STEP.exec(l);
    if (ing) {
      at = 'ingredients';
      if (ing[1]) asIngredients(ing[1]);
    } else if (step) {
      at = 'steps';
      if (step[1]) asStep(step[1]);
    } else if (at === 'ingredients') asIngredients(l);
    else if (at === 'steps') asStep(l);
    else {
      const bare = l.replace(/[（(][^）)]*[）)]/g, '').replace(/^[\s#*【《]+|[\s*】》:：]+$/g, '');
      const p = parseItemLine(l);
      if (p && p.unit && !/人[份食]|分钟|serv|min/i.test(l)) out.ingredients.push(l);
      else if (!out.title && bare && bare.length <= 40 && !/^(?:\d+\s*(?:人|分钟)|serv|yield|time)/i.test(bare)) out.title = bare;
      else if (!/^[^，。]{0,14}(?:人[份食]|分钟)[^，。]{0,6}$|^(?:serv|yield|(?:prep|cook|total)?\s*time)/i.test(l)) out.steps.push(l);
    }
  }
  return out;
}
