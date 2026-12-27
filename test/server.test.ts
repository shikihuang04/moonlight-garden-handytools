import assert from "node:assert/strict";
import test from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";

import { createServer, enabledToolNames } from "../src/server.js";
import { FakeGateway } from "./helpers.js";

test("each handy tool can be registered independently", () => {
  assert.deepEqual(enabledToolNames({ enabledTools: ["farm_brief"] }), ["farm_brief"]);
  assert.deepEqual(enabledToolNames({ enabledTools: ["daily_routine", "recipe_check"] }), ["daily_routine", "recipe_check"]);
  assert.deepEqual(enabledToolNames({ enabledTools: ["fishing_trip"] }), ["fishing_trip"]);
});

test("MCP fishing discovery explicitly advertises automatic moon purchases and accepts zero counts without actions", async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const gateway = new FakeGateway({});
  const server = createServer({
    enabledTools: ["fishing_trip"], profileId: "default", storageDirectory: "/tmp/handytools-test/profiles/default",
    gardenNews: { readMail: false, listenToWishes: false },
    recipeLedger: { enabledInDailyRoutine: false, onePointEnabled: false, minimumValueAdded: 100, directory: "/tmp/handytools-test", fileName: "recipes.md" },
    farmBrief: { cabbageHintEnabled: true, cabbagePlantGapFormula: "chickenCount * 2 - cabbageInInventory" },
  }, gateway);
  const client = new Client({ name: "handytools-test", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const tool = (await client.listTools()).tools[0]!;
    assert.equal(tool.name, "fishing_trip");
    assert.match(tool.description ?? "", /automatically spends moon to buy missing bait from the shop/iu);
    assert.match(tool.description ?? "", /SUM ALL missing-bait costs/iu);
    assert.match(tool.description ?? "", /remainingCastCountBefore.*PRE-execution/iu);
    assert.match(tool.description ?? "", /purchaseTotalsComplete:false.*only confirmed/iu);
    assert.equal(tool.annotations?.destructiveHint, true);
    assert.equal(tool.annotations?.idempotentHint, false);
    assert.deepEqual(Object.keys(tool.inputSchema.properties ?? {}), ["bread", "moonworm", "stardust", "moonhalo", "fullmoon"]);
    assert.equal(tool.inputSchema.additionalProperties, false);
    const result = await client.callTool({ name: "fishing_trip", arguments: {} });
    assert.equal(result.structuredContent?.status, "noop");
    assert.equal(gateway.calls.length, 0);
    const invalid = await client.callTool({ name: "fishing_trip", arguments: { bread: -1 } });
    assert.equal(invalid.isError, true);
    assert.equal(gateway.calls.length, 0);
  } finally { await client.close(); await server.close(); }
});

test("MCP initialize and tools/list expose only configured tools", async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createServer({
    enabledTools: ["farm_brief"],
    profileId: "default",
    storageDirectory: "/tmp/handytools-test/profiles/default",
    gardenNews: { readMail: false, listenToWishes: false },
    recipeLedger: { enabledInDailyRoutine: false, onePointEnabled: false, minimumValueAdded: 100, directory: "/tmp/handytools-test", fileName: "recipes.md" },
    farmBrief: { cabbageHintEnabled: true, cabbagePlantGapFormula: "chickenCount * 2 - cabbageInInventory" },
  }, new FakeGateway({}));
  const client = new Client({ name: "handytools-test", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map((tool) => tool.name), ["farm_brief"]);
    assert.match(tools.tools[0]?.description ?? "", /bee-hive.*bee-trip.*waiting-young/iu);
    assert.equal(tools.tools[0]?.annotations?.readOnlyHint, true);
    const schema = tools.tools[0]?.inputSchema as { properties: { detail: { enum: string[] } } };
    assert.ok(schema.properties.detail.enum.includes("dye"));
    assert.ok(tools.tools[0]?.description?.includes('farm_brief({detail:"dye"})'));
  } finally {
    await client.close();
    await server.close();
  }
});

test("daily_routine advertises explicit recovery choices for unknown outcomes", async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createServer({
    enabledTools: ["daily_routine"],
    profileId: "default",
    storageDirectory: "/tmp/handytools-test/profiles/default",
    gardenNews: { readMail: false, listenToWishes: false },
    recipeLedger: { enabledInDailyRoutine: false, onePointEnabled: false, minimumValueAdded: 100, directory: "/tmp/handytools-test", fileName: "recipes.md" },
    farmBrief: { cabbageHintEnabled: true, cabbagePlantGapFormula: "chickenCount * 2 - cabbageInInventory" },
  }, new FakeGateway({}));
  const client = new Client({ name: "handytools-test", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    const tools = await client.listTools();
    const tool = tools.tools[0];
    const schema = tool?.inputSchema as { properties?: { resolveUnknown?: { enum?: string[]; description?: string } } };
    assert.deepEqual(schema.properties?.resolveUnknown?.enum, ["assume_completed", "retry"]);
    assert.match(schema.properties?.resolveUnknown?.description ?? "", /ask the user.*explicit choice/iu);
    assert.match(tool?.description ?? "", /must not choose.*without the user's explicit decision/iu);
  } finally {
    await client.close();
    await server.close();
  }
});
