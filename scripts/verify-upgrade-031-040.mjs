// Offline upgrade rehearsal. Installs may fetch npm dependencies. No real Garden credentials are used.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const project = fileURLToPath(new URL("..", import.meta.url));
const root = await fs.mkdtemp(path.join(os.tmpdir(), "handytools-040-upgrade-"));
const old = path.join(root, "0.3.1");
const next = path.join(root, "0.4.0");
const env = { PATH: process.env.PATH, HOME: root, MOONLIGHT_GARDEN_MCP_URL: "http://127.0.0.1:1/mcp", MOONLIGHT_GARDEN_MCP_TOKEN: "FAKE_ONLY" };
const program = ["src", "scripts", "test", "package.json", "package-lock.json", "tsconfig.json", "README.md", "LICENSE",
  "CHANGELOG.md", "RELEASE_NOTES_0.3.1.md", "RELEASE_NOTES_0.4.0.md"];

function install(dir) {
  execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: dir, stdio: "pipe", timeout: 120_000 });
  execFileSync("npm", ["run", "build"], { cwd: dir, stdio: "pipe", timeout: 60_000 });
}

function cli(dir, tool, config, expectedExit = 0) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(dir, "scripts/call-tool.mjs"), tool, "--config", config], { cwd: root, env });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("CLI timeout")); }, 15_000);
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== expectedExit) return reject(new Error(err || out));
      try { resolve(JSON.parse(out)); }
      catch (error) { reject(error); }
    });
  });
}

async function copyProgram(from, to) {
  for (const file of program) await fs.cp(path.join(from, file), path.join(to, file), { recursive: true, force: true });
}

const mod = (base, name) => import(pathToFileURL(path.join(base, "dist", name)).href);
const raw = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });
const snapshot = (files) => Promise.all(files.map((file) => fs.readFile(file, "utf8")));

