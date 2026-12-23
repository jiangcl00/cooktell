import { afterEach, describe, expect, it } from 'vitest';
import { INGREDIENTS, nutrientOf, setCategories, type Nutrient } from '../src';

const of = (names: string) => names.split(' ').map((name) => nutrientOf({ name }));
const all = (names: string, n: Nutrient) => expect(of(names)).toEqual(names.split(' ').map(() => n));

describe('nutrition groups', () => {
  afterEach(() => setCategories({}));

  it('puts everyday food where people expect it', () => {
    all('大米 面条 面包 土豆 红薯 玉米 山药 红豆 速冻饺子', 'carb');
    all('猪肉 鸡胸肉 虾 三文鱼 鸡蛋 牛奶 豆腐 黄豆 腐竹 虾皮', 'protein');
    all('番茄 西兰花 菠菜 香菇 木耳 紫菜 苹果 葱 南瓜 四季豆', 'fiber');
    all('盐 生抽 食用油 黄油 核桃 可乐', 'rest');
  });

  it('knows what a name says when the catalog does not', () => {
    all('紫薯 小芋头 意面', 'carb');
    all('毛豆 虹鳟鱼 鹌鹑蛋', 'protein');
    all('鸡毛菜 芦笋 哈密瓜 豆角', 'fiber');
    all('淡奶油 神秘小吃', 'rest');
  });

  it('follows the category the family chose', () => {
    setCategories({ 'n:神秘小吃': 'grain' });
    expect(nutrientOf({ name: '神秘小吃' })).toBe('carb');
  });

  it('has a group for everything in the catalog', () => {
    for (const i of INGREDIENTS) expect(['carb', 'protein', 'fiber', 'rest']).toContain(nutrientOf({ name: i.zh, ingredient_key: i.key }));
  });
});
