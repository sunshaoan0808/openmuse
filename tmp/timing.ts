/** 计时一轮「要干活」的聊天：工具调用、RUN_FINISHED 何时到。 */
const BASE = "http://10.7.0.6:8787";
const KEY = process.env.OPENMUSE_ACCESS_KEY ?? "";

const login = await fetch(`${BASE}/api/session`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ accessKey: KEY }),
});
const { token } = (await login.json()) as { token: string };

const tid = `timing-${Date.now()}`;
const body = JSON.stringify({
  threadId: tid,
  runId: `r-${tid}`,
  messages: [
    {
      id: "m1",
      role: "user",
      content: "帮我调研一下国内做 RISC-V 的几家厂商，整理成一份报告，做完告诉我。",
    },
  ],
  tools: [],
  context: [],
  state: {},
});

const t0 = Date.now();
const res = await fetch(`${BASE}/api/copilotkit/agent/default/run`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body,
});

const log: string[] = [];
let tools = 0;
let chars = 0;
let finished = false;
const reader = res.body?.getReader();
const dec = new TextDecoder();
let buffer = "";
while (reader) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += dec.decode(value, { stream: true });
  let idx: number;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line.startsWith("data: ")) continue;
    let d: Record<string, unknown>;
    try {
      d = JSON.parse(line.slice(6));
    } catch {
      continue;
    }
    const t = ((Date.now() - t0) / 1000).toFixed(1);
    const type = String(d.type);
    if (type === "TOOL_CALL_START") {
      tools += 1;
      log.push(`${t}s 工具#${tools} ${String(d.toolCallName ?? "?")}`);
    } else if (type === "TEXT_MESSAGE_CONTENT") {
      chars += String(d.delta ?? "").length;
    } else if (type === "RUN_FINISHED" || type === "RUN_ERROR") {
      finished = true;
      log.push(`${t}s ${type}${d.message ? " " + String(d.message).slice(0, 60) : ""}`);
    }
  }
  if (finished) break;
}

console.log(`  thread=${tid}`);
console.log(`  总耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s · 工具 ${tools} 次 · 正文 ${chars} 字 · RUN_FINISHED=${finished}`);
for (const line of log.slice(0, 24)) console.log(`    ${line}`);
