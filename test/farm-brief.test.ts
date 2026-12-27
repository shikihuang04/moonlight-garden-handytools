import assert from "node:assert/strict";
import test from "node:test";

import { runFarmBrief } from "../src/tools/farm-brief.js";
import { FakeGateway, raw } from "./helpers.js";

const HOME_BEES = {
  hive: [{
    bee_id: "abc123",
    index: 1,
    name: "样例蜂",
    label: "霜白·斑点·逐月",
    color: "frostwhite",
    pattern: "spot",
    preference: "moon",
    prefers_crops: ["幻光蘑菇", "落叶菇"],
  }],
  count: "1/4",
  slots: 4,
  codex: "2/224",
  trips_left_today: 1,
  waiting: [{
    bee_id: "def456",
    index: null,
    name: null,
    label: "蜜金·斑点·醉果",
    color: "honeygold",
    pattern: "spot",
    preference: "sweet",
    prefers_crops: ["草莓", "西瓜"],
  }],
};

function gatewayWithBees(results: Record<string, ReturnType<typeof raw> | Error>, bees: ReturnType<typeof raw> | Error = raw(HOME_BEES)): FakeGateway {
  return new FakeGateway({
    "pet status": raw({ pets: [], slots_free: 2, hint: "尚无已核对提示" }),
    "kitchen status": raw({ jars: [], jars_free: 3, brews: [] }),
    "festival status": raw({ festival: null }),
    "park status": raw({ plays_left_today: 5, tickets: 0 }),
    "fish status": raw({ casts_remaining: 10, bait: [] }),
    "fish shop": raw({ moon_balance: 100, bait: ["bread", "moonworm", "stardust", "moonhalo", "fullmoon"].map((key) => ({ item: `bait_${key}`, name: key, price: 5 })) }),
    "merchant status": raw({ here: false, text: "老雁不在。" }),
    "board list": raw({ notices: [] }),
    "lab status": raw({ tries_left_today: 0, trials_today_by_everyone: 21 }),
    ...results, "bee status": bees,
  });
}

test("farm_brief returns UTC status, cumulative windows, watering data and a configurable cabbage gap", async () => {
  const gateway = gatewayWithBees({
    "farm status": raw({ sky: { weather: "clear", full_moon: false, days_until_full_moon: 27 },
      plots: [
        { plot: 1, state: "growing", crop: "phantom_shroom", matures_in_seconds: 1800 },
        { plot: 2, state: "house" },
        { plot: 3, state: "mature", crop: "cabbage" },
        { plot: 4, state: "empty" },
      ],
      house: { plot: 2 },
      inventory: { crop_cabbage: 1 },
      water_cooldown_seconds: 90.2,
    }),
    "coop status": raw({ cows: [], chickens: [
      { index: 1, state: "laying", status: "正在下蛋，还要 2 分" },
      { index: 2, state: "hungry" },
    ] }),
  });

  const result = await runFarmBrief({
    gateway,
    cabbageFormula: "chickenCount * 3 - cabbageInInventory",
    now: () => new Date("2026-09-11T01:02:03.400Z"),
  });
  const payload = result.structuredContent;
  assert.equal(result.isError, undefined);
  assert.equal(payload.checkedAt, "2026-09-11T01:02:03.400Z");
  assert.deepEqual(payload.plots, [
    { plotId: 1, cropId: "phantom_shroom", maturesInSeconds: 1800 },
    { plotId: 3, cropId: "cabbage", maturesInSeconds: 0 },
    { plotId: 4, cropId: null, maturesInSeconds: null },
  ]);
  assert.deepEqual(payload.maturingWithinHours, { "1": [1], "2": [1], "4": [1] });
  assert.deepEqual(payload.maturesIfWateredPlotIds, [1]);
  assert.equal(payload.waterCooldownSeconds, 91);
  assert.equal(payload.incubator, null);
  assert.equal(payload.incubatorHint, "孵化箱空着");
  assert.equal(payload.waterAvailableAt, "2026-09-11T01:03:34.400Z");
  assert.equal(payload.cabbagePlantGap, 5);
  assert.deepEqual(payload.bees, { hiveCount: 1, hiveSlots: 4, tripsLeftToday: 1,
    tripState: "home", backAt: null, backInText: null, waitingYoungCount: 1 });
  const single = gatewayWithBees({});
  const full = await runFarmBrief({ gateway: single, detail: "bees", cabbageFormula: "" });
  assert.deepEqual(single.calls, [{ name: "bee", arguments: { command: "status" } }]);
  assert.deepEqual(full.structuredContent.bees, {
    hiveCount: 1,
    hiveSlots: 4,
    tripsLeftToday: 1,
    tripState: "home",
    backAt: null,
    backInText: null,
    codexCount: 2,
    codexTotal: 224,
    hive: [{
      beeId: "abc123",
      index: 1,
      name: "样例蜂",
      label: "霜白·斑点·逐月",
      colorId: "frostwhite",
      patternId: "spot",
      preferenceId: "moon",
      preferredCrops: ["幻光蘑菇", "落叶菇"],
    }],
    waitingYoung: [{
      beeId: "def456",
      label: "蜜金·斑点·醉果",
      colorId: "honeygold",
      patternId: "spot",
      preferenceId: "sweet",
      preferredCrops: ["草莓", "西瓜"],
    }],
  });
  assert.deepEqual(gateway.calls, [
    { name: "farm", arguments: { command: "status" } },
    { name: "coop", arguments: { command: "status" } },
    { name: "bee", arguments: { command: "status" } },
    { name: "pet", arguments: { command: "status" } },
    { name: "kitchen", arguments: { command: "status" } },
    { name: "festival", arguments: { command: "status" } },
    { name: "park", arguments: { command: "status" } },
    { name: "fish", arguments: { command: "status" } },
    { name: "fish", arguments: { command: "shop" } },
    { name: "merchant", arguments: { command: "status" } },
    { name: "board", arguments: { command: "list" } },
    { name: "lab", arguments: { command: "status" } },
  ]);
});

