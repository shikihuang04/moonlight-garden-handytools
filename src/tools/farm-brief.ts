import { asObject, readAnnouncement, readTextList, requiredText } from "./status-data.js";
import { evaluateCabbageFormula } from "../formula.js";
import { parseToolData, resultFromPayload, type GardenGateway, type HandyToolResult } from "../types.js";
import { nonnegativeInteger, readFishState, type FishBrief } from "./fish-state.js";

interface PlotBrief {
  plotId: number;
  cropId: string | null;
  maturesInSeconds: number | null;
}

interface ChickenBrief {
  chickenId: number;
  status: "hungry" | "normal";
  eggReadyInSeconds: number | null;
}

interface BeeTraits {
  beeId: string;
  label: string;
  colorId: string;
  patternId: string;
  preferenceId: string;
  preferredCrops: string[];
}

interface HiveBeeBrief extends BeeTraits {
  index: number;
  name: string | null;
}

interface BeesBrief {
  hiveCount: number;
  hiveSlots: number;
  tripsLeftToday: number;
  tripState: "home" | "away" | "ready_to_settle";
  backAt: string | null;
  backInText: string | null;
  codexCount: number;
  codexTotal: number;
  hive: HiveBeeBrief[];
  waitingYoung: BeeTraits[];
}

export const DETAIL_KEYS = ["bees", "kitchen", "chickenYard", "pets", "fish", "dye"] as const;
type Detail = typeof DETAIL_KEYS[number];
type Weather = Partial<Record<"today" | "tomorrow" | "dayAfterTomorrow" | "inThreeDays", { code: string; name?: string }>>;

export interface FarmBriefPayload extends Record<string, unknown> {
  checkedAt: string;
  weather?: Weather;
  sheep?: ReturnType<typeof readSheep>;
  wool?: { itemId: string; quantity: number }[];
  plots?: PlotBrief[];
  maturesIfWateredPlotIds?: number[];
  maturingWithinHours?: Record<"1" | "2" | "4", number[]>;
  waterCooldownSeconds?: number;
  waterAvailableAt?: string;
  chickens?: ChickenBrief[];
  chickenCount?: number;
  incubator?: ReturnType<typeof readIncubator>;
  incubatorHint?: string;
  chickenYard?: Pick<ReturnType<typeof readChickenYard>, "count" | "slots">;
  moon?: ReturnType<typeof readMoon>;
  cabbageInInventory?: number;
  cabbagePlantGap?: number;
  bees?: Omit<BeesBrief, "hive" | "waitingYoung" | "codexCount" | "codexTotal"> & { waitingYoungCount: number };
  cows?: ReturnType<typeof readCows>;
  pets?: ReturnType<typeof compactPets>;
  kitchen?: ReturnType<typeof compactKitchen>;
  festival?: ReturnType<typeof readFestival>;
  park?: ReturnType<typeof readPark>;
  fish?: Omit<FishBrief, "baits"> & { baits?: Omit<FishBrief["baits"][number], "itemId">[] };
  lab?: ReturnType<typeof readLab>;
  merchant?: ReturnType<typeof readMerchant> | { status: "查不到" };
  announcement?: ReturnType<typeof readAnnouncement>;
  errors?: Record<string, string>;
}

