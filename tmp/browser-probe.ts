import { chromium } from "patchright";
try {
  const b = await chromium.launch({
    headless: false,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage();
  await p.goto("https://example.com", { timeout: 20000 });
  console.log("  ✓ 启动成功，标题:", await p.title());
  await b.close();
} catch (e) {
  console.log("  ✗ 启动失败:", (e as Error).message.split("\n").slice(0, 6).join(" | "));
}