test("farm_brief omits only failed sources and never invents a cabbage gap", async () => {
  const gateway = gatewayWithBees({
    "farm status": raw({ sky: { weather: "clear", full_moon: false, days_until_full_moon: 27 }, plots: [], inventory: {}, water_cooldown_seconds: 0 }),
    "coop status": new Error("private detail"),
  });
  const result = await runFarmBrief({ gateway, cabbageFormula: "chickenCount * 2 - cabbageInInventory" });
  const payload = result.structuredContent;
  assert.equal(result.isError, true);
  assert.equal(payload.cabbageInInventory, 0);
  assert.ok(payload.errors?.coop);
  assert.equal("chickens" in payload, false);
  assert.equal("cabbagePlantGap" in payload, false);
});

test("invalid custom formula is isolated as its own source error", async () => {
  const gateway = gatewayWithBees({
    "farm status": raw({ sky: { weather: "clear", full_moon: false, days_until_full_moon: 27 }, plots: [], inventory: { crop_cabbage: 1 }, water_cooldown_seconds: 0 }),
    "coop status": raw({ cows: [], chickens: [] }),
  });
  const result = await runFarmBrief({ gateway, cabbageFormula: "Math.max(chickenCount, 0)" });
  assert.ok(result.structuredContent.errors?.cabbagePlantGapFormula);
  assert.equal("cabbagePlantGap" in result.structuredContent, false);
});

test("farm_brief distinguishes bees away from bees ready to settle", async () => {
  const sources = {
    "farm status": raw({ sky: { weather: "clear", full_moon: false, days_until_full_moon: 27 }, plots: [], inventory: {}, water_cooldown_seconds: 0 }),
    "coop status": raw({ cows: [], chickens: [] }),
  };
  const traveling = await runFarmBrief({
    gateway: gatewayWithBees(sources, raw({
      ...HOME_BEES,
      waiting: undefined,
      trips_left_today: 0,
      out: true,
      back_at: 1789201366,
      back_in: "3 小时 59 分",
      hint: "蜂群还在外面，3 小时 59 分后回来。",
    })),
    cabbageFormula: "chickenCount * 2 - cabbageInInventory",
  });
  assert.equal(traveling.structuredContent.bees?.tripState, "away");
  assert.equal(traveling.structuredContent.bees?.backAt, "2026-09-12T08:22:46.000Z");
  assert.equal(traveling.structuredContent.bees?.backInText, "3 小时 59 分");
  assert.equal(traveling.structuredContent.bees?.waitingYoungCount, 0);

  const ready = await runFarmBrief({
    gateway: gatewayWithBees(sources, raw({
      ...HOME_BEES,
      waiting: undefined,
      trips_left_today: 0,
      out: true,
      back_in: "一会儿",
      hint: "蜂群回来了，在门口嗡嗡地等着：bee(\"settle\")",
    })),
    cabbageFormula: "chickenCount * 2 - cabbageInInventory",
  });
  assert.equal(ready.structuredContent.bees?.tripState, "ready_to_settle");
  assert.equal(ready.structuredContent.bees?.backAt, null);
  assert.equal(ready.structuredContent.bees?.backInText, null);
});