export async function runFarmBrief({
  gateway,
  cabbageFormula,
  cabbageHintEnabled = true,
  detail,
  includeAnnouncement = true,
  now = () => new Date(),
}: {
  gateway: GardenGateway;
  cabbageFormula: string;
  cabbageHintEnabled?: boolean;
  detail?: Detail;
  includeAnnouncement?: boolean;
  now?: () => Date;
}) {
  if (detail !== undefined) return readDetail(gateway, detail, now);
  const [farmResult, coopResult, beeResult, petResult, kitchenResult, festivalResult, parkResult, fishResult, fishShopResult, merchantResult, boardResult, labResult] = await Promise.allSettled([
    gateway.callTool("farm", { command: "status" }),
    gateway.callTool("coop", { command: "status" }),
    gateway.callTool("bee", { command: "status" }),
    gateway.callTool("pet", { command: "status" }),
    gateway.callTool("kitchen", { command: "status" }),
    gateway.callTool("festival", { command: "status" }),
    gateway.callTool("park", { command: "status" }),
    gateway.callTool("fish", { command: "status" }),
    gateway.callTool("fish", { command: "shop" }),
    gateway.callTool("merchant", { command: "status" }),
    includeAnnouncement ? gateway.callTool("board", { command: "list" }) : undefined,
    gateway.callTool("lab", { command: "status" }),
  ]);
  const checkedAt = now();
  const payload: FarmBriefPayload = { checkedAt: checkedAt.toISOString() };
  const errors: Record<string, string> = {};

  if (farmResult.status === "fulfilled") {
    try {
      const farm = parseToolData(farmResult.value);
      try { payload.moon = readMoon(farm); }
      catch { errors.moon = "Missing or invalid moon phase data in farm status."; }
      readFarm(farm, checkedAt, payload, errors, cabbageHintEnabled);
    } catch {
      errors.farm = "Farm status query failed or returned invalid data.";
    }
  } else {
    errors.farm = "Farm status query failed or returned invalid data.";
  }

  if (coopResult.status === "fulfilled") {
    try {
      const coop = parseToolData(coopResult.value);
      try {
        payload.incubator = readIncubator(coop);
        if (payload.incubator === null) payload.incubatorHint = "孵化箱空着";
      } catch { errors.incubator = "Invalid incubator data in coop status."; }
      if (coop.yard !== undefined) {
        try {
          const { count, slots } = readChickenYard(coop.yard);
          payload.chickenYard = { count, slots };
        }
        catch { errors.chickenYard = "Invalid chicken yard data in coop status."; }
      }
      if (coop.sheep !== undefined || coop.fold !== undefined) {
        try { payload.sheep = readSheep(coop); }
        catch { errors.sheep = "Invalid sheep data in coop status."; }
      }
      const chickens = readChickens(coop);
      payload.chickens = chickens;
      payload.chickenCount = chickens.length;
    } catch {
      errors.coop = "Coop status query failed or returned invalid chicken data.";
    }
  } else {
    errors.coop = "Coop status query failed or returned invalid chicken data.";
  }

  if (beeResult.status === "fulfilled") {
    try {
      const { hiveCount, hiveSlots, tripsLeftToday, tripState, backAt, backInText, waitingYoung } = readBees(parseToolData(beeResult.value));
      payload.bees = { hiveCount, hiveSlots, tripsLeftToday, tripState, backAt, backInText, waitingYoungCount: waitingYoung.length };
    } catch {
      errors.bee = "Bee status query failed or returned invalid hive, trip, codex, or waiting-young data.";
    }
  } else {
    errors.bee = "Bee status query failed or returned invalid hive, trip, codex, or waiting-young data.";
  }

  const readSource = <T>(source: string, result: PromiseSettledResult<import("../types.js").RawToolResult>, read: (data: Record<string, unknown>) => T): T | undefined => {
    try {
      if (result.status !== "fulfilled") throw new Error();
      return read(parseToolData(result.value));
    } catch {
      errors[source] = `${source} query failed or returned invalid/unsupported status data.`;
      return undefined;
    }
  };

  payload.merchant = readSource("merchant", merchantResult, readMerchant) ?? { status: "查不到" };
  if (includeAnnouncement) {
    try {
      if (boardResult.status !== "fulfilled" || !boardResult.value) throw new Error();
      payload.announcement = readAnnouncement(parseToolData(boardResult.value));
    } catch { errors.board = "Invalid or unavailable board list."; }
  }
  const lab = readSource("lab", labResult, readLab);
  if (lab) payload.lab = lab;

  const pets = readSource("pet", petResult, readPets);
  const cows = readSource("cows", coopResult, readCows);
  if (cows) payload.cows = cows;
  const kitchen = readSource("kitchen", kitchenResult, readKitchen);
  const festival = readSource("festival", festivalResult, readFestival);
  const park = readSource("park", parkResult, readPark);
  if (pets) payload.pets = compactPets(pets);
  if (kitchen) payload.kitchen = compactKitchen(kitchen);
  if (festival) payload.festival = festival;
  if (park) payload.park = park;
  const fish = readSource("fish", fishResult, (status) => {
    if (fishShopResult.status !== "fulfilled") throw new Error();
    return readFishState(status, parseToolData(fishShopResult.value));
  });
  if (fish) {
    const { remainingCastCount, moonBalance, baits } = fish;
    payload.fish = { remainingCastCount, moonBalance };
    if (remainingCastCount > 0) payload.fish.baits = baits.map(({ key, name, unitPrice, quantity }) => ({ key, name, unitPrice, quantity }));
  }

  if (payload.chickenCount !== undefined && payload.cabbageInInventory !== undefined) {
    try {
      payload.cabbagePlantGap = evaluateCabbageFormula(cabbageFormula, payload.chickenCount, payload.cabbageInInventory);
    } catch {
      errors.cabbagePlantGapFormula = "Configured cabbagePlantGapFormula is invalid or produced a non-finite result.";
    }
  }
  if (Object.keys(errors).length > 0) payload.errors = errors;
  return resultFromPayload(payload, Object.keys(errors).length > 0);
}

