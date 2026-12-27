import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runRecipeCheck } from "../src/tools/recipe-check.js";
import { FakeGateway, raw } from "./helpers.js";

async function writeLedger(file: string, recipes: unknown[]): Promise<void> {
  await writeFile(file, `# Moonlight Garden expensive recipes\n\n\`\`\`json\n${JSON.stringify(recipes, null, 2)}\n\`\`\`\n`, "utf8");
}

function baseGateway(latest: unknown[] = []): FakeGateway {
  return new FakeGateway({
    "kitchen status": raw({ cooks_remaining: 3 }),
    "inventory list": raw({ items: [
      { item: "crop_carrot", name: "胡萝卜", quantity: 1, sell_value: 10 },
      { item: "produce_egg", name: "鸡蛋", quantity: 1, sell_value: 18 },
    ] }),
    "farm shop": raw({ seeds: [] }),
    "fish collection 50": raw({ fish: [{ fish_id: "moon", name: "月鱼", sell_value: 30 }] }),
    "kitchen recipes 50": raw({ recipes: latest }),
  });
}

test("recipe_check errors on a missing local ledger instead of returning empty candidates", async () => {
  const gateway = baseGateway();
  const result = await runRecipeCheck({ gateway, ledgerFile: "/definitely/missing/recipes.md" });
  assert.equal(result.isError, true);
  assert.ok(result.structuredContent.errors?.ledger);
  assert.equal("cookableNow" in result.structuredContent, false);
  assert.equal(gateway.calls.length, 0);
});

test("recipe_check calculates value added, reports one missing ingredient and does not fallback when ledger is cookable", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, [
    { dishItemId: "dish_ready", name: "胡萝卜蒸蛋", ingredientNames: ["胡萝卜", "鸡蛋"], sellValue: 100 },
    { dishItemId: "dish_missing", name: "月鱼汤", ingredientNames: ["胡萝卜", "月鱼"], sellValue: 150 },
    { dishItemId: "dish_unknown", name: "神兽汤", ingredientNames: ["毕方"], sellValue: 900 },
  ]);
  const gateway = baseGateway();
  const result = await runRecipeCheck({ gateway, ledgerFile });
  const payload = result.structuredContent;
  assert.equal(payload.usedLatest50Fallback, false);
  assert.equal(payload.canCookAnyNow, true);
  assert.equal(payload.cookableNow?.[0]?.ingredientSellValue, 28);
  assert.equal(payload.cookableNow?.[0]?.valueAdded, 72);
  assert.equal(payload.missingOne?.[0]?.missingIngredientId, "fish_moon");
  assert.equal(payload.missingOne?.[0]?.valueAdded, 110);
  assert.equal(payload.unresolvedRecipeCount, 1);
  assert.deepEqual(payload.unresolvedIngredientSummary, [{ name: "毕方", recipeCount: 1 }]);
  assert.equal(gateway.calls.some((call) => call.arguments.command === "recipes 50"), false);
});

test("recipe_check falls back to latest 50 only when the ledger has no cookable recipe", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, [
    { dishItemId: "dish_old", name: "月鱼汤", ingredientNames: ["月鱼"], sellValue: 50 },
  ]);
  const gateway = baseGateway([
    { item: "dish_latest", name: "胡萝卜蒸蛋", ingredients: ["胡萝卜", "鸡蛋"], sell_value: 120 },
  ]);
  const payload = (await runRecipeCheck({ gateway, ledgerFile })).structuredContent;
  assert.equal(payload.usedLatest50Fallback, true);
  assert.equal(payload.cookableNow?.[0]?.dishItemId, "dish_latest");
  assert.equal(payload.cookableNow?.[0]?.source, "latest50Fallback");
});

test("recipe_check returns a UTC receipt when inventory list auto-claims gifts", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, [
    { dishItemId: "dish_ready", name: "胡萝卜蒸蛋", ingredientNames: ["胡萝卜", "鸡蛋"], sellValue: 100 },
  ]);
  const gateway = baseGateway();
  gateway.set("inventory list", raw({
    items: [
      { item: "crop_carrot", name: "胡萝卜", quantity: 1, sell_value: 10 },
      { item: "produce_egg", name: "鸡蛋", quantity: 1, sell_value: 18 },
    ],
    received_gifts: [
      { from: "哈迪斯", item: "fish_maple_fish", item_name: "枫月鱼", quantity: 1 },
    ],
  }));
  const payload = (await runRecipeCheck({
    gateway,
    ledgerFile,
    now: () => new Date("2026-09-11T04:05:06.789Z"),
  })).structuredContent;
  assert.deepEqual(payload.receivedGifts, [{
    fromName: "哈迪斯",
    receivedAt: "2026-09-11T04:05:06.789Z",
    itemId: "fish_maple_fish",
    itemName: "枫月鱼",
    quantity: 1,
  }]);
});