test("farm_brief omits bees on a failed source or unknown trip state while preserving other sources", async () => {
  const sources = {
    "farm status": raw({ sky: { weather: "clear", full_moon: false, days_until_full_moon: 27 }, plots: [], inventory: {}, water_cooldown_seconds: 0 }),
    "coop status": raw({ cows: [], chickens: [] }),
  };
  for (const beeResult of [
    new Error("private upstream detail"),
    raw({ ...HOME_BEES, out: true, back_in: "一会儿", hint: "未知状态" }),
  ]) {
    const result = await runFarmBrief({
      gateway: gatewayWithBees(sources, beeResult),
      cabbageFormula: "chickenCount * 2 - cabbageInInventory",
    });
    assert.equal(result.isError, true);
    assert.ok(result.structuredContent.errors?.bee);
    assert.equal("bees" in result.structuredContent, false);
    assert.deepEqual(result.structuredContent.plots, []);
    assert.equal(result.structuredContent.chickenCount, 0);
  }
});

test("farm_brief includes pets, empty jar IDs, scent stages, festival, park tickets and all five bait stocks without actions", async () => {
  const gateway = gatewayWithBees({
    "farm status": raw({ sky: { weather: "clear", full_moon: false, days_until_full_moon: 27 }, plots: [], inventory: {}, water_cooldown_seconds: 0 }),
    "coop status": raw({ cows: [], chickens: [] }),
    "pet status": raw({ pets: [{ id: "pet_sample", name: "伙伴", named: true, species: "bird", kind: "毛羽", looks: "圆圆", stage: "young", tended_today: true, doing: "打盹" }], slots_free: 1,
      hint: '今天陪过了。还想多待一会儿：pet("splash") 去水边、pet("roll") 沙坑打滚——不会长得更快，日记里多一页', at_the_door: { looks: "门口新访客", keep_with: "鸡蛋" } }),
    "kitchen status": raw({ jars_free: 1, jars: [
      { jar: 1, brewing: "样例酿", ingredients: ["胡萝卜"], sealed_days_ago: 2, smell: "有酒香了——可以开了" },
      { jar: 3, brewing: "另一坛", ingredients: ["白菜"], sealed_days_ago: 4, smell: "未见过的味道" },
    ], brews: [{ item: "brew_cooking_sample", name: "料酒", sell_value: 42, quantity: 2 }] }),
    "festival status": raw({ festival: { key: "sample", name: "样例节日", ends: "2026-10-20" } }),
    "park status": raw({ plays_left_today: 0, tickets: 17 }),
    "fish status": raw({ casts_remaining: 4, bait: [{ key: "bread", quantity: 3 }, { key: "fullmoon", quantity: 1 }] }),
  });
  const payload = (await runFarmBrief({ gateway, cabbageFormula: "chickenCount * 2 - cabbageInInventory" })).structuredContent;
  assert.equal(payload.errors, undefined);
  assert.equal(payload.pets?.residents[0]?.needsTend, false);
  assert.deepEqual(payload.pets?.doorstep, { state: "visitor", statusText: "门口新访客" });
  assert.equal(payload.kitchen?.jarsFree, 1);
  assert.deepEqual(payload.kitchen?.jars[1], { jarId: 2, stage: "empty" });
  assert.equal(payload.kitchen?.jars[0]?.stage, "mellow");
  assert.equal(payload.kitchen?.jars[2]?.stage, "unknown");
  assert.equal("brews" in payload.kitchen!, false);
  assert.deepEqual(payload.kitchen?.jars[0], { jarId: 1, brewing: "样例酿", sealedDaysAgo: 2, stage: "mellow" });
  assert.equal(payload.kitchen?.jars[2]?.scentText, "未见过的味道");
  assert.deepEqual(payload.festival, { active: { key: "sample", name: "样例节日", ends: "2026-10-20" } });
  assert.deepEqual(payload.park, { playsLeftToday: 0, tickets: 17 });
  assert.equal(payload.fish?.remainingCastCount, 4);
  assert.equal(payload.fish?.moonBalance, 100);
  assert.ok(payload.fish?.baits?.every(row => !("itemId" in row)));
  assert.deepEqual(payload.fish?.baits?.map((row) => [row.key, row.quantity]), [
    ["bread", 3], ["moonworm", 0], ["stardust", 0], ["moonhalo", 0], ["fullmoon", 1],
  ]);
  const kitchen = await runFarmBrief({ gateway, detail: "kitchen", cabbageFormula: "" });
  assert.equal(kitchen.structuredContent.kitchen?.brews[0]?.sellValue, 42);
  const fish = await runFarmBrief({ gateway, detail: "fish", cabbageFormula: "" });
  assert.deepEqual(fish.structuredContent.fish?.baits.map((row) => [row.key, row.itemId, row.quantity]), [
    ["bread", "bait_bread", 3], ["moonworm", "bait_moonworm", 0], ["stardust", "bait_stardust", 0], ["moonhalo", "bait_moonhalo", 0], ["fullmoon", "bait_fullmoon", 1],
  ]);
  assert.equal(gateway.calls.some((call) => call.name === "inventory" || /buy|cast|send|settle|play/u.test(String(call.arguments.command))), false);
});

