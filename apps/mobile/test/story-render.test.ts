import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type StoryBlock,
  looksLikeZoneText,
  orderBlocks,
  parseActionItems,
  parseStatusRows,
  storyRenderPlan,
  stripZoneTags,
  zoneIcon,
} from "../src/story-render.ts";

const blk = (zone: string, content = "x"): StoryBlock => ({
  zone,
  label: zone,
  kind: "markdown",
  content,
});

test("orderBlocks 正文在前、行动在后，未知分区夹中间", () => {
  const out = orderBlocks([blk("actions"), blk("music"), blk("narrative"), blk("status")]);
  assert.deepEqual(
    out.map((b) => b.zone),
    ["narrative", "status", "music", "actions"],
  );
});

test("orderBlocks 同名分区保持原相对顺序（稳定）", () => {
  const a = { ...blk("narrative"), content: "一" };
  const b = { ...blk("narrative"), content: "二" };
  const out = orderBlocks([a, b]);
  assert.deepEqual(
    out.map((x) => x.content),
    ["一", "二"],
  );
});

test("parseStatusRows 切键值，容忍中文冒号", () => {
  const rows = parseStatusRows("地点: 茶馆\n时间：雨夜\n\n好感度: 55");
  assert.deepEqual(rows, [
    { key: "地点", value: "茶馆" },
    { key: "时间", value: "雨夜" },
    { key: "好感度", value: "55" },
  ]);
});

test("parseStatusRows 没有冒号的行不丢", () => {
  const rows = parseStatusRows("地点: 茶馆\n孤零零一行");
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], { key: "", value: "孤零零一行" });
});

test("parseStatusRows 空内容返回空数组", () => {
  assert.deepEqual(parseStatusRows(""), []);
  assert.deepEqual(parseStatusRows("   \n\n  "), []);
});

test("parseActionItems 去掉行首符号", () => {
  const items = parseActionItems("- 坐下\n* 道谢\n1. 说明来意\n2) 问杯子\n• 沉默");
  assert.deepEqual(items, ["坐下", "道谢", "说明来意", "问杯子", "沉默"]);
});

test("parseActionItems 保留没有符号的行", () => {
  assert.deepEqual(parseActionItems("直接走过去\n\n  \n离开"), ["直接走过去", "离开"]);
});

test("storyRenderPlan 没按契约走 → null（回落普通渲染）", () => {
  assert.equal(storyRenderPlan({ blocks: [], stray: "普通回复", conformed: false }), null);
});

test("storyRenderPlan 分区全空 → null", () => {
  const r = storyRenderPlan({ blocks: [blk("narrative", "  ")], stray: "", conformed: true });
  assert.equal(r, null);
});

test("storyRenderPlan 有内容 → 过滤空块并排序", () => {
  const plan = storyRenderPlan({
    blocks: [blk("actions", "走"), blk("status", "  "), blk("narrative", "正文")],
    stray: "",
    conformed: true,
  });
  assert.ok(plan);
  assert.deepEqual(
    plan?.map((b) => b.zone),
    ["narrative", "actions"],
  );
});

test("looksLikeZoneText 认得标签，不误判普通文本", () => {
  assert.equal(looksLikeZoneText("<narrative>x</narrative>"), true);
  assert.equal(looksLikeZoneText("前言 <status>a: b</status>"), true);
  assert.equal(looksLikeZoneText("就是普通的一句话，没有任何标签"), false);
  // HTML 的其它标签不该被当成分区
  assert.equal(looksLikeZoneText("<div>x</div>"), false);
});

test("stripZoneTags 保留内文与分段", () => {
  const out = stripZoneTags("<narrative>第一段</narrative><status>地点: 茶馆</status>");
  assert.ok(out.includes("第一段"));
  assert.ok(out.includes("地点: 茶馆"));
  assert.ok(!out.includes("<narrative>"));
  assert.ok(!out.includes("<status>"));
});

test("stripZoneTags 不动非分区的 HTML 标签", () => {
  const out = stripZoneTags("<narrative><b>粗</b>体</narrative>");
  assert.ok(out.includes("<b>粗</b>"));
  assert.ok(!out.includes("<narrative>"));
});

test("zoneIcon 已知给图标，未知给通用", () => {
  assert.equal(zoneIcon("status"), "📋");
  assert.equal(zoneIcon("thoughts"), "💭");
  assert.equal(zoneIcon("whatever"), "▪");
});
