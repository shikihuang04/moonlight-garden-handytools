import assert from "node:assert/strict";
import test from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { loadConfig } from "../src/config.js";
import { createServer } from "../src/server.js";
import { runGardenNews } from "../src/tools/garden-news.js";
import { FakeGateway, raw } from "./helpers.js";

const mail = '邻居给你留了 1 句话，还没看：house("mail")';
const well = '你许的「雪」实现了，井底传上来一句回音，你还没去听：well("mine")';
const gifts = '门口有礼物：inventory("list")';
function fixture() {
  return new FakeGateway({
    "pet status": raw({ porch_today: ["吃了土豆"], news: ["带朋友回来"], at_the_door: { looks: "小鸟" },
      pets: [{ id: "p", name: "小雨", out_today: "去了湖边" }, { id: "home" }] }),
    "bee status": raw({ hive: [], visiting: ["露露"], hint: '今天「露露」回门口看了一眼，在蜂箱边上停了停，又飞走了。请执行 bee("settle")' }),
    "farm status": raw({ plots: [], mail, well, gifts }),
    "board list": raw({ notices: [{ notice_id: "a", days_left: 3, text: 'house("mail")' }, { days_left: 0 }] }),
    "house mail": raw({ letters: [{ new: true, from: "A", kind: "明信片", text: "第一行\n第二行", sent_at: 1704067200 },
      { new: true, from: "B", kind: "信", text: "你好" }, { new: false, text: "old" }],
      neighbor_notes: [{ new: true, from: "C", where: "门口", text: gifts, left_at: 1704067200 }] }),
    "well mine": raw({ wishes: [{ content: "雪", echo: "实现了", replied_at: 1704067200 },
      { content: "花", echo: "可以" }, { content: "没回答", echo: null }] }),
  });
}

test("garden_news is independent; all four read configurations control the actual commands and annotations", async () => {
  for (const readMail of [false, true]) for (const listenToWishes of [false, true]) {
    const gateway = fixture();
    const server = createServer({ ...await loadConfig(), enabledTools: ["garden_news"], gardenNews: { readMail, listenToWishes } }, gateway);
    const client = new Client({ name: "test", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    await client.connect(a);
    try {
      const list = (await client.listTools()).tools;
      assert.deepEqual(list.map(t => t.name), ["garden_news"]);
      assert.equal(list[0]?.annotations?.readOnlyHint, !readMail && !listenToWishes);
      const result = await client.callTool({ name: "garden_news", arguments: {} });
      assert.ok(!result.isError);
      const data = result.structuredContent as Record<string, any>;
      assert.deepEqual(gateway.calls.map(c => c.name+" "+c.arguments.command),
        ["pet status","bee status","farm status","board list",...(readMail ? ["house mail"] : []), ...(listenToWishes ? ["well mine"] : [])]);
      assert.equal(data.giftHint, gifts);
      assert.deepEqual(data.pets, { porchToday: ["吃了土豆"], news: ["带朋友回来"], visitor: "小鸟", outings: [{petId:"p",name:"小雨",outToday:"去了湖边"}] });
      assert.deepEqual(data.returningBees, ["露露"]);
      assert.doesNotMatch(data.beeVisitText, /settle/);
      assert.equal(data.announcement.noticeId, "a");
      assert.equal(data.mailHint, readMail ? undefined : mail);
      assert.equal(data.wellHint, listenToWishes ? undefined : well);
      assert.equal(!!data.mail, readMail);
      assert.equal(!!data.well, listenToWishes);
      if (readMail) {
        assert.equal(data.mail.letters.length, 2);
        assert.equal(data.mail.letters[0].text, "第一行\n第二行");
        assert.equal(data.mail.neighborNotes[0].leftAt, "2024-01-01T00:00:00.000Z");
      }
      if (listenToWishes) {
        assert.equal(data.well.matched[0].echo, "实现了");
        assert.deepEqual(data.well.otherReplies.map((r: { wish: string }) => r.wish), ["花"]);
      }
    } finally { await client.close(); await server.close(); }
  }
});

test("only unread farm hints trigger reads; no retries and no leakage on partial failures", async () => {
  const gateway = fixture();
  const run = () => runGardenNews({gateway, readMail:true, listenToWishes:true});
  gateway.set("farm status", raw({ plots: [], mail: "没有新留言", well: "暂无未听回音", gifts }));
  await run();
  assert.equal(gateway.calls.length, 4);
  gateway.set("farm status", raw({plots:[],mail,well,gifts}));
  gateway.set("house mail", new Error("secret"));
  gateway.set("board list", raw({ notices: [] }));
  const result = await run();
  assert.ok(result.isError);
  assert.ok(result.structuredContent.errors?.mail);
  assert.equal(result.structuredContent.announcement, null);
  assert.equal(result.structuredContent.mailHint, mail);
  assert.ok(result.structuredContent.well);
  assert.doesNotMatch(JSON.stringify(result), /secret/);
  assert.equal(gateway.calls.length, 10);
});
