/**
 * 任务意图触发实验：三条「这是活儿」的指令，看模型调不调 delegate_task。
 * 只读不改库，使用独立会话 id。
 */
const BASE = "http://10.7.0.6:8787";
const KEY = process.env.OPENMUSE_ACCESS_KEY ?? "";

type Msg = { id: string; role: string; content: string };

const STAMP = Date.now();
const PROMPTS = [
  {
    id: "lat-search",
    text: "查一下最近 RISC-V 有哪些新消息，简单说两条就行。",
  },
  {
    id: "exp-task-2",
    text: "帮我盯着 https://example.com ，每小时看一次有没有变化，有变化就告诉我。",
  },
  {
    id: "exp-task-3",
    text: "把今天的 AI 新闻整理成一份 MD 文件放到 Files 里。",
  },
];

async function login(): Promise<string> {
  const r = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accessKey: KEY }),
  });
  const j = (await r.json()) as { token?: string };
  if (!j.token) throw new Error(`登录失败 ${r.status}`);
  return j.token;
}

async function run(token: string, threadId: string, text: string) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/api/copilotkit/agent/default/run`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      threadId,
      runId: `run-${threadId}`,
      messages: [{ id: "m1", role: "user", content: text }] as Msg[],
      tools: [],
      context: [],
      state: {},
    }),
  });
  const body = await r.text();
  const calls: string[] = [];
  let out = "";
  for (const line of body.split("\n")) {
    if (!line.startsWith("data: ")) continue;
    try {
      const d = JSON.parse(line.slice(6));
      if (d.type === "TOOL_CALL_START") calls.push(d.toolCallName ?? d.name ?? "?");
      if (d.type === "TEXT_MESSAGE_CONTENT") out += d.delta ?? "";
    } catch {
      /* 忽略非 JSON 行 */
    }
  }
  return { calls, chars: out.length, ms: Date.now() - t0, head: out.slice(0, 60).replace(/\n/g, " ") };
}

const token = await login();
for (const p of PROMPTS.slice(0, 1)) {
  const res = await run(token, `${p.id}-${STAMP}`, p.text);
  console.log(
    `  ${p.id}  ${(res.ms / 1000).toFixed(1)}s  ${res.chars}字  工具=[${res.calls.join(", ") || "无"}]`,
  );
  console.log(`    开头: ${res.head}`);
}