test("recipe_check maps a missing crop without inventing a sale value from seed price", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, [
    { dishItemId: "dish_missing", name: "胡萝卜蒸蛋", ingredientNames: ["胡萝卜", "鸡蛋"], sellValue: 100 },
  ]);
  const gateway = baseGateway();
  gateway.set("inventory list", raw({ items: [
    { item: "produce_egg", name: "鸡蛋", quantity: 1, sell_value: 18 },
  ] }));
  gateway.set("farm shop", raw({ seeds: [
    { item: "seed_carrot", name: "胡萝卜种子", price: 9999 },
  ] }));
  const payload = (await runRecipeCheck({ gateway, ledgerFile })).structuredContent;
  assert.equal(payload.missingOne?.[0]?.missingIngredientId, "crop_carrot");
  assert.equal(payload.missingOne?.[0]?.ingredientSellValue, null);
  assert.equal(payload.missingOne?.[0]?.valueAdded, null);
  assert.equal(payload.missingOne?.[0]?.valueAddedStatus, "missingIngredientSellValueUnavailable");
});

test("recipe_check preserves an auto-claimed gift receipt when inventory items are invalid", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, []);
  const gateway = baseGateway();
  gateway.set("inventory list", raw({
    items: [{ item: "crop_broken", name: "缺数量和售价" }],
    received_gifts: [{ from: "朋友", item: "crop_cabbage", item_name: "白菜", quantity: 2 }],
  }));
  const result = await runRecipeCheck({ gateway, ledgerFile, now: () => new Date("2026-09-11T07:08:09Z") });
  assert.equal(result.isError, true);
  assert.ok(result.structuredContent.errors?.inventory);
  assert.deepEqual(result.structuredContent.receivedGifts, [{
    fromName: "朋友",
    receivedAt: "2026-09-11T07:08:09.000Z",
    itemId: "crop_cabbage",
    itemName: "白菜",
    quantity: 2,
  }]);
});

test("recipe_check resolves cooking wine/vinegar and exact item IDs, excludes drinking wine, and preserves inventory prices", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, [
    { dishItemId: "dish_wine", name: "料酒蒸蛋", ingredientNames: ["料酒", "produce_egg"], sellValue: 100 },
    { dishItemId: "dish_vinegar", name: "醋萝卜", ingredientNames: ["brew_sour_sample", "胡萝卜"], sellValue: 110 },
    { dishItemId: "dish_missing_id", name: "待料肉", ingredientNames: ["meat_authoritative", "鸡蛋"], sellValue: 200 },
    { dishItemId: "dish_ambiguous", name: "重名菜", ingredientNames: ["重名料酒"], sellValue: 210 },
    { dishItemId: "dish_unknown", name: "未知兽菜", ingredientNames: ["毕方", "饮用酒"], sellValue: 999 },
    { dishItemId: "dish_duplicate", name: "重复蛋", ingredientNames: ["鸡蛋", "produce_egg"], sellValue: 500 },
  ]);
  const gateway = baseGateway();
  gateway.set("inventory list", raw({ items: [
    { item: "brew_cooking_sample", name: "料酒", quantity: 99, sell_value: 25 },
    { item: "brew_sour_sample", name: "醋", quantity: 1, sell_value: 20 },
    { item: "brew_full_sample", name: "饮用酒" },
    { item: "brew_light_sample", name: "淡酒" },
    { item: "crop_carrot", name: "胡萝卜", quantity: 2, sell_value: 10 },
    { item: "produce_egg", name: "鸡蛋", quantity: 1, sell_value: 18 },
    { item: "brew_cooking_a", name: "重名料酒", quantity: 1, sell_value: 10 },
    { item: "brew_cooking_b", name: "重名料酒", quantity: 1, sell_value: 10 },
  ] }));
  const payload = (await runRecipeCheck({ gateway, ledgerFile })).structuredContent;
  assert.equal(payload.usedLatest50Fallback, false);
  assert.deepEqual(payload.cookableNow?.map((row) => [row.dishItemId, row.ingredientSellValue, row.valueAdded]), [
    ["dish_vinegar", 30, 80], ["dish_wine", 43, 57],
  ]);
  assert.equal(payload.missingOne?.[0]?.missingIngredientId, "meat_authoritative");
  assert.equal(payload.missingOne?.[0]?.valueAdded, null);
  assert.equal(payload.missingOne?.[0]?.valueAddedStatus, "missingIngredientSellValueUnavailable");
  assert.equal(payload.unresolvedRecipeCount, 3);
  assert.ok(payload.unresolvedIngredientSummary?.some((row) => row.name === "毕方"));
});