const detailSources = { bees: "bee", pets: "pet", chickenYard: "coop", kitchen: "kitchen", fish: "fish" } as const;

async function readDetail(gateway: GardenGateway, detail: Detail, now: () => Date): Promise<HandyToolResult<Record<string, unknown>>> {
  if (!DETAIL_KEYS.includes(detail)) return resultFromPayload({ errors: { detail: "Unsupported farm detail." } }, true);
  if (detail === "dye") return readDyeDetail(gateway, now);
  const source = detailSources[detail];
  try {
    const data = parseToolData(await gateway.callTool(source, { command: "status" }));
    let section;
    switch (detail) {
      case "bees": section = readBees(data); break;
      case "pets": section = readPets(data); break;
      case "chickenYard": section = readChickenYard(data.yard); break;
      case "kitchen": section = readKitchen(data); break;
      case "fish": section = readFishState(data, parseToolData(await gateway.callTool("fish", { command: "shop" }))); break;
    }
    return resultFromPayload({ checkedAt: now().toISOString(), [detail]: section });
  } catch {
    return resultFromPayload({ checkedAt: now().toISOString(), errors: { [source]: "Requested detail unavailable or invalid." } }, true);
  }
}

function compactKitchen({ jars, jarsFree }: ReturnType<typeof readKitchen>) {
  return { jarsFree, jars: jars.map(jar => {
    if (!("brewing" in jar)) return jar;
    const { jarId, brewing, sealedDaysAgo, stage, scentText } = jar;
    return { jarId, brewing, sealedDaysAgo, stage, ...(stage === "unknown" ? { scentText } : {}) };
  }) };
}

function compactPets({ residents, ...rest }: ReturnType<typeof readPets>) {
  return { ...rest, residents: residents.map(({ petId, name, needsTend }) => ({ petId, name, needsTend })) };
}

function readWeather(sky: Record<string, unknown>, payload: FarmBriefPayload, errors: Record<string, string>) {
  const weather: Weather = {};
  const forecast = Array.isArray(sky.forecast) ? sky.forecast.map(asObject) : [];
  const days = [
    ["today", sky, "weatherToday"],
    ["tomorrow", forecast.find(day => day?.day === "明天") ?? asObject(sky.tomorrow), "weatherTomorrow"],
    ["dayAfterTomorrow", forecast.find(day => day?.day === "后天"), "weatherDayAfterTomorrow"],
    ["inThreeDays", forecast.find(day => day?.day === "大后天"), "weatherInThreeDays"],
  ] as const;
  for (const [key, day, errorKey] of days) {
    if (!day && sky.forecast === undefined) continue;
    try {
      weather[key] = { code: requiredText(day?.weather), ...(day?.weather_name !== undefined ? { name: requiredText(day.weather_name) } : {}) };
    } catch { errors[errorKey] = "Missing or invalid weather data."; }
  }
  if (Object.keys(weather).length) payload.weather = weather;
}

