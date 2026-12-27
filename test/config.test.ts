import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { loadConfig, resolveDataDirectory } from "../src/config.js";

test("loads defaults and lets users independently select tools", async () => {
  const defaults = await loadConfig();
  assert.equal(defaults.recipeLedger.onePointEnabled, false);
  assert.deepEqual(defaults.enabledTools, ["daily_routine", "farm_brief", "recipe_check", "fishing_trip", "garden_news"]);
  assert.equal(defaults.recipeLedger.enabledInDailyRoutine, true);
  assert.deepEqual(defaults.gardenNews, { readMail: false, listenToWishes: false });
  assert.equal(defaults.recipeLedger.minimumValueAdded, 100);
  assert.equal(defaults.profileId, "default");
  assert.equal(defaults.farmBrief.cabbageHintEnabled, true);

  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-config-"));
  const configPath = path.join(directory, "config.json");
  await writeFile(configPath, JSON.stringify({ enabledTools: ["farm_brief"] }), "utf8");
  const selected = await loadConfig(configPath);
  assert.deepEqual(selected.enabledTools, ["farm_brief"]);
  await writeFile(configPath, JSON.stringify({ enabledTools: ["fishing_trip"] }), "utf8");
  assert.deepEqual((await loadConfig(configPath)).enabledTools, ["fishing_trip"]);
});

test("rejects unknown tools and unsafe ledger file names", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-config-"));
  for (const value of [
    { enabledTools: ["unknown"] },
    { recipeLedger: { minimumValueAdded: -1 } },
    { recipeLedger: { minimumValueAdded: 2.5 } },
    { gardenNews: { readMail: "false" } },
    { gardenNews: { listenToWishes: 1 } },
    { farmBrief: { cabbageHintEnabled: "false" } },
    { recipeLedger: { fileName: "../private.md" } },
    { profileId: "../other-account" },
    { recipeLedger: { directory: "relative/data" } },
  ]) {
    const configPath = path.join(directory, `${Math.random()}.json`);
    await writeFile(configPath, JSON.stringify(value), "utf8");
    await assert.rejects(loadConfig(configPath), /Invalid configuration/u);
  }
});

test("opting into the one-point ledger cannot overwrite an existing expensive ledger", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-config-"));
  const file = path.join(directory, "settings.json");
  const fileName = "Moonlight-Garden-One-Point-Recipes.md.bak";
  await writeFile(file, JSON.stringify({ recipeLedger: { fileName } }));
  assert.equal((await loadConfig(file)).recipeLedger.fileName, fileName);
  await writeFile(file, JSON.stringify({ recipeLedger: { fileName, onePointEnabled: true } }));
  await assert.rejects(loadConfig(file), /ledgers must use different files/u);
});

test("uses profileId as a local storage namespace", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "handytools-config-"));
  const configPath = path.join(directory, "config.json");
  await writeFile(configPath, JSON.stringify({
    profileId: "second-account",
    recipeLedger: { directory },
  }), "utf8");
  const config = await loadConfig(configPath);
  assert.equal(config.profileId, "second-account");
  assert.equal(config.storageDirectory, path.join(directory, "profiles", "second-account"));
});

test("uses cross-platform application data directories", () => {
  assert.equal(resolveDataDirectory("darwin", "/Users/test", {}), "/Users/test/Library/Application Support/moonlight-garden-handytools");
  assert.equal(resolveDataDirectory("win32", "C:\\Users\\test", { LOCALAPPDATA: "D:\\Local" }), "D:\\Local/moonlight-garden-handytools");
  assert.equal(resolveDataDirectory("linux", "/home/test", { XDG_DATA_HOME: "/data" }), "/data/moonlight-garden-handytools");
});