test("jam_ready matches the exact scent even on day zero in both brief and kitchen detail", async () => {
  const smell = "熬稠了——开吧，果酱放多久都不坏";
  const kitchen = { jars_free: 1, brews: [], jars: [
    { jar: 1, brewing: "蜂蜜草莓酱", ingredients: ["草莓", "蜂蜜"], sealed_days_ago: 0, smell },
    { jar: 2, brewing: "蜂蜜冻梨酱", ingredients: ["冻梨", "蜂蜜"], sealed_days_ago: 1, smell },
    { jar: 3, brewing: "蜂蜜草莓酱", ingredients: ["草莓", "蜂蜜"], sealed_days_ago: 2, smell: "熬稠了——其他提示" },
    { jar: 4, brewing: "蜜酒", ingredients: ["蜂蜜"], sealed_days_ago: 1, smell: "有气泡声了，再等等" },
  ] };
  const gateway = gatewayWithBees({
    "kitchen status": raw(kitchen),
    "farm status": raw({ plots: [], inventory: {}, water_cooldown_seconds: 0, sky: { weather: "clear", full_moon: false, days_until_full_moon: 2 } }),
    "coop status": raw({ chickens: [], cows: [] }),
  });
  const options = { gateway, cabbageFormula: "chickenCount * 2 - cabbageInInventory" };
  const briefJars = (await runFarmBrief(options)).structuredContent.kitchen.jars;
  const detailJars = (await runFarmBrief({ ...options, detail: "kitchen" })).structuredContent.kitchen.jars;
  for (const jars of [briefJars, detailJars]) {
    assert.deepEqual(jars.map(jar => jar.stage), ["jam_ready", "jam_ready", "unknown", "waiting", "empty"]);
    assert.equal(jars[2].scentText, "熬稠了——其他提示");
  }
  assert.equal(Object.hasOwn(briefJars[0], "scentText"), false);
  assert.equal(detailJars[0].scentText, smell);
});

test("new brief source failures omit whole blocks without discarding successful park/farm data", async () => {
  const gateway = gatewayWithBees({
    "farm status": raw({ sky: { weather: "clear", full_moon: false, days_until_full_moon: 27 }, plots: [], inventory: {}, water_cooldown_seconds: 0 }),
    "coop status": raw({ cows: [], chickens: [] }),
    "pet status": new Error("offline"),
    "kitchen status": raw({ jars_free: 3, jars: [{ jar: 1 }], brews: [] }),
    "festival status": raw({}),
    "fish shop": new Error("offline"),
  });
  const result = await runFarmBrief({ gateway, cabbageFormula: "chickenCount * 2 - cabbageInInventory" });
  for (const [source, field] of [["pet", "pets"], ["kitchen", "kitchen"], ["festival", "festival"], ["fish", "fish"]]) {
    assert.ok(result.structuredContent.errors?.[source!]);
    assert.equal(field! in result.structuredContent, false);
  }
  assert.deepEqual(result.structuredContent.park, { playsLeftToday: 5, tickets: 0 });
  assert.deepEqual(result.structuredContent.plots, []);
});