function readSheep(coop: Record<string, unknown>) {
  const rows = coop.sheep === undefined && typeof coop.fold === "string" && coop.fold.startsWith("还没有羊。") ? [] : coop.sheep;
  if (!Array.isArray(rows)) throw new Error();
  const seen = new Set<number>();
  const animals = rows.map(entry => {
    const row = asObject(entry);
    const sheepId = nonnegativeInteger(row?.index);
    if (!row || !sheepId || seen.has(sheepId)) throw new Error();
    seen.add(sheepId);
    const rawState = requiredText(row.state);
    const statusText = requiredText(row.status);
    const wool = statusText.match(/现在剪有\s*(\d+)\s*团(?:\s*[，,]\s*带\s*(\d+)\s*瓶羊奶)?/u);
    const waiting = rawState === "hungry" || statusText.includes("才剪得了");
    const woolBalls = !waiting && wool ? nonnegativeInteger(Number(wool[1])) : undefined;
    return { sheepId, name: row.name === null || row.name === "" ? null : requiredText(row.name),
      label: requiredText(row.label), rawState, statusText, canShear: waiting ? false : woolBalls === undefined ? null : woolBalls > 0,
      ...(woolBalls !== undefined ? { woolBalls } : {}),
      ...(woolBalls && wool?.[2] !== undefined ? { milkBottlesIfSheared: nonnegativeInteger(Number(wool[2])) } : {}) };
  });
  return { count: animals.length, animals,
    ...(coop.next_sheep_price !== undefined ? { nextSheepPrice: nonnegativeInteger(coop.next_sheep_price) } : {}),
    ...(coop.sheep_hint !== undefined ? { hint: requiredText(coop.sheep_hint) } : {}) };
}

function readFarm(farm: Record<string, unknown>, checkedAt: Date, payload: FarmBriefPayload, errors: Record<string, string>, cabbageHintEnabled: boolean): void {
  try {
    const plots = readPlots(farm);
    payload.plots = plots;
    payload.maturingWithinHours = {
      "1": futurePlots(plots, 3600),
      "2": futurePlots(plots, 7200),
      "4": futurePlots(plots, 14400),
    };
  } catch {
    errors.farm = "Farm status contains invalid plot data.";
  }

  if (payload.plots) try {
    const weather = requiredText(asObject(farm.sky)?.weather);
    const advance = weather === "rain" ? 3600 : 1800;
    payload.maturesIfWateredPlotIds = payload.plots.filter(p => p.maturesInSeconds !== null && p.maturesInSeconds >= 1 && p.maturesInSeconds <= advance).map(p => p.plotId);
  } catch { errors.waterPrediction = "Farm status is missing valid current weather."; }

  const cooldown = farm.water_cooldown_seconds;
  if (typeof cooldown === "number" && Number.isFinite(cooldown) && cooldown >= 0) {
    payload.waterCooldownSeconds = Math.ceil(cooldown);
    payload.waterAvailableAt = new Date(checkedAt.getTime() + payload.waterCooldownSeconds * 1000).toISOString();
  } else {
    errors.water = "Farm status is missing a valid watering cooldown.";
  }

  const sky = asObject(farm.sky);
  if (sky) readWeather(sky, payload, errors);
  const inventory = asObject(farm.inventory);
  if (inventory) try {
    payload.wool = Object.entries(inventory).filter(([id]) => id.startsWith("wool_"))
      .map(([itemId, amount]) => ({ itemId, quantity: nonnegativeInteger(amount) }));
  } catch { errors.wool = "Invalid wool stock."; }
  if (!cabbageHintEnabled) return;
  if (inventory) {
    const cabbage = Object.hasOwn(inventory, "crop_cabbage") ? inventory.crop_cabbage : 0;
    if (Number.isInteger(cabbage) && (cabbage as number) >= 0) payload.cabbageInInventory = cabbage as number;
    else errors.inventory = "Farm status contains an invalid cabbage inventory quantity.";
  } else {
    errors.inventory = "Farm status is missing inventory data.";
  }
}

