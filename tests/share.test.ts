import { expect, test } from "bun:test";
import { shareTitle, SHARE_DESC, resultShareText, inviteShareData, roomUrl, inviteHint } from "../src/shared/share";
import { qrSvg } from "../src/client/qr";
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

test("二维码输出 svg", () => {
  const s = qrSvg("https://lunch.example.com/r/abcd1234");
  expect(s).toContain("<svg");
  expect(s).toContain("</svg>");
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

test("二维码四周留足 4 格静区", () => {
  const s = qrSvg("https://lunch.example.com/r/abcd1234");
  const size = Number(s.match(/viewBox="0 0 (\d+) /)![1]);
  const first = s.match(/M(\d+) (\d+)h1/)!;
  expect(Number(first[1])).toBeGreaterThanOrEqual(4);
  expect(Number(first[2])).toBe(4);
  expect(size).toBeGreaterThanOrEqual(21 + 8);
});

test("饭局链接按所选饭局生成", () => {
  expect(roomUrl("https://lunch.example.com", "abcd1234")).toBe("https://lunch.example.com/r/abcd1234");
});

test("微信右上角转发提示只给当前饭局（菜单转发的是当前页面）", () => {
  expect(inviteHint({ inWeChat: true, isCurrent: true })).toContain("右上角");
  expect(inviteHint({ inWeChat: true, isCurrent: false })).not.toContain("右上角");
  expect(inviteHint({ inWeChat: false, isCurrent: true })).not.toContain("右上角");
});