try {
  await fs.mkdir(old);
  await fs.mkdir(next);
  execFileSync("tar", ["-x", "-C", old], { input: execFileSync("git", ["archive", "v0.3.1"], { cwd: project }) });
  await copyProgram(project, next);
  install(old);
  install(next);
  console.log("PASS independent 0.3.1 tag and 0.4.0 candidate builds");

  const data = path.join(root, "user-data");
  const settings = {
    profileId: "custom-account", enabledTools: ["daily_routine", "farm_brief", "recipe_check"],
    recipeLedger: { directory: data, fileName: "custom-recipes.md", enabledInDailyRoutine: true, onePointEnabled: true },
    farmBrief: { cabbageHintEnabled: false, cabbagePlantGapFormula: "chickenCount * 3 - cabbageInInventory" },
  };
  const config = path.join(old, "moonlight-garden-handytools.config.json");
  await fs.writeFile(config, JSON.stringify(settings));
  await fs.writeFile(path.join(old, ".env"), "FAKE_USER_SETTING=keep\n");
  await fs.writeFile(path.join(old, "run.sh"), "#!/bin/sh\n# Preserve the user's launcher.\n");
  const storage = path.join(data, "profiles", settings.profileId);
  const stateFile = path.join(storage, "daily-routine-state.json");
  const ledgerFile = path.join(storage, settings.recipeLedger.fileName);
  const onePointFile = path.join(storage, "moonlight-garden-one-point-recipes.md");
  const otherProfile = path.join(data, "profiles", "other-account");
  await fs.mkdir(otherProfile, { recursive: true });
  const otherSentinel = path.join(otherProfile, "sentinel");
  await fs.writeFile(otherSentinel, "other profile stays untouched\n");
  const { runDailyRoutine } = await mod(old, "tools/daily-routine.js");
  const wall = Array.from({ length: 5 }, (_, i) => ({ item: "dish_top_" + i, name: "贵菜", ingredients: ["鸡蛋"], sell_value: 100 - i, score: 10 }));
  wall.push({ item: "dish_point", name: "测试一分菜", ingredients: ["草莓", "鸡蛋", "月橙鲦"], sell_value: 5, score: 1 });
  const calls = [];
  const oldRun = await runDailyRoutine({ stateFile, ledgerFile, onePointLedgerFile: onePointFile, recipeLedgerEnabled: true, gateway: { async callTool(name) {
    calls.push(name);
    return name === "garden_work" ? raw({ earned: 10 }) : raw({ recipes: wall });
  } } });
  assert.equal(oldRun.structuredContent.status, "completed");
  assert.deepEqual(calls, ["garden_work", "garden_work", "garden_work", "kitchen"]);
  const files = [config, ledgerFile, stateFile, path.join(old, ".env"), path.join(old, "run.sh"), otherSentinel, onePointFile];
  // Give the old managed files user-specific content, including formatting that a rewrite would lose.
  await fs.appendFile(ledgerFile, "\nA personal note outside the JSON block.\n");
  await fs.appendFile(onePointFile, "\nPrivate note after score-1 recipes.\n");
  await fs.writeFile(stateFile, JSON.stringify(JSON.parse(await fs.readFile(stateFile, "utf8"))));
  const before = await snapshot(files);
  assert.match(before[6], /dish_point/u);
  const { loadConfig } = await mod(next, "config.js");
  const loaded = await loadConfig(config);
  assert.equal(loaded.storageDirectory, storage);
  assert.equal(loaded.recipeLedger.fileName, settings.recipeLedger.fileName);
  assert.equal(loaded.recipeLedger.onePointEnabled, true);
  assert.equal(loaded.recipeLedger.minimumValueAdded, 100);
  assert.deepEqual(loaded.gardenNews, { readMail: false, listenToWishes: false });
  assert.deepEqual(loaded.farmBrief, settings.farmBrief);
  const list = await cli(next, "list", config);
  assert.deepEqual(list.tools.map((tool) => tool.name).sort(), [...settings.enabledTools].sort());
  const defaultRun = await cli(next, "daily_routine", config);
  assert.equal(defaultRun.structuredContent.status, "completed");
  assert.deepEqual(defaultRun.structuredContent.steps, oldRun.structuredContent.steps);
  assert.deepEqual(await snapshot(files), before);
  await assert.rejects(fs.access(ledgerFile + ".prices.json"), { code: "ENOENT" });
  console.log("PASS new-directory upgrade preserves settings, files and same-day receipts byte for byte, including the existing one-point ledger");

  const unknown = JSON.parse(before[2]);
  unknown.steps[0].status = "outcome_unknown";
  await fs.writeFile(stateFile, JSON.stringify(unknown));
  const savedUnknown = await fs.readFile(stateFile, "utf8");
  const needsResolution = await cli(next, "daily_routine", config, 1);
  assert.equal(needsResolution.structuredContent.status, "needs_resolution");
  assert.equal(await fs.readFile(stateFile, "utf8"), savedUnknown);
  await fs.writeFile(stateFile, before[2]);
  console.log("PASS old unknown action remains blocked without replay");

  const overwrite = path.join(root, "overwrite");
  await fs.cp(old, overwrite, { recursive: true, filter: (file) => file !== path.join(old, "node_modules") });
  // Some users have edited the sample file directly. Only copy program files.
  const customExample = path.join(overwrite, "config.example.json");
  await fs.writeFile(customExample, before[0]);
  await copyProgram(next, overwrite);
  assert.equal(await fs.readFile(customExample, "utf8"), before[0]);
  install(overwrite);
  const overwriteConfig = path.join(overwrite, path.basename(config));
  assert.deepEqual(await snapshot([overwriteConfig, path.join(overwrite, ".env"), path.join(overwrite, "run.sh")]), [before[0], before[3], before[4]]);
  assert.equal((await cli(overwrite, "daily_routine", overwriteConfig)).structuredContent.status, "completed");
  assert.deepEqual(await snapshot(files), before);
  console.log("PASS program-file overwrite preserves user config, env fixture, launcher and data");

  const noNews = path.join(root, "four-tools.json");
  const allOld = [...settings.enabledTools, "fishing_trip"];
  await fs.writeFile(noNews, JSON.stringify({ ...settings, enabledTools: allOld }));
  assert.deepEqual((await cli(next, "list", noNews)).tools.map(t => t.name).sort(), [...allOld].sort());
  assert.deepEqual(await snapshot(files), before);

  // Check a later, intentional ledger update using the same old paths and a mock gateway.
  const { runRecipeCheck } = await mod(next, "tools/recipe-check.js");
  const { runDailyRoutine: updatedRoutine } = await mod(next, "tools/daily-routine.js");
  const { readRecipeLedger } = await mod(next, "ledger.js");
  const originalRows = await readRecipeLedger(ledgerFile);
  const mock = { async callTool(name, args) {
    const key = name + " " + (args.command ?? "");
    const data = {
      "inventory list": { items: [{ item: "produce_egg", name: "鸡蛋", quantity: 4, sell_value: 18 }] },
      "kitchen status": { cooks_remaining: 2 }, "farm shop": { seeds: [] }, "fish collection 50": { fish: [] },
      "garden_work ": { code: "work_limit" },
      "kitchen recipes 50": { recipes: [
        ...wall.slice(0, 1), { item: "dish_skip", name: "低增值", ingredients: ["鸡蛋"], sell_value: 117 },
        { item: "dish_new", name: "达到门槛", ingredients: ["鸡蛋"], sell_value: 118 },
      ] },
    };
    assert.ok(data[key]);
    return raw(data[key]);
  } };
  const check = await runRecipeCheck({ gateway: mock, ledgerFile });
  assert.ok(!check.isError);
  assert.deepEqual(await snapshot(files), before);
  const nextDay = await updatedRoutine({ gateway: mock, ledgerFile, stateFile, onePointLedgerFile: onePointFile, recipeLedgerEnabled:true,
    now: () => new Date(Date.parse(oldRun.structuredContent.nextResetAt) + 60000) });
  assert.equal(nextDay.structuredContent.status, "completed");
  assert.equal(await fs.readFile(ledgerFile + ".bak", "utf8"), before[1]);
  const after = await readRecipeLedger(ledgerFile);
  assert.equal(after.length, originalRows.length + 1);
  assert.equal(after[0].dishItemId, "dish_new");
  for (const item of originalRows) assert.ok(after.some(row => row.dishItemId === item.dishItemId));
  assert.ok(!after.some(row => row.dishItemId === "dish_skip"));
  assert.match(await fs.readFile(ledgerFile, "utf8"), /personal note/);
  assert.equal(await fs.readFile(onePointFile, "utf8"), before[6]);
  assert.deepEqual(await snapshot([config, otherSentinel]), [before[0],before[5]]);
  console.log("PASS subsequent mock day keeps every old low-gain row, personal notes and existing score-1 entries; only new recipes are filtered");
  console.log(JSON.stringify({ platform: process.platform, node: process.version, realGardenCalls: 0 }));
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
