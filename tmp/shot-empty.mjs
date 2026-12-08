/** 打开会话抽屉，新建一个空会话，截空状态。 */
import { readFileSync } from "node:fs";
import { chromium } from "/home/ubuntu/openmuse/node_modules/.pnpm/playwright@1.62.1/node_modules/playwright/index.mjs";

const out = process.argv[2] ?? "/tmp/empty.png";
const env = Object.fromEntries(
  readFileSync("/home/ubuntu/openmuse/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, "")];
    }),
);

const browser = await chromium.launch({
  executablePath: "/home/ubuntu/.cache/ms-playwright/chromium-1234/chrome-linux/chrome",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.goto("http://127.0.0.1:8081", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(6000);

if (await page.getByText("打开工作区").isVisible().catch(() => false)) {
  const inputs = page.locator("input");
  if ((await inputs.count()) >= 1) await inputs.nth(0).fill("http://10.7.0.6:8787");
  if ((await inputs.count()) >= 2) await inputs.nth(1).fill(env.OPENMUSE_ACCESS_KEY ?? "");
  await page.getByText("打开工作区").click();
  await page.waitForTimeout(9000);
}

// 先滚到顶，否则顶栏折叠后菜单在视口外
await page.mouse.move(195, 400);
for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, -3000);
await page.waitForTimeout(1200);

// 打开会话抽屉
const menu = page.getByLabel("打开会话与菜单");
await menu.click({ force: true }).catch(() => {});
await page.waitForTimeout(1500);
const sheetText = (await page.locator("body").innerText()).slice(0, 800);

// 找新建入口
for (const label of ["新会话", "新建", "开始新对话", "新对话"]) {
  const btn = page.getByText(label, { exact: false }).first();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(2500);
    break;
  }
}
await page.screenshot({ path: out });
console.log(JSON.stringify({ out, sheetText }, null, 1));
await browser.close();