function readPlots(farm: Record<string, unknown>): PlotBrief[] {
  if (!Array.isArray(farm.plots)) throw new Error();
  const house = asObject(farm.house);
  const housePlot = house?.plot;
  return farm.plots.flatMap((entry): PlotBrief[] => {
    const plot = asObject(entry);
    if (!plot) throw new Error();
    if (plot.state === "house" || plot.plot === housePlot) return [];
    if (!Number.isInteger(plot.plot) || (plot.plot as number) < 1) throw new Error();
    const plotId = plot.plot as number;
    if (plot.state === "empty") return [{ plotId, cropId: null, maturesInSeconds: null }];
    if (typeof plot.crop !== "string" || plot.crop.length === 0) throw new Error();
    if (plot.state === "mature" || plot.state === "ready") return [{ plotId, cropId: plot.crop, maturesInSeconds: 0 }];
    if (plot.state === "growing" && typeof plot.matures_in_seconds === "number" && Number.isFinite(plot.matures_in_seconds) && plot.matures_in_seconds >= 0) {
      return [{ plotId, cropId: plot.crop, maturesInSeconds: Math.ceil(plot.matures_in_seconds) }];
    }
    throw new Error();
  });
}

function futurePlots(plots: PlotBrief[], limit: number): number[] {
  return plots.filter((plot) => plot.maturesInSeconds !== null && plot.maturesInSeconds > 0 && plot.maturesInSeconds <= limit).map((plot) => plot.plotId);
}

function readChickens(coop: Record<string, unknown>): ChickenBrief[] {
  if (!Array.isArray(coop.chickens)) throw new Error();
  return coop.chickens.map((entry) => {
    const chicken = asObject(entry);
    if (!chicken || !Number.isInteger(chicken.index) || (chicken.index as number) < 1) throw new Error();
    const chickenId = chicken.index as number;
    if (chicken.state === "hungry") return { chickenId, status: "hungry", eggReadyInSeconds: null };
    if (chicken.state === "ready" || chicken.state === "egg_ready") return { chickenId, status: "normal", eggReadyInSeconds: 0 };
    if (chicken.state === "laying") return { chickenId, status: "normal", eggReadyInSeconds: parseEggDuration(chicken.status) };
    throw new Error();
  });
}

function parseEggDuration(value: unknown): number {
  const match = typeof value === "string" && value.match(/^正在下蛋，还要\s*(?:(\d+)\s*天\s*)?(?:(\d+)\s*小时\s*)?(?:(\d+)\s*分(?:钟)?\s*)?(?:(\d+)\s*秒\s*)?$/u);
  if (!match || !match.slice(1).some((part) => part !== undefined)) throw new Error();
  return Math.max(1, Number(match[1] ?? 0) * 86400 + Number(match[2] ?? 0) * 3600 + Number(match[3] ?? 0) * 60 + Number(match[4] ?? 0));
}

function readBees(data: Record<string, unknown>): BeesBrief {
  if (!Array.isArray(data.hive)) throw new Error();
  const hive = data.hive.map(readHiveBee);
  const [hiveCount, countSlots] = readFraction(data.count);
  if (!Number.isInteger(data.slots) || (data.slots as number) < 0 || countSlots !== data.slots || hiveCount !== hive.length || hiveCount > (data.slots as number)) throw new Error();
  const [codexCount, codexTotal] = readFraction(data.codex);
  if (codexCount > codexTotal) throw new Error();
  if (!Number.isInteger(data.trips_left_today) || (data.trips_left_today as number) < 0) throw new Error();
  const waiting = data.waiting === undefined ? [] : data.waiting;
  if (!Array.isArray(waiting)) throw new Error();
  const trip = readBeeTrip(data);
  return {
    hiveCount,
    hiveSlots: data.slots as number,
    tripsLeftToday: data.trips_left_today as number,
    ...trip,
    codexCount,
    codexTotal,
    hive,
    waitingYoung: waiting.map(readBeeTraits),
  };
}

function readHiveBee(value: unknown): HiveBeeBrief {
  const bee = asObject(value);
  if (!bee || !Number.isInteger(bee.index) || (bee.index as number) < 1) throw new Error();
  if (bee.name !== null && (typeof bee.name !== "string" || bee.name.trim().length === 0)) throw new Error();
  return {
    ...readBeeTraits(bee),
    index: bee.index as number,
    name: bee.name as string | null,
  };
}

