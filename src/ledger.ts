import { readFile } from "node:fs/promises";

import { ledgerPrices } from "./ingredient-prices.js";
import { writeTextAtomic } from "./storage.js";

export interface LedgerRecipe {
  dishItemId: string;
  name: string;
  ingredientNames: string[];
  sellValue: number;
}

export async function readRecipeLedger(file: string): Promise<LedgerRecipe[]> {
  return parseMarkdown(await readFile(file, "utf8"));
}

function parseMarkdown(markdown: string): LedgerRecipe[] {
  const match = markdown.match(/```json\s*([\s\S]*?)\s*```/u);
  if (!match?.[1]) throw new Error("Recipe ledger does not contain a JSON code block.");
  const parsed: unknown = JSON.parse(match[1]);
  if (!Array.isArray(parsed)) throw new Error("Recipe ledger JSON must be an array.");
  return parsed.map(parseLedgerRecipe);
}

export async function updateRecipeLedger(file: string, additions: LedgerRecipe[], minimumValueAdded = 100) {
  let before: string | undefined;
  try { before = await readFile(file, "utf8"); }
  catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
  const current = before === undefined ? [] : parseMarkdown(before);
  const prices = await ledgerPrices(file);
  const rows = new Map(current.map(recipe => [recipe.dishItemId, recipe]));
  const existing = new Set(rows.keys());
  for (const recipe of additions) rows.set(recipe.dishItemId, { ...rows.get(recipe.dishItemId), ...recipe });
  const sorted = [...rows.values()].map(recipe => {
    const items = recipe.ingredientNames.map(name => prices.resolve(name));
    const complete = items.length > 0 && items.every(item => item?.sellValue != null)
      && new Set(items.map(item => item?.itemId)).size === items.length;
    const ingredientSellValue = complete ? items.reduce((sum, item) => sum + item!.sellValue!, 0) : null;
    const valueAdded = ingredientSellValue === null ? null : recipe.sellValue - ingredientSellValue;
    return { ...recipe, ingredientSellValue, valueAdded };
  }).filter(row => existing.has(row.dishItemId) || minimumValueAdded === 0 || row.valueAdded === null || row.valueAdded >= minimumValueAdded)
    .sort((a, b) => (b.valueAdded ?? -Infinity) - (a.valueAdded ?? -Infinity)
      || b.sellValue - a.sellValue || a.dishItemId.localeCompare(b.dishItemId));
  const markdown = formatLedger("Moonlight Garden expensive recipes", sorted, before);
  if (markdown !== before) await writeTextAtomic(file, markdown, before !== undefined);
  return sorted;
}

// Preserve user notes outside the managed block, including any Markdown below it.
export function formatLedger(title: string, recipes: unknown[], previous?: string): string {
  const block = "```json\n" + JSON.stringify(recipes, null, 2).replaceAll("`", "\\u0060") + "\n```";
  return previous === undefined
    ? "# " + title + "\n\nThis file is managed by moonlight-garden-handytools.\n\n" + block + "\n"
    : previous.replace(/```json[\s\S]*?```/u, () => block);
}

export function recipeFromUpstream(value: unknown): LedgerRecipe {
  const row = asObject(value);
  if (!row || typeof row.item !== "string" || typeof row.name !== "string" || !Array.isArray(row.ingredients) ||
      !row.ingredients.every((ingredient) => typeof ingredient === "string") ||
      typeof row.sell_value !== "number" || !Number.isFinite(row.sell_value)) {
    throw new Error("Recipe data is missing item, name, ingredients, or sell_value.");
  }
  return {
    dishItemId: row.item,
    name: row.name,
    ingredientNames: row.ingredients as string[],
    sellValue: row.sell_value,
  };
}

function parseLedgerRecipe(value: unknown): LedgerRecipe {
  const row = asObject(value);
  if (!row || typeof row.dishItemId !== "string" || typeof row.name !== "string" ||
      !Array.isArray(row.ingredientNames) || !row.ingredientNames.every((ingredient) => typeof ingredient === "string") ||
      typeof row.sellValue !== "number" || !Number.isFinite(row.sellValue)) {
    throw new Error("Recipe ledger contains an invalid row.");
  }
  return {
    ...row,
    dishItemId: row.dishItemId,
    name: row.name,
    ingredientNames: row.ingredientNames as string[],
    sellValue: row.sellValue,
  };
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
