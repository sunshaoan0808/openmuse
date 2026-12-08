import { readFileSync } from "node:fs";
import { foldActivity, stepsOfCurrentRun } from "/home/ubuntu/openmuse/packages/domain/src/activity.ts";

const messages = JSON.parse(readFileSync("/tmp/xian.json", "utf8")) as unknown[];
const steps = stepsOfCurrentRun(messages as never);
const activity = foldActivity({ steps, running: false });
const done = activity.tasks.filter((task) => task.isDone).length;
const failed = activity.tasks.length - done;
console.log("  步骤:", steps.map((s) => `${s.name}${s.ok === false ? "✗" : "✓"}`).join(" · "));
console.log(`  卡片标题: ${failed > 0 ? "这次没全成" : "这次做完了"}`);
console.log(`  计数: ${activity.tasks.length} 个任务 · 完成 ${done}${failed ? ` · ${failed} 个没跑成` : ""}`);
