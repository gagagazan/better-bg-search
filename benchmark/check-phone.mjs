// Exercise the on-device test page itself in a clean browser, without
// disabling the HTTP cache via request interception.
import assert from "node:assert/strict";
import {phoneServer} from "./phone.mjs";
import {uiBrowser} from "./ui-browser.mjs";

const browser = await uiBrowser();
const server = await phoneServer();
try {
  const base = "http://127.0.0.1:" + server.address().port + "/";
  const issues = [], requests = [];
  server.on("request",req => requests.push(req.url));
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.on("pageerror",error=>issues.push(error.message));
  page.on("request",req=>{
    if (new URL(req.url()).origin!==new URL(base).origin || req.method()!=="GET")
      issues.push(req.method()+" "+req.url());
  });
  await page.goto(base);
  await page.tap("#quick");
  await page.waitForSelector("#result:not([hidden]), #error:not(:empty)",{timeout:60000});
  assert.equal(await page.textContent("#error"),"");
  const report = JSON.parse(await page.inputValue("textarea"));
  assert.deepEqual(issues,[]);
  assert.equal(report.pages.length,8);
  assert.equal(report.input.length,6);
  const prefix = url => url.split("/")[1];
  const pages = requests.filter(s=>s.endsWith("/index.html")).map(prefix);
  assert.equal(new Set(pages).size,4);
  for (const key of new Set(pages)) {
    // Even a browser that doesn't cache between navigations must never
    // download the initial index or dictionary twice in a single visit.
    const index = "/" + key + "/index.html";
    const first = requests.slice(requests.indexOf(index),requests.lastIndexOf(index));
    for (const part of ["top","top-tail","terms"])
      assert.equal(first.filter(url => url.startsWith("/"+key+"/data/"+part+".")).length,1,part);
    // url-map is an optional low-priority sidecar outside phone.html's measured index files.
    const count = requests.filter(url => url.startsWith("/"+key+"/data/") &&
      !url.startsWith("/"+key+"/data/url-map.")).length;
    if (report.verifiedCache) assert.equal(count,report.pages[0].files);
    assert.equal(pages.filter(p=>p===key).length,2);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log("两组共 8 次导航、6 次输入核对通过。缓存命中可验证",report.verifiedCache);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
