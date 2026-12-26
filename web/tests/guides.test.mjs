import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {topics, writeGuides} from "../guides.mjs";

test("only published, nonempty guides enter the sitemap and game names stay text",async t => {
  const root = await mkdtemp(join(tmpdir(),"bbgs-guides-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const home = "https://example.org/";
  const title = 'A & B </script><script>alert("x")</script>';
  const rows = Array.from({length:24},(_,i)=>({id:i+1,name:title}));
  const index = {page:({q})=>({rows,count:q==="rp2 60m !x"?100:0,unknown:7})};
  await writeGuides(root,home,index,{indexDate:"2026-01-01"},"");
  const read = path=>readFile(join(root,path),"utf8");
  const xml = await read("sitemap.xml");
  assert.deepEqual([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(x=>x[1]),
    [home,home+"guides/",home+"guides/two-under-60/"]);
  const html = await read("guides/two-under-60/index.html");
  assert.doesNotMatch(html,/<script>/i);
  assert.match(html,/100 款匹配 · 7 款资料不足/);
  assert.match(html,/href="\/#q=rp2\+60m\+%21x"/);
  assert.equal(html.match(/<li>/g).length,20);
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(data.mainEntity.numberOfItems,20);
  assert.equal(data.mainEntity.itemListElement[0].name,title);
  assert.equal(new Set(topics.map(t=>t[0])).size,topics.length);
});