function readBeeTraits(value: unknown): BeeTraits {
  const bee = asObject(value);
  if (!bee) throw new Error();
  return {
    beeId: requiredText(bee.bee_id),
    label: requiredText(bee.label),
    colorId: requiredText(bee.color),
    patternId: requiredText(bee.pattern),
    preferenceId: requiredText(bee.preference),
    preferredCrops: readTextList(bee.prefers_crops),
  };
}

function readBeeTrip(data: Record<string, unknown>): Pick<BeesBrief, "tripState" | "backAt" | "backInText"> {
  if (data.out === undefined || data.out === false) return { tripState: "home", backAt: null, backInText: null };
  if (data.out !== true) throw new Error();
  const backInText = requiredText(data.back_in);
  const hint = requiredText(data.hint);
  if (backInText === "一会儿" && hint.includes("回来了") && hint.includes("settle")) {
    return { tripState: "ready_to_settle", backAt: null, backInText: null };
  }
  if (backInText !== "一会儿" && hint.includes("还在外面")) {
    return { tripState: "away", backAt: readBackAt(data.back_at), backInText };
  }
  throw new Error();
}

function readBackAt(value: unknown): string | null {
  if (value === undefined) return null;
  if (!Number.isInteger(value) || (value as number) <= 0) throw new Error();
  const date = new Date((value as number) * 1000);
  if (!Number.isFinite(date.getTime())) throw new Error();
  return date.toISOString();
}

function readFraction(value: unknown): [number, number] {
  const match = typeof value === "string" && value.match(/^(\d+)\/(\d+)$/u);
  if (!match) throw new Error();
  return [Number(match[1]), Number(match[2])];
}

function readPets(data: Record<string, unknown>) {
  if (!Array.isArray(data.pets)) throw new Error();
  const residents = data.pets.map((value) => {
    const pet = asObject(value);
    if (!pet || typeof pet.named !== "boolean" || typeof pet.tended_today !== "boolean") throw new Error();
    return { petId: requiredText(pet.id), name: requiredText(pet.name), named: pet.named,
      species: requiredText(pet.species), kind: requiredText(pet.kind), looks: requiredText(pet.looks),
      rawStage: requiredText(pet.stage), tendedToday: pet.tended_today, needsTend: !pet.tended_today, statusText: requiredText(pet.doing) };
  });
  const bowl = asObject(data.bowl);
  let food;
  if (data.bowl !== undefined) {
    if (!bowl) throw new Error();
    const hint = bowl.hint === undefined ? {} : { hint: requiredText(bowl.hint) };
    if (bowl.empty === true && bowl.holding === undefined) food = { empty: true, ...hint };
    else if (bowl.empty !== true && bowl.holding !== undefined) food = { empty: false, holding: requiredText(bowl.holding), ...hint };
    else throw new Error();
  }
  return { count: residents.length, slotsFree: nonnegativeInteger(data.slots_free), residents, doorstep: readDoorstep(data),
    ...(food ? { bowl: food } : {}) };
}

function readDoorstep(data: Record<string, unknown>): Record<string, unknown> {
  if (data.at_the_door !== undefined) {
    const visitor = asObject(data.at_the_door);
    requiredText(visitor?.keep_with);
    return { state: "visitor", statusText: requiredText(visitor?.looks) };
  }
  const hint = data.hint === undefined ? "" : requiredText(data.hint);
  const statusText = hint;
  if (data.offering !== undefined) {
    const offering = asObject(data.offering);
    return { state: "baited", baitItem: requiredText(offering?.item), location: requiredText(offering?.where), statusText: requiredText(offering?.hint) };
  }
  if (hint === '有东西来过但没现身。再放一次它就会留下：pet("leave <物品>")') {
    return { state: "tracks", needsSecondOffering: true, statusText };
  }
  const emptyHint = (data.pets as unknown[]).length === 0
    ? hint === '还没有伙伴。放一样东西在外面招它：pet("leave <物品>")——根茎果实招毛绒的，花和蜜招鸟，鱼和肉招鳞甲的，蛋两边都招'
    : hint === "今天都陪过了。明天再来"
      || hint === '陪它一会儿：pet("tend <食材>") 喂它那一类吃的（蛋谁都吃）；或者 pet("hold") 抱进屋、pet("splash") 去水边、pet("roll") 沙坑打滚。各一天一次'
      || hint === '今天陪过了。还想多待一会儿：pet("splash") 去水边、pet("roll") 沙坑打滚——不会长得更快，日记里多一页'
      || hint === '陪它一会儿：pet("tend <食材>")，喂它那一类吃的东西，蛋谁都吃';
  return emptyHint ? { state: "empty" } : { state: "unknown", statusText };
}

