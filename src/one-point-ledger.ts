import { readFile } from "node:fs/promises";

import { formatLedger, type LedgerRecipe } from "./ledger.js";
import { isMissing, writeTextAtomic } from "./storage.js";

type OnePointRecipe = Omit<LedgerRecipe, "dishItemId" | "sellValue"> & {
  dishItemId: string | null;
  sellValue: number | null;
};

const unknownName = "未查明";
const seedRows: OnePointRecipe[] = [
  { dishItemId: "dish_e3cc3b33a6", name: "幻光越橘煮鲨", ingredientNames: ["月见红", "幻光蘑菇", "白夜鲨"], sellValue: 941 },
  { dishItemId: "dish_011fa0cbe5", name: "霜蓝臭鲑雪顶刺身", ingredientNames: ["陈年蓝纹奶酪", "雪覆莓", "冰晶鲑"], sellValue: 631 },
  { dishItemId: "dish_31cd83cef3", name: "幻光龙焰椒盅", ingredientNames: ["青椒", "幻光蘑菇", "月冰神龙"], sellValue: 537 },
  { dishItemId: "dish_95fdd1ba90", name: "荧光粉红冰饮", ingredientNames: ["幻光蘑菇", "草莓", "西瓜"], sellValue: 518 },
  { dishItemId: "dish_fad7556013", name: "龙鲸鲨三鲜大卤", ingredientNames: ["冰河鲸", "月冰神龙", "白夜鲨"], sellValue: 509 },
  { dishItemId: "dish_e73ea92a6e", name: "幻光西瓜炖神鱼", ingredientNames: ["幻光蘑菇", "西瓜", "丰收神鱼"], sellValue: 508 },
  { dishItemId: "dish_69405eb25b", name: "双鱼戏西瓜汤", ingredientNames: ["西瓜", "归雁鲳", "沉星鳢"], sellValue: 422 },
  { dishItemId: "dish_f33fa64592", name: "星河遗物，谁捞上来的", ingredientNames: ["陈年蜜渍奶酪", "月冰神龙", "白夜鲨"], sellValue: 400 },
  { dishItemId: "dish_d68dd9bf85", name: "蒜瓣西瓜焖归雁鲳", ingredientNames: ["大蒜", "西瓜", "归雁鲳"], sellValue: 277 },
  { dishItemId: "dish_a3a2339578", name: "月光残鲜奶冻", ingredientNames: ["月光玫瑰", "残月鳗", "鲜奶"], sellValue: 266 },
  { dishItemId: "dish_b985950a4e", name: "鲸油草莓炖白菜", ingredientNames: ["白菜", "草莓", "冰河鲸"], sellValue: 247 },
  { dishItemId: "dish_045b932904", name: "龙息紫焰冰韭汤", ingredientNames: ["月芽韭", "极夜葡萄", "月冰神龙"], sellValue: 247 },
  { dishItemId: "dish_a8473e0c11", name: "冻海金焰", ingredientNames: ["冰晶菜", "冰河鲸", "月光玫瑰蜜"], sellValue: 241 },
  { dishItemId: "dish_b2774c090c", name: "草莓白夜鲨蒸蛋", ingredientNames: ["草莓", "白夜鲨", "鸡蛋"], sellValue: 237 },
  { dishItemId: "dish_ddba588e3d", name: "鲸油凝柿冻", ingredientNames: ["冻柿子", "冰河鲸"], sellValue: 220 },
  { dishItemId: "dish_712a7d8cfb", name: "紫雾鲸骸忆苦汤", ingredientNames: ["冰河鲸", "石涧雉"], sellValue: 201 },
  { dishItemId: null, name: "葵栗神鱼煲", ingredientNames: ["向日葵", "秋月栗", "丰收神鱼"], sellValue: 172 },
  { dishItemId: "dish_6364317e04", name: "蒜香草莓酱烤雪光鲫", ingredientNames: ["大蒜", "雪光鲫", "蜂蜜草莓酱"], sellValue: 130 },
  { dishItemId: "dish_7c26e87fc3", name: "极夜葡萄蜜烩丰收鱼", ingredientNames: ["极夜葡萄", "丰收神鱼", "杂花蜜"], sellValue: 128 },
  { dishItemId: "dish_ce45317855", name: "黑暗丰收蛋挞", ingredientNames: ["极夜葡萄", "丰收神鱼", "鸡蛋"], sellValue: 120 },
  { dishItemId: "dish_c24d841dc7", name: "寒潭鲑莓冻", ingredientNames: ["雪覆莓", "冰晶鲑", "雪覆莓蜜"], sellValue: 116 },
  { dishItemId: "dish_75478f5285", name: "赤羽神鱼蛋羹", ingredientNames: ["丰收神鱼", "赤羽鹘", "鸡蛋"], sellValue: 115 },
  { dishItemId: "dish_8fad289baa", name: "三色幽寒冷盘", ingredientNames: ["寒星鲑", "冰晶鲑", "幻光蘑菇蜜"], sellValue: 114 },
  { dishItemId: "dish_9d5de0a409", name: "向阳雉鲫煲", ingredientNames: ["向日葵", "雪光鲫", "石涧雉"], sellValue: 103 },
  { dishItemId: "dish_606587a9b4", name: "月下甜腥炒鳗", ingredientNames: ["青椒", "草莓", "残月鳗"], sellValue: 95 },
  { dishItemId: "dish_32e9813872", name: "冰晶鲑暴奶三毒汤", ingredientNames: ["寒月姜", "冰晶鲑", "鲜奶"], sellValue: 91 },
  { dishItemId: "dish_241f40f952", name: "月橙鲦草莓蛋咒", ingredientNames: ["草莓", "月橙鲦", "鸡蛋"], sellValue: 87 },
  { dishItemId: "dish_e780239fa3", name: "蜜霜鳊鱼船", ingredientNames: ["霜降南瓜", "冬眠鳊", "杂花蜜"], sellValue: 86 },
  { dishItemId: "dish_37493b47fd", name: "暗夜鲤蛋酿", ingredientNames: ["极夜葡萄", "秋月鲤", "鸡蛋"], sellValue: 83 },
  { dishItemId: "dish_8d0a7715a0", name: "蒜香月鳗冻柿羹", ingredientNames: ["大蒜", "冻柿子", "残月鳗"], sellValue: 78 },
  { dishItemId: "dish_1668d9f89f", name: "草莓雪夜刺身", ingredientNames: ["草莓", "雪夜梭"], sellValue: 77 },
  { dishItemId: "dish_bd22e1dd78", name: "寒笋鱼冻柿羹", ingredientNames: ["冻柿子", "寒露鱼", "鸡蛋"], sellValue: 74 },
  { dishItemId: "dish_9acaacb964", name: "紫月腥蜜烧", ingredientNames: ["茄子", "残月鳗", "草莓蜜"], sellValue: 72 },
  { dishItemId: "dish_f776f305a0", name: "莓血冻河鲜", ingredientNames: ["草莓", "冰月鳙"], sellValue: 68 },
  { dishItemId: "dish_8c7661369e", name: "极夜霜雪荼幻羹", ingredientNames: ["露水菠菜", "冰月鳙", "极夜葡萄蜜"], sellValue: 62 },
  { dishItemId: "dish_31ac06123c", name: "双鱼霜奶锅", ingredientNames: ["霜月鳟", "雪夜梭", "鲜奶"], sellValue: 57 },
  { dishItemId: "dish_96d2eb1554", name: "冰月鳙春塌锅烧", ingredientNames: ["苹果", "冰月鳙", "鸡蛋"], sellValue: 55 },
  { dishItemId: "dish_faebed7c5a", name: "鳙鱼奶昔苹果露", ingredientNames: ["苹果", "冰月鳙", "鲜奶"], sellValue: 52 },
  { dishItemId: "dish_27fb045fca", name: "三冷乌泱炖", ingredientNames: ["冬眠鳊", "冰月鳙", "枫月鱼"], sellValue: 40 },
  { dishItemId: "dish_fc85d1497b", name: "三冷一锅冻鱼羹", ingredientNames: ["寒露鱼", "冰月鳙", "雪光鲫"], sellValue: 33 },
  { dishItemId: "dish_9f2ebcb9ec", name: "白菜炖雪夜梭", ingredientNames: ["白菜", "雪夜梭"], sellValue: 31 },
  { dishItemId: null, name: "三更血月鳗鹘锅", ingredientNames: ["残月鳗", "霜降鳊", "赤羽鹘"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["丰收神鱼", "石洞雉", "枫月鱼"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["归雁鲳", "月神鲷", "西瓜"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["寒星鲑", "银河鳗", "雾岭麂"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["寒星鲑", "月脊獾", "杂花蜜"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["归雁鲳", "西瓜", "幻光蘑菇蜜"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["草莓", "向日葵", "月神鲷"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["草莓", "夜光鳉", "月橙鲦"], sellValue: null },
  { dishItemId: null, name: "磷光幽冥杂烩", ingredientNames: ["萤火鲂", "夜光鳉", "月华鲷"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["流星鱼", "月夜鲢", "西瓜蜜"], sellValue: null },
];

export async function updateOnePointLedger(file: string, additions: LedgerRecipe[]) {
  let previous: string | undefined;
  try { previous = await readFile(file, "utf8"); }
  catch (error) { if (!isMissing(error)) throw error; }

  const stored = previous === undefined ? { recipes: [], legacy: false } : parseLedger(previous);
  const seeds = previous === undefined ? seedRows : [];
  const merged: OnePointRecipe[] = [];
  for (const recipe of [...seeds, ...stored.recipes]) mergeRecipe(merged, recipe);
  let added = 0;
  for (const recipe of additions) {
    if (mergeRecipe(merged, parseRecipe(recipe))) added += 1;
  }
  merged.sort((a, b) => (b.sellValue ?? -Infinity) - (a.sellValue ?? -Infinity) || ingredientKey(a).localeCompare(ingredientKey(b), "zh"));

  const markdown = formatLedger("Moonlight Garden one-point recipes", merged, stored.legacy ? undefined : previous);
  if (markdown !== previous) {
    if (stored.legacy && previous !== undefined) await writeTextAtomic(file + ".legacy.bak", previous);
    await writeTextAtomic(file, markdown, previous !== undefined && !stored.legacy);
  }
  return { ledgerFile: file, recipeCount: merged.length, added, matched: additions.length - added };
}

function parseLedger(markdown: string): { recipes: OnePointRecipe[]; legacy: boolean } {
  const lines = markdown.trim().split(/\r?\n/u);
  const title = lines[0];
  if (title !== "# Moonlight Garden one-point recipes" && title !== "# 月光花园｜已知 1 分菜谱") {
    throw new Error("Unrecognized one-point recipe ledger.");
  }
  const json = markdown.match(/```json\s*([\s\S]*?)\s*```/u)?.[1];
  if (json !== undefined) {
    const values: unknown = JSON.parse(json);
    if (!Array.isArray(values)) throw new Error("Invalid one-point recipe ledger.");
    return { recipes: values.map(parseRecipe), legacy: false };
  }
  const header = lines.indexOf("| 食材组合 | 分数 | 来源 |");
  if (title !== "# 月光花园｜已知 1 分菜谱" || header < 0 || lines[header + 1] !== "| --- | --- | --- |") {
    throw new Error("Unrecognized one-point recipe ledger.");
  }
  const recipes: OnePointRecipe[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.startsWith("|")) break;
    const row = line.match(/^\|\s*([^|]+?)\s*\|\s*1\s*\|\s*[^|]+\|$/u);
    if (!row?.[1]) throw new Error("Invalid legacy one-point recipe row.");
    recipes.push(parseRecipe({ dishItemId: null, name: unknownName, ingredientNames: row[1].split("＋"), sellValue: null }));
  }
  return { recipes, legacy: true };
}

function parseRecipe(value: unknown): OnePointRecipe {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid one-point recipe.");
  const { dishItemId, name, ingredientNames, sellValue } = value as Record<string, unknown>;
  if ((dishItemId !== null && (typeof dishItemId !== "string" || !dishItemId.trim()))
    || typeof name !== "string" || !name.trim()
    || !Array.isArray(ingredientNames) || !ingredientNames.length
    || !ingredientNames.every((name) => typeof name === "string" && name.trim())
    || (sellValue !== null && (typeof sellValue !== "number" || !Number.isFinite(sellValue)))) {
    throw new Error("Invalid one-point recipe.");
  }
  return { ...(value as Record<string, unknown>), dishItemId, name, ingredientNames: ingredientNames as string[], sellValue };
}

function ingredientKey(recipe: OnePointRecipe): string {
  return JSON.stringify(recipe.ingredientNames.map((name) => name.trim().normalize("NFC")).sort());
}

function mergeRecipe(recipes: OnePointRecipe[], incoming: OnePointRecipe): boolean {
  const key = ingredientKey(incoming);
  const byId = incoming.dishItemId === null ? -1 : recipes.findIndex((row) => row.dishItemId === incoming.dishItemId);
  const byIngredients = recipes.findIndex((row) => ingredientKey(row) === key);
  const index = byId === -1 ? byIngredients : byId;
  const existing = recipes[index];
  if (!existing) {
    recipes.push(incoming);
    return true;
  }
  const duplicate = byIngredients === index ? undefined : recipes[byIngredients];
  recipes[index] = {
    ...existing,
    dishItemId: incoming.dishItemId ?? existing.dishItemId ?? duplicate?.dishItemId ?? null,
    name: [incoming.name, existing.name, duplicate?.name].find((name) => name && name !== unknownName) ?? unknownName,
    ingredientNames: incoming.ingredientNames,
    sellValue: incoming.sellValue ?? existing.sellValue ?? duplicate?.sellValue ?? null,
  };
  if (duplicate) recipes.splice(byIngredients, 1);
  return false;
}
