import { readFile } from "node:fs/promises";

import type { LedgerRecipe } from "./ledger.js";
import { isMissing, writeTextAtomic } from "./storage.js";

type OnePointRecipe = Omit<LedgerRecipe, "dishItemId" | "sellValue"> & {
  dishItemId: string | null;
  sellValue: number | null;
};

const unknownName = "未查明";
const seedRows: OnePointRecipe[] = [
  { dishItemId: "dish_d68dd9bf85", name: "蒜瓣西瓜焖归雁鲳", ingredientNames: ["大蒜", "西瓜", "归雁鲳"], sellValue: 277 },
  { dishItemId: "dish_a3a2339578", name: "月光残鲜奶冻", ingredientNames: ["月光玫瑰", "残月鳗", "鲜奶"], sellValue: 266 },
  { dishItemId: null, name: "葵栗神鱼煲", ingredientNames: ["向日葵", "秋月栗", "丰收神鱼"], sellValue: 172 },
  { dishItemId: "dish_606587a9b4", name: "月下甜腥炒鳗", ingredientNames: ["青椒", "草莓", "残月鳗"], sellValue: 95 },
  { dishItemId: "dish_37493b47fd", name: "暗夜鲤蛋酿", ingredientNames: ["极夜葡萄", "秋月鲤", "鸡蛋"], sellValue: 83 },
  { dishItemId: null, name: "三更血月鳗鹘锅", ingredientNames: ["残月鳗", "霜降鳊", "赤羽鹘"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["茄子", "残月鳗", "草莓蜜"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["丰收神鱼", "赤羽鹘", "鸡蛋"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["丰收神鱼", "石洞雉", "枫月鱼"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["归雁鲳", "月神鲷", "西瓜"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["寒星鲑", "银河鳗", "雾岭麂"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["寒星鲑", "月脊獾", "杂花蜜"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["归雁鲳", "西瓜", "幻光蘑菇蜜"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["草莓", "向日葵", "月神鲷"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["草莓", "夜光鳉", "月橙鲦"], sellValue: null },
  { dishItemId: null, name: "磷光幽冥杂烩", ingredientNames: ["萤火鲂", "夜光鳉", "月华鲷"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["草莓", "月橙鲦", "鸡蛋"], sellValue: null },
  { dishItemId: null, name: unknownName, ingredientNames: ["流星鱼", "月夜鲢", "西瓜蜜"], sellValue: null },
];

export async function updateOnePointLedger(file: string, additions: LedgerRecipe[]) {
  let previous: string | undefined;
  try { previous = await readFile(file, "utf8"); }
  catch (error) { if (!isMissing(error)) throw error; }

  const stored = previous === undefined ? { recipes: [], legacy: false } : parseLedger(previous);
  const seeds = previous === undefined || stored.legacy ? seedRows : [];
  const merged: OnePointRecipe[] = [];
  for (const recipe of [...seeds, ...stored.recipes]) mergeRecipe(merged, recipe);
  let added = 0;
  for (const recipe of additions) {
    if (mergeRecipe(merged, parseRecipe(recipe))) added += 1;
  }
  merged.sort((a, b) => (b.sellValue ?? -Infinity) - (a.sellValue ?? -Infinity) || ingredientKey(a).localeCompare(ingredientKey(b), "zh"));

  const markdown = "# Moonlight Garden one-point recipes\n\nThis file is managed by moonlight-garden-handytools.\n\n"
    + `\`\`\`json\n${JSON.stringify(merged, null, 2)}\n\`\`\`\n`;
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
  return { dishItemId, name, ingredientNames: ingredientNames as string[], sellValue };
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
    dishItemId: incoming.dishItemId ?? existing.dishItemId ?? duplicate?.dishItemId ?? null,
    name: [incoming.name, existing.name, duplicate?.name].find((name) => name && name !== unknownName) ?? unknownName,
    ingredientNames: incoming.ingredientNames,
    sellValue: incoming.sellValue ?? existing.sellValue ?? duplicate?.sellValue ?? null,
  };
  if (duplicate) recipes.splice(byIngredients, 1);
  return false;
}
