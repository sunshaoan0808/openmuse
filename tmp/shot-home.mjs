/**
 * 拍 Web 版首页：先走一遍连接表单（服务器地址 + 访问密钥），再截首页。
 * 密钥从 .env 读，不打印。
 * 用法: node tmp/shot-home.mjs <out.png> [宽] [高]
 */
import { readFileSync } from "node:fs";
import { chromium } from "/home/ubuntu/openmuse/node_modules/.pnpm/playwright@1.62.1/node_modules/playwright/index.mjs";

const [out = "/tmp/home.png", w = "390", h = "844"] = process.argv.slice(2);

const env = Object.fromEntries(
  readFileSync("/home/ubuntu/openmuse/.env", "utf8")
    .split("\n")
    .filter((line) => line.includes("=") && !line.trim().startsWith("#"))
    .map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at), line.slice(at + 1).replace(/^["']|["']$/g, "")];
    }),
);
const key = env.OPENMUSE_ACCESS_KEY ?? "";
const api = process.env.APP_API ?? "http://10.7.0.6:8787";

const browser = await chromium.launch({
  executablePath: "/home/ubuntu/.cache/ms-playwright/chromium-1234/chrome-linux/chrome",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: Number(w), height: Number(h) },
  deviceScaleFactor: 2,
});
await page.goto("http://127.0.0.1:8081", { waitUntil: "domcontentloaded", timeout: 60_000 });
await page.waitForTimeout(6_000);

const loginVisible = await page.getByText("打开工作区").isVisible().catch(() => false);
if (loginVisible) {
  const inputs = page.locator("input");
  const count = await inputs.count();
  if (count >= 1) await inputs.nth(0).fill(api);
  if (count >= 2) await inputs.nth(1).fill(key);
  await page.getByText("打开工作区").click();
  await page.waitForTimeout(10_000);
  await page.mouse.move(195, 400);
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(1200); // scrollToTop
}

const text = (await page.locator("body").innerText().catch(() => "")).slice(0, 1200);
await page.screenshot({ path: out });
console.log(JSON.stringify({ out, login: loginVisible, text }, null, 1));
await browser.close();