test("farm brief includes incubation, Moon, merchant, most recent notice and lab quota", async () => {
  const coop = {
    chickens: [], cows: [],
    incubator: { color: "glare", egg: "炫光蛋", breed: "炫光鸡", hatch_in_seconds: 6034, hatched: false },
    yard: { count: "1/2", chickens: [{ index: 6, name: null, label: "胭脂鸡", breed: "red", breed_name: "胭脂鸡" }] },
  };
  const gateway = gatewayWithBees({
    "farm status": raw({ sky: { weather: "clear", full_moon: true, days_until_full_moon: 0 }, plots: [], inventory: {}, water_cooldown_seconds: 0 }),
    "coop status": raw(coop),
    "pet status": raw({ pets: [{ id: "sample", name: "伙伴", named: true, species: "bird", kind: "毛羽", looks: "圆圆", stage: "young", tended_today: true, doing: "打盹" }], slots_free: 1,
      hint: '今天陪过了。还想多待一会儿：pet("splash") 去水边、pet("roll") 沙坑打滚——不会长得更快，日记里多一页' }),
    "merchant status": raw({ here: true, leaves_in: "43 小时" }),
    "board list": raw({ notices: [{ notice_id: "old", text: "旧公告", days_left: 2 },
      { notice_id: "young", text: "公告", days_left: 8 }, { notice_id: "tie", text: "同天公告", days_left: 8 }] }),
  });
  const run = () => runFarmBrief({ gateway, cabbageFormula: "chickenCount * 2 - cabbageInInventory" });
  const { structuredContent: payload, isError } = await run();
  assert.equal(isError, undefined);
  assert.deepEqual(payload.incubator, { color: "glare", egg: "炫光蛋", breed: "炫光鸡", hatchInSeconds: 6034, hatched: false });
  assert.equal(payload.incubatorHint, undefined);
  assert.deepEqual(payload.chickenYard, { count: 1, slots: 2 });
  const full = await runFarmBrief({ gateway, detail: "chickenYard", cabbageFormula: "" });
  assert.equal(full.structuredContent.chickenYard?.chickens[0]?.chickenId, 6);
  assert.equal(payload.chickenCount, 0);
  assert.deepEqual(payload.moon, { fullMoon: true, daysUntilFullMoon: 0 });
  assert.deepEqual(payload.merchant, { here: true, status: "在", leavesIn: "43 小时", hint: '查 merchant("status") 显示货单' });
  assert.deepEqual(payload.announcement, { label: "最新公告", noticeId: "young", text: "公告", daysLeft: 8 });
  assert.deepEqual(payload.lab, { triesLeftToday: 0, hints: [
    '试鱼饵前，先用 lab("log") 看大家试过哪些配方。',
    '试串粉前，先用 lab("pollen") 看大家试过哪些配方。',
  ] });
  assert.deepEqual(payload.pets?.doorstep, { state: "empty" });
  assert.equal(Object.hasOwn(payload, "hunt"), false);

  gateway.set("merchant status", raw({ here: false, text: "老雁不在。" }));
  gateway.set("board list", raw({ notices: [{ days_left: 0 }] }));
  let changed = (await run()).structuredContent;
  assert.deepEqual(changed.merchant, { here: false, status: "不在" });
  assert.equal(changed.announcement, null);

  gateway.set("merchant status", new Error("offline"));
  gateway.set("board list", new Error("offline"));
  gateway.set("lab status", raw({ tries_left_today: "0" }));
  gateway.set("coop status", raw({ ...coop, incubator: {} }));
  changed = (await run()).structuredContent;
  for (const source of ["merchant", "board", "lab", "incubator"]) assert.ok(changed.errors?.[source]);
  assert.deepEqual(changed.merchant, { status: "查不到" });
  assert.equal(changed.announcement, undefined);
  assert.equal(changed.lab, undefined);
  assert.equal(changed.incubatorHint, undefined);
  assert.equal(changed.chickenYard?.count, 1);
});

