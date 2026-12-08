const BASE = "http://10.7.0.6:8787";
const KEY = process.env.OPENMUSE_ACCESS_KEY ?? "";
const r = await fetch(`${BASE}/api/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessKey: KEY }) });
const { token } = (await r.json()) as { token: string };
const tid = `force-deleg-${Date.now()}`;
const res = await fetch(`${BASE}/api/copilotkit/agent/default/run`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body: JSON.stringify({ threadId: tid, runId: "r1", messages: [{ id: "m1", role: "user",
    content: "用 delegate_task 把这个活儿交给后台：调研国内做 RISC-V 的三家厂商，各自优势，整理成报告。不要自己查，直接委派。" }],
    tools: [], context: [], state: {} }),
});
const body = await res.text();
const calls: string[] = []; let out = "";
for (const line of body.split("\n")) {
  if (!line.startsWith("data: ")) continue;
  try { const d = JSON.parse(line.slice(6));
    if (d.type === "TOOL_CALL_START") calls.push(d.toolCallName ?? "?");
    if (d.type === "TEXT_MESSAGE_CONTENT") out += d.delta ?? "";
  } catch {}
}
console.log(`  工具: [${calls.join(", ")}]`);
console.log(`  回复: ${out.slice(0, 160).replace(/\n/g, " ")}`);
console.log(`  thread: ${tid}`);
