// Check the built HTML with scripting disabled, then follow the same searches
// in the shipped app. Serve only the existing local production build.
import assert from "node:assert/strict";
import {serve} from "../web/serve.mjs";
import {topics} from "../web/guides.mjs";
import {uiBrowser} from "./ui-browser.mjs";

const server = await serve("dist");
const base = "http://127.0.0.1:"+server.address().port;
const browser = await uiBrowser();
try {
  const xml = await (await fetch(base+"/sitemap.xml")).text();
  const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(x=>x[1]);
  const home = urls[0];
  assert.deepEqual(urls,[home,home+"guides/",...topics.map(([slug])=>home+"guides/"+slug+"/")]);
  const page = await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:760}});
  const app = await browser.newPage({viewport:{width:390,height:844}});
  const errors = [];
  app.on("pageerror",err=>errors.push(err.message));
  for (const tab of [page,app])
    await tab.route(url=>url.origin!==base,route=>route.abort());
  for (const url of urls) {
    const path = new URL(url).pathname;
    assert.equal((await page.goto(base+path)).status(),200);
    assert.equal(await page.getAttribute("link[rel=canonical]","href"),url);
    const data = JSON.parse(await page.textContent('script[type="application/ld+json"]'));
    assert.equal(data.url,url);
    if (path==="/") {
      assert.equal(await page.locator('footer a[href="/guides/"]').count(),1);
      continue;
    }
    assert.equal(await page.locator("script:not([type='application/ld+json'])").count(),0);
    assert.equal(await page.locator("h1").count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path);
    const links = await page.locator("nav a").evaluateAll(nodes=>nodes.map(a=>a.pathname));
    assert.deepEqual(links,urls.slice(2).map(u=>new URL(u).pathname).filter(p=>p!==path));
    if (path==="/guides/") continue;
    const ids = await page.locator("ol .rank").evaluateAll(nodes=>nodes.map(a=>a.pathname.split("/").pop()));
    assert.equal(ids.length,20);
    assert.deepEqual(data.mainEntity.itemListElement.map(x=>x.url.split("/").pop()),ids);
    const target = await page.getAttribute(".action","href");
    const q = new URLSearchParams(target.split("#")[1]).get("q");
    assert.equal(q,await page.textContent("main p code"));
    await app.goto(base+target);
    await app.waitForFunction(q=>document.querySelector("#query")?.value===q &&
      document.documentElement.dataset.index==="full" && document.querySelector("#results").ariaBusy==="false" &&
      document.querySelector("#results").dataset.unknown!=null,q);
    const count = await app.innerText("#count b");
    const unknown = Number(await app.getAttribute("#results","data-unknown")).toLocaleString("en-US");
    assert.ok((await page.innerText("main")).includes(count+" 款匹配 · "+unknown+" 款资料不足"),path);
    assert.deepEqual(await app.locator("#results .record").evaluateAll(nodes=>nodes.slice(0,20).map(n=>n.dataset.id)),ids);
    console.log(path,q,count,unknown);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