function readMoon(data: Record<string, unknown>) {
  const sky = asObject(data.sky);
  if (typeof sky?.full_moon !== "boolean") throw new Error();
  return { fullMoon: sky.full_moon, daysUntilFullMoon: nonnegativeInteger(sky.days_until_full_moon) };
}

function readIncubator(data: Record<string, unknown>) {
  if (data.incubator === undefined) return null;
  const incubator = asObject(data.incubator);
  if (typeof incubator?.hatched !== "boolean") throw new Error();
  return {
    color: requiredText(incubator.color), egg: requiredText(incubator.egg), breed: requiredText(incubator.breed),
    hatchInSeconds: nonnegativeInteger(incubator.hatch_in_seconds), hatched: incubator.hatched,
  };
}

function readChickenYard(value: unknown) {
  const yard = asObject(value);
  const [count, slots] = readFraction(yard?.count);
  if (!Array.isArray(yard?.chickens) || yard.chickens.length !== count || count > slots) throw new Error();
  const seen = new Set<number>();
  const chickens = yard.chickens.map((entry) => {
    const chicken = asObject(entry);
    const id = chicken?.index;
    if (!chicken || !Number.isInteger(id) || (id as number) < 1 || seen.has(id as number)) throw new Error();
    seen.add(id as number);
    return {
      chickenId: id as number, name: chicken.name === null ? null : requiredText(chicken.name),
      label: requiredText(chicken.label), breed: requiredText(chicken.breed), breedName: requiredText(chicken.breed_name),
    };
  });
  return { count, slots, chickens };
}

function readMerchant(data: Record<string, unknown>) {
  if (data.here === false) return { here: false, status: "不在" as const };
  if (data.here !== true) throw new Error();
  return { here: true, status: "在" as const, leavesIn: requiredText(data.leaves_in), hint: '查 merchant("status") 显示货单' };
}

function readDyeBook(value: unknown) {
  const book = asObject(value);
  return { records: nonnegativeInteger(book?.records), codex: requiredText(book?.codex) };
}

async function readDyeDetail(gateway: GardenGateway, now: () => Date) {
  const errors: Record<string, string> = {};
  const dye: Record<string, unknown> = {};
  // These fixed, argument-free workbench queries only inspect stock and the color key.
  const queries = [
    ["dyeStock", "house", "craft dye"],
    ["knit", "house", "craft knit"],
    ["lab", "lab", "status"],
    ["dyeHistory", "lab", "dye 2 mine"],
  ] as const;
  const results = await Promise.allSettled(queries.map(([, name, command]) => gateway.callTool(name, { command })));
  for (const [i, [source]] of queries.entries()) {
    try {
      const result = results[i];
      if (result?.status !== "fulfilled") throw new Error();
      const data = parseToolData(result.value);
      switch (source) {
        case "dyeStock": {
          const yarn = asObject(data.yarn);
          if (!yarn) throw new Error();
          dye.yarn = Object.fromEntries(Object.entries(yarn).map(([name, count]) => [requiredText(name), nonnegativeInteger(count)]));
          dye.colorsSeen = readTextList(data.colors_seen);
          break;
        }
        case "knit": dye.letters = requiredText(data.letters); break;
        case "lab": dye.dyeBook = readDyeBook(data.dye_book); break;
        case "dyeHistory":
          if (!Array.isArray(data.records)) throw new Error();
          dye.recentRecipes = data.records.slice(0, 2).map(value => {
            const row = asObject(value);
            return { id: requiredText(row?.id), date: requiredText(row?.date), pot: requiredText(row?.pot), result: requiredText(row?.result) };
          });
          break;
      }
    } catch { errors[source] = "Dye detail source unavailable or invalid."; }
  }
  const failed = Object.keys(errors).length > 0;
  return resultFromPayload({ checkedAt: now().toISOString(), ...(Object.keys(dye).length ? { dye } : {}), ...(failed ? { errors } : {}) }, failed);
}