test("latest50 authoritative IDs can replace an unresolved ledger row of the same dish without writing the ledger", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, [{ dishItemId: "dish_same", name: "旧名蛋", ingredientNames: ["旧材料名"], sellValue: 50 }]);
  const before = await readFile(ledgerFile, "utf8");
  const gateway = baseGateway([{ item: "dish_same", name: "新数据蛋", ingredients: ["produce_egg"], sell_value: 80 }]);
  const payload = (await runRecipeCheck({ gateway, ledgerFile })).structuredContent;
  assert.equal(payload.usedLatest50Fallback, true);
  assert.equal(payload.cookableNow?.[0]?.source, "latest50Fallback");
  assert.equal(payload.cookableNow?.[0]?.valueAdded, 62);
  assert.equal(payload.unresolvedRecipeCount, 0);
  assert.equal(await readFile(ledgerFile, "utf8"), before);
});

test("recipe results stay capped at five, ranked by added value, and quota zero does not mean material shortage", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-check-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, Array.from({ length: 8 }, (_, index) => ({
    dishItemId: `dish_${index}`, name: `蛋菜${index}`, ingredientNames: ["鸡蛋"], sellValue: 50 + index,
  })));
  const gateway = baseGateway();
  gateway.set("kitchen status", raw({ cooks_remaining: 0 }));
  const payload = (await runRecipeCheck({ gateway, ledgerFile })).structuredContent;
  assert.equal(payload.remainingCookCount, 0);
  assert.equal(payload.canCookAnyNow, false);
  assert.equal(payload.usedLatest50Fallback, false);
  assert.equal(payload.cookableNow?.length, 5);
  assert.deepEqual(payload.cookableNow?.map((row) => row.valueAdded), [39, 38, 37, 36, 35]);
});

test("cache only supplies historical unit prices, not quantities; live values win and a broken cache is not overwritten", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-history-"));
  const ledgerFile = path.join(directory, "recipes.md");
  await writeLedger(ledgerFile, [{dishItemId:"dish_a",name:"蒸蛋",ingredientNames:["鸡蛋","肉"],sellValue:220}]);
  const gateway = baseGateway();
  const call = () => runRecipeCheck({gateway,ledgerFile});
  const egg = {item:"produce_egg",name:"鸡蛋",quantity:3,sell_value:18};
  const meat = {item:"meat_sample",name:"肉",quantity:4,sell_value:30};
  gateway.set("inventory list",raw({items:[egg,meat]}));
  assert.equal((await call()).structuredContent.cookableNow?.[0]?.valueAdded,172);
  assert.doesNotMatch(await readFile(ledgerFile+".prices.json","utf8"),/quantity|stock/);
  gateway.set("inventory list",raw({items:[{...egg,sell_value:20}]}));
  const second = (await call()).structuredContent;
  assert.equal(second.cookableNow?.length,0);
  assert.equal(second.missingOne?.[0]?.valueAdded,170);
  assert.equal(second.missingOne?.[0]?.priceSource,"cached");
  gateway.set("inventory list",raw({items:[egg,{...meat,sell_value:50}]}));
  const third=(await call()).structuredContent;
  assert.equal(third.cookableNow?.[0]?.valueAdded,152);
  assert.equal(third.cookableNow?.[0]?.priceSource,undefined);
  await writeFile(ledgerFile+".prices.json","damaged");
  const partial=await call();
  assert.ok(partial.structuredContent.errors?.priceCache);
  assert.equal(partial.structuredContent.cookableNow?.[0]?.valueAdded,152);
  assert.equal(await readFile(ledgerFile+".prices.json","utf8"),"damaged");
});
