import { expect, test } from "bun:test";
import { shareTitle, resultShareText, inviteShareData, roomUrl, inviteHint, inviteText } from "../src/shared/share";
import { qrMatrix } from "../src/client/qr";
import { injectMeta } from "../src/server/page";
import { createApp } from "../src/server/app";
import { openDb } from "../src/server/db";

test("分享标题与邀请数据", () => {
  expect(shareTitle("研发部")).toBe("研发部 · 饭骰");
  const d = inviteShareData("研发部", "https://x.y/r/abcd1234");
  expect(d).toEqual({ title: "研发部 · 饭骰", text: "今天吃什么？点进来一起 roll", url: "https://x.y/r/abcd1234" });
});

test("结果分享文本", () => {
  expect(resultShareText({ name: "老面馆", address: "文三路 1 号" }, "研发部", "https://x/r/a"))
    .toBe("今天吃：老面馆（文三路 1 号）——来自 研发部 的 roll 点 https://x/r/a");
  expect(resultShareText({ name: "老面馆", address: "" }, "研发部", "https://x/r/a"))
    .toBe("今天吃：老面馆（手动添加）——来自 研发部 的 roll 点 https://x/r/a");
});

const HTML = `<head><title>饭骰</title><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:description" content="d"></head>`;

test("injectMeta 替换标题并转义", () => {
  const out = injectMeta(HTML, "<b>\"A&B\"</b>");
  expect(out).toContain("<title>&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt; · 饭骰</title>");
  expect(out).toContain(`property="og:title" content="&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt; · 饭骰"`);
  expect(out).toContain(`name="description" content="今天吃什么？点进来一起 roll"`);
  expect(out).toContain(`property="og:description" content="今天吃什么？点进来一起 roll"`);
  expect(out).not.toContain("<b>");
});

test("injectMeta 无饭局名用默认标题", () => {
  expect(injectMeta(HTML, null)).toBe(HTML);
});

test("/r/:id 页面路由：存在、不存在", async () => {
  const db = openDb(":memory:");
  const app = createApp({ db, amap: { searchAround: async () => [] }, now: () => new Date(), rand: () => 0 });
  const { roomId } = await (await app.request("/api/rooms", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "<研发>", lat: 30.27, lng: 120.15 }) })).json() as any;
  const ok = await app.request(`/r/${roomId}`);
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toContain("text/html");
  const t = await ok.text();
  expect(t).toContain("<title>&lt;研发&gt; · 饭骰</title>");
  const miss = await app.request("/r/zzzzzzzz");
  expect(miss.status).toBe(200);
  expect(await miss.text()).toContain("<title>饭骰</title>");
});

test("饭局链接按所选饭局生成", () => {
  expect(roomUrl("https://lunch.example.com", "abcd1234")).toBe("https://lunch.example.com/r/abcd1234");
});

test("微信右上角转发提示只给当前饭局（菜单转发的是当前页面）", () => {
  expect(inviteHint({ inWeChat: true, isCurrent: true })).toContain("右上角");
  expect(inviteHint({ inWeChat: true, isCurrent: false })).not.toContain("右上角");
  expect(inviteHint({ inWeChat: false, isCurrent: true })).not.toContain("右上角");
});

test("二维码矩阵：方形，左上角是定位图案", () => {
  const m = qrMatrix("https://lunch.example.com/r/abcd1234");
  expect(m.length).toBeGreaterThanOrEqual(21);
  expect(m.every((row) => row.length === m.length)).toBe(true);
  expect(m[0]!.slice(0, 8)).toEqual([true, true, true, true, true, true, true, false]);
});

test("复制的邀请带说明，链接单独成行", () => {
  const t = inviteText("周五聚餐", "https://x.y/r/abcd1234");
  expect(t).toContain("饭骰");
  expect(t).toContain("周五聚餐");
  expect(t.split("\n").at(-1)).toBe("https://x.y/r/abcd1234"); // 紧贴中文时微信会把文字也认成链接
});

test("邀请写明定位，没有地名时不写", () => {
  const url = "https://x.y/r/abcd1234";
  expect(inviteText("周五聚餐", url, "西湖文化广场").split("\n")).toEqual(["【饭骰】周五聚餐", "定位：西湖文化广场附近", expect.stringContaining("点开链接"), url]);
  expect(inviteText("周五聚餐", url, null)).not.toContain("定位");
  expect(inviteShareData("研发部", url, "西湖文化广场").text).toBe("在西湖文化广场附近吃什么？点进来一起 roll");
  expect(injectMeta(HTML, "研发部", "", "/", "<广场>")).toContain(`property="og:description" content="在&lt;广场&gt;附近吃什么？点进来一起 roll"`);
});

test("饭局名里的占位符文字原样显示", () => {
  const html = HTML.replace("</head>", `<meta property="og:url" content="__ORIGIN____PATH__"></head>`);
  const out = injectMeta(html, "__ORIGIN__ __PATH__", "https://x.y", "/r/abcd1234");
  expect(out).toContain("<title>__ORIGIN__ __PATH__ · 饭骰</title>");
  expect(out).toContain(`property="og:url" content="https://x.y/r/abcd1234"`);
});

test("分享预览网址只在信任代理时读转发头，协议只认 http 和 https", async () => {
  const url = async (trustProxy: boolean, headers: Record<string, string>) => {
    const app = createApp({ db: openDb(":memory:"), amap: { searchAround: async () => [] }, now: () => new Date(), rand: () => 0, trustProxy });
    const html = await (await app.request("http://lunch.test/", { headers })).text();
    return html.match(/property="og:url" content="([^"]*)"/)![1];
  };
  const forged = { "X-Forwarded-Proto": "https, http", "X-Forwarded-Host": "evil.example, a.b" };
  expect(await url(false, forged)).toBe("http://lunch.test/");
  expect(await url(true, forged)).toBe("https://evil.example/");
  expect(await url(true, { "X-Forwarded-Proto": "javascript" })).toBe("http://lunch.test/");
});
