/**
 * 把真实请求体截下来，拆开看体积构成：系统提示 / 工具 schema / 消息。
 * 只为了回答「为什么首字慢」，不写入任何状态。
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";

const APP = 8811, FAKE = 8812;
const captured: string[] = [];

const fake = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    captured.push(body);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      id: "x", object: "chat.completion", created: 1, model: "m",
      choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }));
  });
});
await new Promise<void>((r) => fake.listen(FAKE, "127.0.0.1", () => r()));

let childLog = '';
const child = spawn("node_modules/.bin/tsx", ["apps/server/src/index.ts"], {
  env: { ...process.env, PORT: String(APP), HOST: "127.0.0.1", OPENMUSE_ACCESS_KEY: "measure-key-0123456789abcdef",
    AGENT_ENGINE: "mastra", OPENAI_BASE_URL: `http://127.0.0.1:${FAKE}/v1`, OPENAI_API_KEY: "sk-fake", MODEL: "m" },
  stdio: ["ignore", "pipe", "pipe"],
});

child.stdout.on("data", (b) => (childLog += b.toString()));
child.stderr.on("data", (b) => (childLog += b.toString()));
try {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`http://127.0.0.1:${APP}/api/health`); if (r.status < 500) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  const login = await fetch(`http://127.0.0.1:${APP}/api/session`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessKey: "measure-key-0123456789abcdef" }),
  });
  const { token } = (await login.json()) as { token: string };
  const H = { "content-type": "application/json", authorization: `Bearer ${token}` };

  const tid = "measure-0000-0000-0000-000000000001";
  const patched = await fetch(`http://127.0.0.1:${APP}/api/threads/${tid}`, {
    method: "PATCH", headers: H,
    body: JSON.stringify({ storyMode: false }),
  });
  console.log("  --- 子进程日志（末 8 行）---");
  console.log(childLog.split("\n").slice(-8).join("\n"));
  console.log("  PATCH 回读:", (await patched.text()).slice(0, 160));
  await fetch(`http://127.0.0.1:${APP}/api/copilotkit/agent/default/run`, {
    method: "POST", headers: H,
    body: JSON.stringify({ threadId: tid, runId: "r", messages: [{ id: "m1", role: "user", content: "测试" }],
      tools: [], context: [], state: {} }),
  }).catch(() => {});

  const until = Date.now() + 20000;
  while (!captured.length && Date.now() < until) await new Promise((r) => setTimeout(r, 200));

  if (!captured.length) { console.log("  没抓到请求"); }
  else {
    const body = JSON.parse(captured[0]) as {
      messages?: { role: string; content: unknown }[];
      tools?: unknown[];
    };
    const size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v) ?? "").length;
    const sys = (body.messages ?? []).filter((m) => m.role === "system");
    const rest = (body.messages ?? []).filter((m) => m.role !== "system");
    const kb = (n: number) => (n / 1024).toFixed(1) + "KB";
    console.log(`  请求体总计: ${kb(captured[0].length)}`);
    console.log(`    系统提示: ${kb(sys.reduce((a, m) => a + size(m.content), 0))}（${sys.length} 条）`);
    console.log(`    工具 schema: ${kb(size(body.tools))}（${(body.tools ?? []).length} 个）`);
    console.log(`    对话消息: ${kb(size(rest))}（${rest.length} 条）`);
    const sysText = sys.map((m) => String(m.content)).join("\n");
    console.log(`  系统提示里「工具」出现 ${(sysText.match(/工具/g) || []).length} 次`);
    const names = (body.tools ?? []).map((t) => (t as { function?: { name?: string } }).function?.name ?? "?");
    console.log(`  工具名: ${names.join(", ")}`);
  }
} finally {
  child.kill("SIGKILL"); fake.close();
}
process.exit(0);