async function dyeQuery(sources: Record<string, unknown>, fail?: string) {
  const gateway = new FakeGateway(Object.fromEntries(Object.entries(sources).map(([key, value]) =>
    [key, key === fail ? new Error("private remote detail") : raw(value)])));
  const result = await runFarmBrief({ gateway, detail: "dye", cabbageFormula: "" });
  assert.deepEqual(gateway.calls.map(c => c.name + " " + c.arguments.command),
    ["house craft dye", "house craft knit", "lab status", "lab dye 2 mine"]);
  const payload = result.structuredContent;
  assert.match(String(payload.checkedAt), /Z$/u);
  if (!result.isError) assert.deepEqual(Object.keys(payload).sort(), ["checkedAt", "dye"]);
  return { payload, isError: result.isError };
}

test("dye detail separates stock, knitting key, public progress and the last two personal recipes", async () => {
  const yarn = { 藤紫毛线: 1, 说不清什么颜色的毛线: 1 };
  const first = { id: "a", date: "2026-12-27", pot: "极夜葡萄 + 冻柿子", result: "说不清什么颜色" };
  const second = { id: "b", date: "2026-12-26", pot: "草莓", result: "藤紫" };
  const sources = {
    "house craft dye": { yarn, colors_seen: ["藤紫", "说不清"], how: "不执行提示" },
    "house craft knit": { letters: "紫=藤紫 怪=说不清", yarn, try_first: "不执行预览" },
    "lab status": { dye_book: { records: 16, codex: "颜色点亮了 8 / 27" } },
    "lab dye 2 mine": { records: [{ ...first, who: "样例" }, second, { ...second, id: "c" }] },
  };
  const full = await dyeQuery(sources);
  assert.ok(!full.isError);
  assert.deepEqual(full.payload.dye, { yarn, colorsSeen: ["藤紫", "说不清"], letters: "紫=藤紫 怪=说不清",
    dyeBook: { records: 16, codex: "颜色点亮了 8 / 27" }, recentRecipes: [first, second] });
  const empty = await dyeQuery({
    "house craft dye": { yarn: {}, colors_seen: [] }, "house craft knit": { letters: "原=原色" },
    "lab status": { dye_book: { records: 0, codex: "颜色点亮了 0 / 27" } }, "lab dye 2 mine": { records: [] },
  });
  assert.ok(!empty.isError);
  assert.deepEqual(empty.payload.dye, { yarn: {}, colorsSeen: [], letters: "原=原色",
    dyeBook: { records: 0, codex: "颜色点亮了 0 / 27" }, recentRecipes: [] });
  const partial = await dyeQuery({ ...sources, "lab status": {}, "house craft dye": { yarn: { 错误: -1 }, colors_seen: [] } }, "lab dye 2 mine");
  assert.ok(partial.isError);
  assert.deepEqual(Object.keys(partial.payload.errors).sort(), ["dyeHistory", "dyeStock", "lab"]);
  assert.deepEqual(partial.payload.dye, { letters: "紫=藤紫 怪=说不清" });
  assert.doesNotMatch(JSON.stringify(partial.payload), /private remote detail/);
});

test("sheep milk is a per-animal shearing estimate only when explicitly stated", async () => {
  const sheep = [
    "刚冒出一层绒，还要 一会儿才剪得了",
    "薄薄一层毛，现在剪有 1 团；再等等还会长，最多长 4 天",
    "毛茸茸的，现在剪有 2 团，带 1 瓶羊奶；再等等还会长，最多长 4 天",
    "现在剪有 2 团；过些时候带 1 瓶羊奶",
  ].map((status, i) => ({ index: i + 1, name: "", label: "样例羊", state: "growing", status }));
  const gateway = gatewayWithBees({
    "farm status": raw({ plots: [], inventory: {}, water_cooldown_seconds: 0, sky: { weather: "clear", full_moon: false, days_until_full_moon: 2 } }),
    "coop status": raw({ chickens: [], cows: [], sheep }),
  });
  const result = await runFarmBrief({ gateway, cabbageFormula: "chickenCount * 2 - cabbageInInventory" });
  assert.ok(!result.isError);
  const animals = result.structuredContent.sheep.animals;
  assert.deepEqual(animals.map(row => row.canShear), [false, true, true, true]);
  assert.deepEqual(animals.map(row => row.woolBalls), [undefined, 1, 2, 2]);
  assert.deepEqual(animals.filter(row => Object.hasOwn(row, "milkBottlesIfSheared")).map(row => [row.sheepId, row.milkBottlesIfSheared]), [[3, 1]]);
  assert.equal(animals[2].statusText, sheep[2].status);
});

