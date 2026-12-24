import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 860 } });
  p.setDefaultTimeout(9000);
  p.on("pageerror", (e) => console.error(e.message.slice(0, 300)));
  const shot = async (name: string) => {
    await p.evaluate(() => document.fonts.ready);
    console.log(
      name,
      await p.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
        document.body.innerText.slice(0, 70),
      ]),
    );
    await p.screenshot({ path: ".local/" + name + ".png" });
  };
  await p.goto("http://127.0.0.1:3212");
  const enter = p.getByRole("button", { name: "예시 데이터로 둘러보기" });
  await enter.waitFor();
  await shot("login");
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("loginPhone");
  await enter.click();
  await p.getByText("읽기 기록하기").waitFor();
  await shot("homePhone");
  await p.setViewportSize({ width: 1366, height: 860 });
  await shot("home");
  await p.getByText("읽기 기록하기").click();
  await p.getByText("장별 읽기표", { exact: true }).waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("readingPhone");
} finally {
  await browser.close();
}