function readLab(data: Record<string, unknown>) {
  const dyeBook = data.dye_book === undefined ? undefined : readDyeBook(data.dye_book);
  return {
    ...(dyeBook ? { dyeBook } : {}),
    triesLeftToday: nonnegativeInteger(data.tries_left_today),
    hints: [
      '试鱼饵前，先用 lab("log") 看大家试过哪些配方。',
      '试串粉前，先用 lab("pollen") 看大家试过哪些配方。',
      ...(dyeBook ? ['染色前，先用 lab("dye") 看大家试过哪些配方。'] : []),
    ],
  };
}

function readCows(data: Record<string, unknown>) {
  if (!Array.isArray(data.cows)) throw new Error();
  const seen = new Set<number>();
  const animals = data.cows.map(value => {
    const cow = asObject(value);
    const id = cow?.index;
    if (!cow || !Number.isInteger(id) || (id as number) < 1 || seen.has(id as number)) throw new Error();
    seen.add(id as number);
    return { cowId: id as number, name: cow.name === null ? null : requiredText(cow.name), label: cow.label === null ? null : requiredText(cow.label), rawState: requiredText(cow.state), statusText: requiredText(cow.status) };
  });
  return { count: animals.length, animals };
}

function readKitchen(data: Record<string, unknown>) {
  if (!Array.isArray(data.jars) || !Array.isArray(data.brews)) throw new Error();
  const jarsFree = nonnegativeInteger(data.jars_free);
  const jarCount = data.jars.length + jarsFree;
  const stages: Record<string, string> = {
    "还只是一坛料，别动它": "waiting", "有气泡声了，再等等": "waiting",
    "有酒香了——可以开了": "mellow", "酒香很浓，开始有点酸——再不开就成醋了": "nearly_sour",
    "已经是醋味了，开吧，醋也能下锅": "sour",
    "熬稠了——开吧，果酱放多久都不坏": "jam_ready",
    "结成块了，一股新鲜的奶味——现在开是鲜的，也可以再放放": "fresh_cheese",
    "外皮硬了，有点坚果味——现在开是半陈的，也可以再放放": "semi_aged_cheese",
  };
  const occupied = new Map(data.jars.map((value) => {
    const jar = asObject(value);
    if (!jar || !Number.isInteger(jar.jar) || (jar.jar as number) < 1 || (jar.jar as number) > jarCount) throw new Error();
    const scentText = requiredText(jar.smell);
    return [jar.jar as number, { jarId: jar.jar as number, brewing: requiredText(jar.brewing), ingredients: readTextList(jar.ingredients),
      sealedDaysAgo: nonnegativeInteger(jar.sealed_days_ago), stage: stages[scentText] ?? "unknown", scentText }] as const;
  }));
  if (occupied.size !== data.jars.length) throw new Error();
  return {
    jarsFree, jars: Array.from({ length: jarCount }, (_, i) => occupied.get(i + 1) ?? { jarId: i + 1, stage: "empty" }),
    brews: data.brews.map((value) => {
      const brew = asObject(value);
      return { item: requiredText(brew?.item), name: requiredText(brew?.name), sellValue: nonnegativeInteger(brew?.sell_value), quantity: nonnegativeInteger(brew?.quantity) };
    }),
  };
}

function readFestival(data: Record<string, unknown>) {
  if (data.festival === null) return { active: null };
  const active = asObject(data.festival);
  return { active: { key: requiredText(active?.key), name: requiredText(active?.name), ends: requiredText(active?.ends) } };
}

function readPark(data: Record<string, unknown>) {
  return { playsLeftToday: nonnegativeInteger(data.plays_left_today), tickets: nonnegativeInteger(data.tickets) };
}
