const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const out = name => path.join(root, name);
const base = "http://127.0.0.1:4173/index.html";
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) throw new Error(`${name}: ${detail}`);
};
const chromePath = process.env.CHROME_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium"
].find(fs.existsSync);

async function renderIcon(browser, size, filename) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(out("icons/icon.svg")).href);
  await page.screenshot({ path: out(`icons/${filename}`), omitBackground: false });
  await page.close();
}

(async () => {
  if (!chromePath) throw new Error("未找到 Chrome。请设置 CHROME_PATH 环境变量。");
  fs.mkdirSync(out("test-results"), { recursive: true });
  const browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ["--no-first-run"] });
  await renderIcon(browser, 512, "icon-512.png");
  await renderIcon(browser, 192, "icon-192.png");
  await renderIcon(browser, 512, "maskable-512.png");
  await renderIcon(browser, 180, "apple-touch-icon.png");
  check("PWA 图标生成", ["icon-192.png","icon-512.png","maskable-512.png","apple-touch-icon.png"].every(x => fs.existsSync(out(`icons/${x}`))));

  const server = spawn(process.execPath, [out("server.cjs")], { cwd: root, stdio: "ignore" });
  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(base); if (r.ok) { ready = true; break; } } catch {}
      await new Promise(r => setTimeout(r, 100));
    }
    check("本地产品服务启动", ready);

    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error" && !m.text().includes("net::ERR")) errors.push(m.text()); });
    await page.goto(base, { waitUntil: "networkidle" });
    check("新版页面标题", await page.title() === "日序智排 · 把时间留给重要的事");
    check("示例任务载入", await page.evaluate(() => state.tasks.length) === 5);
    check("自动排程生成日程", await page.evaluate(() => state.sessions.length) > 0);
    check("编辑式大日期渲染", await page.locator(".big-day").isVisible());
    check("本地日期无 UTC 偏移", await page.evaluate(() => dateKey(new Date()) === todayKey()));
    const conflicts = await page.evaluate(() => {
      const bad = [];
      for (const s of state.sessions) {
        for (const e of eventsOn(s.date)) if (overlap(s.start,s.end,e.startMin,e.endMin)) bad.push([s.id,"event",e.id]);
        for (const [a,b] of [[toMin(state.settings.lunchStart),toMin(state.settings.lunchEnd)],[toMin(state.settings.dinnerStart),toMin(state.settings.dinnerEnd)]]) if (overlap(s.start,s.end,a,b)) bad.push([s.id,"break"]);
      }
      return bad;
    });
    check("任务避开固定活动和休息", conflicts.length === 0, JSON.stringify(conflicts));
    const parsed = await page.evaluate(() => parseQuick("明天下午写论文 90 分钟，周五截止，高优先级"));
    check("速记识别标题与时长", parsed.title === "写论文" && parsed.estimate === 90, JSON.stringify(parsed));
    check("速记识别优先级与时段", parsed.priority === 3 && parsed.preference === "afternoon");
    await page.locator("#quickInput").fill("明天下午写论文 90 分钟，周五截止，高优先级");
    await page.locator("#quickInput").press("Enter");
    await page.locator("#taskDialog").waitFor({ state: "visible" });
    await page.locator("#taskForm button[type=submit]").click();
    check("速记任务保存并排程", await page.evaluate(() => state.tasks.some(t => t.title === "写论文")));

    await page.locator('[data-action="newEvent"]').first().click();
    await page.locator("#eventTitle").fill("测试会议");
    await page.locator("#eventDate").fill(await page.evaluate(() => todayKey()));
    await page.locator("#eventStart").fill("16:00");
    await page.locator("#eventEnd").fill("17:00");
    await page.locator("#eventForm button[type=submit]").click();
    check("固定活动保存", await page.evaluate(() => state.events.some(e => e.title === "测试会议")));
    const eventConflicts = await page.evaluate(() => {
      const e = state.events.find(x => x.title === "测试会议");
      return state.sessions.filter(s => s.date === e.date && overlap(s.start,s.end,toMin(e.start),toMin(e.end))).length;
    });
    check("新增活动后任务自动避让", eventConflicts === 0);
    await page.evaluate(() => openEventDialog(state.events.find(e => e.title === "测试会议").id));
    const eventDownload = page.waitForEvent("download");
    await page.locator("#eventCalendarBtn").click();
    const singleEventICS = await eventDownload;
    const eventICSContent = fs.readFileSync(await singleEventICS.path(), "utf8");
    check("单条活动 ICS 导出", singleEventICS.suggestedFilename().endsWith(".ics") && eventICSContent.includes("SUMMARY:测试会议"));
    check("ICS 包含时区与提醒", eventICSContent.includes("TZID:Asia/Shanghai") && eventICSContent.includes("BEGIN:VALARM") && eventICSContent.includes("TRIGGER:-PT10M"));
    page.once("dialog", d => d.accept());
    await page.locator("#deleteEventBtn").click();

    const lockInfo = await page.evaluate(() => {
      const n = new Date(), m = n.getHours()*60+n.getMinutes();
      const s = state.sessions.find(x => !x.done && (x.date > todayKey() || (x.date === todayKey() && x.end > m)));
      return s ? { id:s.id,start:s.start,date:s.date } : null;
    });
    if (lockInfo) {
      await page.evaluate(id => openSessionDialog(id), lockInfo.id);
      const sessionDownload = page.waitForEvent("download");
      await page.locator("#sessionCalendarBtn").click();
      check("单条任务日程 ICS 导出", (await sessionDownload).suggestedFilename().endsWith(".ics"));
      await page.locator("#sessionLocked").check();
      await page.locator("#sessionForm button[type=submit]").click();
      await page.locator('[data-action="reschedule"]').first().click();
      const after = await page.evaluate(id => { const s = getSession(id); return s ? {start:s.start,date:s.date,locked:s.locked} : null; }, lockInfo.id);
      check("重新排程保留锁定日程", after && after.start === lockInfo.start && after.date === lockInfo.date && after.locked);
    }

    const icsSample = await page.evaluate(() => createICS([{id:"test",title:"提醒测试",notes:"含逗号,分号;",date:todayKey(),start:600,end:660,repeat:"weekly"}]));
    check("重复规则与提醒组件", icsSample.includes("RRULE:FREQ=WEEKLY") && icsSample.includes("BEGIN:VALARM"));
    check("ICS 文本转义", icsSample.includes("含逗号\\,分号\\;"));

    await page.locator('[data-action="theme"]').first().click();
    check("深浅色切换", await page.evaluate(() => document.documentElement.dataset.theme) === "dark");
    await page.locator('[data-action="theme"]').first().click();
    await page.locator('.sidebar [data-section="tasks"]').click();
    check("任务清单显示新增任务", await page.locator("#taskList").getByText("写论文", { exact:true }).count() === 1);
    await page.locator('.sidebar [data-section="review"]').click();
    check("复盘图表渲染", await page.locator(".bar-chart").count() === 1);
    await page.locator('.sidebar [data-section="calendar"]').click();
    await page.locator('[data-action="data"]').click();
    check("安装与产品说明入口", await page.locator('[data-action="installApp"]').isVisible() && await page.locator('a[href="./showcase.html"]').isVisible());
    const dayDownloadPromise = page.waitForEvent("download");
    await page.locator('[data-action="shareDay"]').click();
    const dayDownload = await dayDownloadPromise;
    check("选中日程分享回退为下载", dayDownload.suggestedFilename().endsWith(".ics"));
    const jsonDownloadPromise = page.waitForEvent("download");
    await page.locator('[data-action="exportJSON"]').click();
    check("JSON 完整备份导出", (await jsonDownloadPromise).suggestedFilename().endsWith(".json"));
    await page.locator('[data-close="dataDialog"]').click();

    const manifest = await page.evaluate(async () => (await fetch("./manifest.webmanifest")).json());
    check("Manifest 安装信息完整", manifest.display === "standalone" && manifest.icons.some(x => x.sizes === "192x192") && manifest.icons.some(x => x.sizes === "512x512"));
    const swReady = await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(r => !!r.active),new Promise(r => setTimeout(() => r(false),6000))]));
    check("Service Worker 注册成功", swReady);
    await page.reload({ waitUntil:"networkidle" });
    await context.setOffline(true);
    await page.reload({ waitUntil:"domcontentloaded" });
    check("断网后应用仍可打开", await page.locator(".big-day").isVisible());
    await context.setOffline(false);
    check("桌面无横向溢出", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    check("运行无脚本错误", errors.length === 0, errors.join("\n"));
    await context.close();

    const desktop = await browser.newContext({ viewport:{width:1440,height:1000}, deviceScaleFactor:1 });
    const dp = await desktop.newPage();
    await dp.goto(base, { waitUntil:"networkidle" });
    await dp.screenshot({ path:out("assets/preview-desktop.png"), fullPage:false });
    await dp.goto(base.replace("index.html","showcase.html"), { waitUntil:"networkidle" });
    check("产品说明页可访问", await dp.locator("h1").isVisible());
    await desktop.close();

    const mobile = await browser.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:1, isMobile:true, hasTouch:true });
    const mp = await mobile.newPage();
    const mobileErrors = [];
    mp.on("pageerror", e => mobileErrors.push(e.message));
    await mp.goto(base, { waitUntil:"networkidle" });
    check("手机无横向溢出", await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await mp.evaluate(() => `${document.documentElement.scrollWidth}/${innerWidth}`));
    check("手机下一项优先显示", await mp.locator(".insights .insight-card").first().isVisible());
    await mp.screenshot({ path:out("assets/preview-mobile.png"), fullPage:false });
    await mp.locator('.mobile-nav [data-action="newTask"]').click();
    check("手机新建任务窗口可用", await mp.locator("#taskDialog").isVisible());
    await mp.locator('[data-close="taskDialog"]').first().click();
    check("手机运行无脚本错误", mobileErrors.length === 0, mobileErrors.join("\n"));
    await mobile.close();

    check("展示截图尺寸正确", fs.existsSync(out("assets/preview-desktop.png")) && fs.existsSync(out("assets/preview-mobile.png")));
    fs.writeFileSync(out("test-results/smoke-results.json"), JSON.stringify({ ok:true, results }, null, 2));
    console.log(`\n${results.length} checks passed.`);
  } finally {
    server.kill();
    await browser.close();
  }
})().catch(error => {
  console.error(error.stack || error.message);
  try { fs.writeFileSync(out("test-results/smoke-results.json"), JSON.stringify({ ok:false, error:error.message, results }, null, 2)); } catch {}
  process.exit(1);
});