test("0.4 brief keeps partial forecasts, sheep, dye, wool, bowls, zero casts and no duplicate announcement", async () => {
  const sky = { weather:"rain", weather_name:"雨", full_moon:false, days_until_full_moon:4,
    forecast:[{day:"大后天", weather:"fog", weather_name:"雾"}, {day:"明天", weather:"snow", weather_name:"雪"}, {day:"后天",weather:"clear",weather_name:"晴"}] };
  const farm = { plots:[], water_cooldown_seconds:0, sky, inventory:{wool_blue:3,crop_cabbage:1} };
  const gateway = gatewayWithBees({
    farm:raw(farm), coop:raw({chickens:[], cows:[], sheep:[
      {index:1,name:"",label:"羊",state:"ready",status:"现在剪有 3 团"},
      {index:2,name:null,label:"羊",state:"hungry",status:"饿了"},
    ]}),
  });
  gateway.set("lab status",raw({ tries_left_today:1,dye_book:{records:2,codex:"2/27"} }));
  gateway.set("pet status",raw({ pets:[],slots_free:1,bowl:{holding:"土豆"},news:["动态"],porch_today:["访客"] }));
  gateway.set("fish status",raw({ casts_remaining:0,bait:[] }));
  const run = () => runFarmBrief({ gateway, cabbageFormula:"invalid",cabbageHintEnabled:false,includeAnnouncement:false });
  const r = await run();
  assert.equal(r.isError, undefined);
  const p = r.structuredContent;
  assert.equal(gateway.calls.length,11);
  assert.equal(gateway.calls.some(c=>c.name==="board"),false);
  assert.deepEqual(p.wool,[{itemId:"wool_blue",quantity:3}]);
  assert.equal(p.cabbageInInventory,undefined);
  assert.deepEqual(p.lab?.dyeBook,{records:2,codex:"2/27"});
  assert.equal(p.sheep?.animals[0]?.woolBalls,3);
  assert.equal(p.sheep?.animals[1]?.canShear,false);
  assert.deepEqual(p.pets?.bowl,{empty:false,holding:"土豆"});
  assert.doesNotMatch(JSON.stringify(p), /动态|访客/);
  assert.deepEqual(p.fish,{remainingCastCount:0,moonBalance:100});
  assert.deepEqual(Object.values(p.weather!).map(w=>w.code),["rain","snow","clear","fog"]);
  gateway.set("farm status", raw({...farm,sky:{...sky,forecast:sky.forecast.slice(0,2)}}));
  gateway.set("coop status",raw({chickens:[],cows:[],fold:"还没有羊。"}));
  const second=(await run()).structuredContent;
  assert.equal(second.sheep?.count,0);
  assert.ok(second.errors?.weatherDayAfterTomorrow);
  assert.equal(second.weather?.inThreeDays?.code,"fog");
});

test("detail calls request only the associated source and return a single named section", async () => {
  const g=gatewayWithBees({ "coop status":raw({yard:{count:"0/2",chickens:[]}}),
    "fish status":raw({casts_remaining:0,bait:[]}) });
  for(const [detail,expected] of [["bees",["bee status"]],["kitchen",["kitchen status"]],["chickenYard",["coop status"]],
    ["pets",["pet status"]],["fish",["fish status","fish shop"]]] as const) {
    g.calls.length=0;
    const out=await runFarmBrief({gateway:g,detail,cabbageFormula:""});
    assert.deepEqual(Object.keys(out.structuredContent).sort(),["checkedAt",detail].sort());
    assert.deepEqual(g.calls.map(c=>c.name+" "+c.arguments.command),expected);
    if(detail==="fish") assert.equal(out.structuredContent.fish?.baits.length,5);
  }
  g.set("fish shop",new Error("private"));
  const fail=await runFarmBrief({gateway:g,detail:"fish",cabbageFormula:""});
  assert.ok(fail.structuredContent.errors?.fish);
  assert.equal(fail.structuredContent.fish,undefined);
});
