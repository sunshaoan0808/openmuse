/** 跑几轮任务，看 worker、超时、监控是否都正常。 */
const BASE = "http://10.7.0.6:8787";
const KEY = process.env.OPENMUSE_ACCESS_KEY ?? "";

const login = await fetch(`${BASE}/api/session`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ accessKey: KEY }),
});
const { token } = (await login.json()) as { token: string };
const auth = { authorization: `Bearer ${token}`, "content-type": "application/json" };

type Task = { id: string; status: string; title?: string; error?: string };

async function create(body: unknown): Promise<Task> {
  const r = await fetch(`${BASE}/api/agent/tasks`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 120)}`);
  return JSON.parse(text) as Task;
}

async function read(id: string): Promise<Task> {
  const r = await fetch(`${BASE}/api/agent/tasks/${id}`, { headers: auth });
  return (await r.json()) as Task;
}

const stamp = Date.now().toString().slice(-6);
const specs = [
  {
    label: "A 文件任务",
    body: {
      kind: "agent",
      title: `写文件测试 ${stamp}`,
      prompt: `在 workspace 里创建一个文件 task-test-${stamp}.txt，内容写 hello，然后用一句话告诉我文件路径。`,
    },
  },
  {
    label: "B 搜索任务",
    body: {
      kind: "agent",
      title: `搜索测试 ${stamp}`,
      prompt: "搜一下今天有什么 AI 相关的新闻，用三个要点总结，不要写文件。",
    },
  },
  {
    label: "C 监控任务",
    body: {
      kind: "monitor",
      title: `监控测试 ${stamp}`,
      prompt: "Watch https://example.com for change",
      input: { title: `监控测试 ${stamp}`, url: "https://example.com", condition: "change", intervalMinutes: 60 },
    },
  },
];

const created: { label: string; id: string; at: number }[] = [];
for (const spec of specs) {
  try {
    const t = await create(spec.body);
    created.push({ label: spec.label, id: t.id, at: Date.now() });
    console.log(`  创建 ${spec.label}: ${t.id.slice(0, 10)} status=${t.status}`);
  } catch (e) {
    console.log(`  创建 ${spec.label} 失败: ${String(e).slice(0, 120)}`);
  }
}

const deadline = Date.now() + 8 * 60_000;
const seen = new Map<string, string>();
for (;;) {
  let pending = 0;
  for (const item of created) {
    const t = await read(item.id);
    if (seen.get(item.id) !== t.status) {
      seen.set(item.id, t.status);
      const sec = ((Date.now() - item.at) / 1000).toFixed(0);
      console.log(`  [${sec}s] ${item.label} → ${t.status}${t.error ? " · " + String(t.error).slice(0, 70) : ""}`);
    }
    if (!["succeeded", "failed", "cancelled"].includes(t.status)) pending += 1;
  }
  if (!pending || Date.now() > deadline) break;
  await new Promise((r) => setTimeout(r, 5000));
}
console.log(`  结束，用时 ${((Date.now() - Math.min(...created.map((c) => c.at))) / 1000).toFixed(0)}s`);
