/**
 * 针对真实 Go 服务和生产 Next 进程的公开渲染与访问边界测试。
 */
import assert from "node:assert/strict";
import { test } from "node:test";

const web = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000";
const go = process.env.GO_API_INTERNAL_URL;
const origin = process.env.SITE_ORIGIN;
assert.ok(go && origin, "业务路由测试需要 GO_API_INTERNAL_URL 和 SITE_ORIGIN，且生产站点已使用相同配置启动");

/**
 * 请求官网地址，保留跳转响应。
 * @param {string} path 官网路径。
 * @param {RequestInit} options 可选的请求参数。
 * @returns {Promise<Response>} 官网响应。
 */
function website(path, options) {
  return fetch(new URL(path, web), { redirect: "manual", signal: AbortSignal.timeout(15000), ...options });
}

/**
 * 从 Go 读取公开业务数据作校验依据。
 * @param {string} path 以斜杠开头的公开接口相对路径。
 * @returns {Promise<unknown>} 真实已发布数据。
 */
async function publicData(path) {
  const response = await fetch(new URL(`/api/v1/public${path}`, go), { signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200, path);
  return (await response.json()).data;
}

test("根地址按 Go 默认语言跳转，页面按启用语言输出已发布品牌", async () => {
  const { defaultLocale, languages } = await publicData("/languages");
  assert.ok(languages.length >= 3);
  const root = await website("/?ref=route-test");
  assert.equal(root.status, 307);
  assert.equal(new URL(root.headers.get("location"), web).pathname, `/${defaultLocale}`);
  assert.equal(new URL(root.headers.get("location"), web).search, "?ref=route-test");

  for (const language of languages) {
    const { code, direction } = language;
    const site = await publicData(`/site?${new URLSearchParams({ locale: code })}`);
    const home = await website(`/${code}`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.ok(html.includes(`lang="${code}" dir="${direction}"`));
    assert.ok(html.includes(site.brand.title));
    assert.doesNotMatch(home.headers.get("link") ?? "", /hreflang/i);
  }
});

test("详情使用稳定 ID、发布正文和准确的多语言元信息", async () => {
  const { defaultLocale } = await publicData("/languages");
  const news = await publicData(`/content/article?${new URLSearchParams({ locale: defaultLocale })}`);
  assert.ok(news.items.length > 0, "需初始化虚构业务示例");
  const data = news.items[0];
  const url = `/${defaultLocale}/news/${data.id}`;
  const response = await website(`${url}?ref=route-test`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes(data.payload.title));
  const date = data.payload.fields?.publishedDate || data.publishedAt?.slice(0, 10);
  if (date) {
    const label = new Intl.DateTimeFormat(defaultLocale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
    assert.ok(html.includes(`dateTime="${date}">${label}</time>`));
  }
  assert.ok(html.includes(`<link rel="canonical" href="${new URL(url, origin).href}"`));
  const alternatives = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/gi)];
  const byLanguage = new Map(alternatives.map(([, locale, href]) => [locale, href]));
  for (const locale of data.availableLocales) {
    assert.equal(byLanguage.get(locale), new URL(`/${locale}/news/${data.id}`, origin).href);
  }
  assert.equal((await website(`/${defaultLocale}/news/unknown-content-id`)).status, 404);
  assert.equal((await website(`/${defaultLocale}/news/detail`)).status, 404);
  assert.equal((await website("/invalid-language/news")).status, 404);
});

test("爬虫只收到公开清单，匿名预览不会返回草稿正文", async () => {
  const { defaultLocale } = await publicData("/languages");
  const { entries } = await publicData("/sitemap");
  const xml = await website("/sitemap.xml");
  assert.equal(xml.status, 200);
  assert.match(xml.headers.get("content-type") ?? "", /application\/xml/);
  const text = await xml.text();
  for (const { path } of entries) assert.ok(text.includes(`<loc>${new URL(path, origin).href}</loc>`), path);
  assert.doesNotMatch(text, /\/preview\//);
  assert.doesNotMatch(text, /\/detail<\/loc>/);
  const robots = await website("/robots.txt");
  assert.ok((await robots.text()).includes(`Sitemap: ${origin}/sitemap.xml`));
  for (const version of ["revision=1", "publication=unknown-publication"]) {
    const preview = await website(`/preview/unknown-content/${defaultLocale}?${version}`);
    assert.equal(preview.status, 401);
    assert.equal(preview.headers.get("x-robots-tag"), "noindex");
    assert.equal(preview.headers.get("cache-control"), "no-store");
  }
});

test("招聘列表提供当前页在招岗位的必选登记入口", async () => {
  const { defaultLocale } = await publicData("/languages");
  const jobs = await publicData(`/content/job?${new URLSearchParams({ locale: defaultLocale })}`);
  assert.ok(jobs.items.length > 0, "需初始化在招示例岗位");
  const response = await website(`/${defaultLocale}/careers`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<select[^>]+name="relatedId"[^>]+required/);
  for (const { id } of jobs.items) assert.ok(html.includes(`<option value="${id}">`), id);
});
