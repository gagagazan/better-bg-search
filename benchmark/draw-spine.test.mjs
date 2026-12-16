import assert from "node:assert/strict";
import test from "node:test";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";

// Exercise the actual generated module, including its private cover cache.
// Synthetic covers let the test check both ends of a spine without depending
// on a particular edition or contacting an image host.
test("paper spines follow the cover gradient across loads and retain their fallback",async t=>{
  const server=await serve("dist");
  t.after(()=>server.close());
  const host="http://127.0.0.1:"+server.address().port+"/";
  const browser=await uiBrowser();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const external=[];
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480">'+
    '<path fill="#00d6ff" d="M0 0h360v240H0z"/><path fill="#00ef22" d="M0 240h360v240H0z"/></svg>';
  await page.route("**/*",r=>{
    const url=r.request().url();
    if(url===host)return r.fulfill({contentType:"text/html",body:'<div id="results"></div>'});
    if(url.startsWith(host))return r.continue();
    external.push(url);
    return r.fulfill({contentType:"image/svg+xml",body:svg});
  });
  const index=await (await page.request.get(host)).text();
  const assets=index.match(/assets\/[a-f0-9]{16}\//)[0];
  await page.goto(host);
  const result=await page.evaluate(async ({assets,svg})=>{
    const {prepare,makeBox,releaseCover,watchCovers}=await import("./"+assets+"draw-box.js");
    const rows=[1,2,3,4,5].map(i=>({id:9000000+i,name:"test "+i}));
    const list=document.querySelector("#results");
    async function attach(i,src) {
      const card=document.createElement("div");
      card.dataset.id=rows[i].id;card.innerHTML='<div class="cover"><img class="sharp"></div>';
      list.append(card);
      const img=card.querySelector("img");
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=src});
    }
    const sample=canvas=>{
      const c=canvas.getContext("2d");
      return [.19,.5,.81].map(y=>{
        const data=c.getImageData(canvas.width*.07,canvas.height*y-10,10,20).data;
        const mean=[0,0,0];
        let square=0;
        for(let i=0;i<data.length;i+=4) {
          for(let channel=0;channel<3;channel++)mean[channel]+=data[i+channel]/200;
          square+=data[i]**2/200;
        }
        return [...mean,Math.sqrt(Math.max(0,square-mean[0]**2))];
      });
    };
    const local="data:image/svg+xml,"+encodeURIComponent(svg);
    await attach(0,local);
    await attach(4,"data:image/svg+xml,"+encodeURIComponent(
      svg.replace("#00d6ff","#102440").replace("#00ef22","#162f60")));
    const items=prepare(rows,()=>{throw new Error("unexpected cover request")});
    const boxes=items.map(it=>makeBox(it));
    let loads=0;
    const stop=watchCovers(items,()=>loads++);
    const fallback=boxes[1].print(1);
    const side=boxes[0].print(1);
    const initial=sample(side);
    const cached=boxes[0].print(1)===side;
    await attach(1,local);
    const updated=boxes[1].print(1);
    await attach(2,"https://cover.invalid/thumbnail.svg");
    const cross=boxes[2].print(1);
    let tainted=false;
    try {sample(cross)}catch(e){tainted=e.name==="SecurityError"}
    stop();
    const missing=boxes[3].print(1);
    await attach(3,local);
    releaseCover(items[1]);
    const afterRelease=sample(makeBox(items[1]).print(1));
    list.replaceChildren();
    const next=prepare(rows,async()=>undefined);
    const afterRedraw=sample(makeBox(next[1]).print(1));
    return {initial,late:sample(updated),afterRelease,afterRedraw,loads,tainted,cached,
      changed:updated!==fallback,stable:boxes[3].print(1)===missing,
      navy:sample(boxes[4].print(1)),missing:sample(missing),fallback:sample(makeBox(next[3]).print(1))};
  },{assets,svg});
  assert.deepEqual(external,["https://cover.invalid/thumbnail.svg"]);
  assert.equal(result.loads,2);
  assert(result.changed && result.stable && result.tainted && result.cached);
  // A dark blue print should keep its black point and its blue detail.
  const [red,green,blue]=result.navy[0];
  assert(red<20 && green>red+5 && blue>green+10);
  // The cyan top and green bottom blend across the middle of the spine.
  // The subtle paper grain stays attached to the same part of the box.
  for(const samples of [result.initial,result.late]) {
    const [top,middle,bottom]=samples;
    assert(top[2]>top[0]+90 && top[1]>top[0]+90 && top[2]>top[1]);
    assert(bottom[1]>bottom[0]+90 && bottom[1]>bottom[2]+90);
    assert(top[2]>middle[2]+25 && middle[2]>bottom[2]+25);
    for(const row of [top,bottom]) {
      assert(row[0]<12); // The paper grain should not veil the colours with grey.
      assert(row[3]>.2 && row[3]<14);
    }
  }
  for(let i=0;i<3;i++)assert(Math.abs(result.missing[0][i]-result.missing[2][i])<4);
  assert.deepEqual(result.late,result.afterRelease);
  assert.deepEqual(result.late,result.afterRedraw);
  assert.deepEqual(result.missing,result.fallback);
});
