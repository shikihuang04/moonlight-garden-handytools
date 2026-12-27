import { isMissing, readJsonFile, withFileLock, writeJsonAtomic } from "./storage.js";

export interface ItemReference {
  itemId: string;
  name: string;
  sellValue: number | null;
}
interface Price extends ItemReference { cached?: true }

export function isIngredientId(value: string): boolean {
  return /^(?:crop_|fish_|meat_|produce_|brew_cooking_|brew_sour_).+/u.test(value);
}

// Inventory is supplied first, then current catalogues, then the last observed price.
// Never persist stock counts. Conflicting IDs for one name remain ambiguous.
export class IngredientIndex {
  private byId = new Map<string, Price>();
  private byName = new Map<string, Set<string>>();

  add(rows: ItemReference[], cached = false): void {
    for (const { itemId, name, sellValue } of rows) {
      const ids = this.byName.get(name) ?? new Set<string>();
      ids.add(itemId);
      this.byName.set(name, ids);
      const current = this.byId.get(itemId);
      if (!current || (current.sellValue === null && sellValue !== null)) {
        this.byId.set(itemId, { itemId, name: current?.name ?? name, sellValue, ...(cached ? { cached: true } : {}) });
      }
    }
  }

  resolve(name: string): Price | undefined {
    if (isIngredientId(name)) return this.byId.get(name) ?? { itemId: name, name, sellValue: null };
    const ids = this.byName.get(name);
    return ids?.size === 1 ? this.byId.get([...ids][0]!) : undefined;
  }

  rows(): ItemReference[] {
    return [...this.byId.values()].map(({ itemId, name, sellValue }) => ({ itemId, name, sellValue }));
  }
}

async function readPrices(file: string): Promise<ItemReference[]> {
  let data: unknown;
  try { data = await readJsonFile(file); }
  catch (error) { if (isMissing(error)) return []; throw error; }
  if (!Array.isArray(data)) throw new Error("Invalid price table.");
  return data.map(value => {
    if (typeof value?.itemId !== "string" || !isIngredientId(value.itemId) || typeof value.name !== "string" ||
        !value.name.trim() || (value.sellValue !== null && (!Number.isFinite(value.sellValue) || value.sellValue < 0))) {
      throw new Error("Invalid price row.");
    }
    return { itemId: value.itemId, name: value.name, sellValue: value.sellValue };
  });
}

export async function ledgerPrices(ledgerFile: string) {
  const index = new IngredientIndex();
  index.add(await readPrices(ledgerFile + ".prices.json"), true);
  return index;
}

export async function refreshPrices(ledgerFile: string, current: IngredientIndex) {
  const file = ledgerFile + ".prices.json";
  await withFileLock(file, async () => {
    current.add(await readPrices(file), true);
    const rows = current.rows();
    if (rows.length) await writeJsonAtomic(file, rows);
  });
}
