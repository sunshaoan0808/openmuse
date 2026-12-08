/**
 * 给 Web 版首页拍张截图（浏览器 worker 只允许公网地址，localhost 只能自己起）。
 * 用法: node tmp/shot.mjs <url> <out.png> [宽] [高]
 */
import { chromium } from "/home/ubuntu/openmuse/node_modules/.pnpm/playwright@1.62.1/node_modules/playwright/index.mjs";

const [url = "http://127.0.0.1:8081", out = "/tmp/home.png", w = "390", h = "844"] =
  process.argv.slice(2);

const browser = await chromium.launch({
  executablePath: "/home/ubuntu/.cache/ms-playwright/chromium-1234/chrome-linux/chrome",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 2 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
await page.waitForTimeout(9_000);
const text = (await page.locator("body").innerText().catch(() => "")).slice(0, 1500);
await page.screenshot({ path: out, fullPage: false });
console.log(JSON.stringify({ out, title: await page.title(), text }, null, 1));
await browser.close();
