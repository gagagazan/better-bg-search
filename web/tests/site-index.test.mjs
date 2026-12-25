import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {hash} from "../serve.mjs";
import {restoreIndex} from "../site-index.mjs";

async function release(t) {
  const site = await mkdtemp(join(tmpdir(), "bbgs-published-"));
  t.after(() => rm(site,{recursive:true,force:true}));
  await mkdir(join(site,"data"));
  const urls = {}, meta = {total:2,top:1,details:1,expansionDetails:0,missingDetails:[],
    restTypes:[0,1,0],restDetailTypes:[0,0,0],restDetails:0,boxes:1,restBoxes:0,separateBoxes:true};
  const parts = {
    top:{id:[1],name:["Test"],alias:{},expansion:[0],rank:[1],box:{}},
    rest:{id:[2],name:["Expansion"],alias:{},expansion:[1],rank:[null],box:{}},
    boxes:[[1],[42],[20000],[30000],[5000]],terms:{}
  };
  for (const [key,value] of Object.entries(parts)) {
    const data = JSON.stringify(value);
    urls[key] = "./data/" + key + "." + hash(data) + ".json";
    await writeFile(join(site,urls[key]),data);
  }
  let serial = 0;
  async function restore(extra={}) {
    const output = join(site,"restored-" + serial++);
    const config = JSON.stringify({meta,urls,...extra});
    await writeFile(join(site,"index.html"),'<script id="config" type="application/json">'+config+'</script>');
    await restoreIndex(site,output);
    return output;
  }
  return {site,urls,meta,restore};
}

test("site rebuild imports only verified index parts, never the previous scripts or unlisted files", async t => {
  const {site,urls,meta,restore} = await release(t);
  await writeFile(join(site,"data/unlisted.json"),"{}");
  await writeFile(join(site,"app.js"),"throw Error()");
  const out = await restore();
  assert.deepEqual((await readdir(out)).sort(),["boxes.json","meta.json","rest.json","terms.json","top.json"]);
  assert.deepEqual(JSON.parse(await readFile(join(out,"meta.json"))),meta);
  assert.deepEqual(await readFile(join(out,"top.json")),await readFile(join(site,urls.top)));
});

test("optional credits remain paired with their metadata and game slots on an interface rebuild", async t => {
  const {site,urls,meta,restore} = await release(t);
  const data = JSON.stringify({names:[[6,"Test Name"]],designer:[[0]],artist:[null]});
  urls.credits = "./data/credits." + hash(data) + ".json";
  await writeFile(join(site,urls.credits),data);
  await assert.rejects(restore(),/同源/);
  meta.credits = {designer:1,artist:0};
  const out = await restore();
  assert.equal(await readFile(join(out,"credits.json"),"utf8"),data);
  meta.credits.artist = 1;
  await assert.rejects(restore(),/署名/);
  delete urls.credits;
  await assert.rejects(restore(),/同源/);
});

test("a rebuild validates both name segments, including shared people", async t => {
  const {site,urls,meta,restore} = await release(t);
  Object.assign(meta, {details:2,expansionDetails:1,restDetails:1,
    restDetailTypes:[0,1,0],credits:{designer:2,artist:1}});
  const extra = {rows:[0]};
  for (const key of ["minPlayers","maxPlayers","minTime","time","weight","weightVotes",
                     "recommended","best","category","mechanic"]) extra[key] = [null];
  const rest = JSON.parse(await readFile(join(site,urls.rest)));
  async function part(key,value) {
    const data = JSON.stringify(value);
    urls[key] = "./data/" + key + "." + hash(data) + ".json";
    await writeFile(join(site,urls[key]),data);
  }
  await part("rest",{...rest,extra});
  await part("credits-front",{names:[[6,"One"]],designer:[[0]],artist:[null]});
  await part("credits",{names:[[7,"Two"]],designer:[[0]],artist:[[1]]});
  const out = await restore();
  for (const key of ["credits","credits-front"])
    assert.deepEqual(await readFile(join(out,key + ".json")),await readFile(join(site,urls[key])));
  await part("rest-extra",extra);
  await assert.rejects(restore(),/详情重复/);
  await part("rest",rest);
  const split = await restore();
  assert.deepEqual(await readFile(join(split,"rest.json")),await readFile(join(out,"rest.json")));
  assert.ok(!(await readdir(split)).includes("rest-extra.json"));
  await assert.rejects(restore({urls:{...urls,"rest-extra":urls.rest}}),/校验失败/);
  await part("rest-extra",{...extra,time:[]});
  await assert.rejects(restore(),/详情列长度/);
  await part("rest-extra",extra);
  await part("credits-front",{names:[[6,"One"]],designer:[[1]],artist:[null]});
  await assert.rejects(restore(),/署名索引/);
  delete urls["credits-front"];
  await assert.rejects(restore(),/署名索引/);
});

test("release rejects preview data, wrong counts, absent parts, unsafe paths, symlinks and changed bytes", async t => {
  const {site,urls,meta,restore} = await release(t);
  await assert.rejects(restore({previewHost:"localhost"}),/同源/);
  await assert.rejects(restore({meta:{...meta,details:2}}),/详情数/);
  await assert.rejects(restore({meta:{...meta,expansionDetails:1}}),/扩展详情数/);
  await assert.rejects(restore({urls:{top:urls.top,rest:urls.rest,terms:urls.terms}}),/同源/);
  await assert.rejects(restore({urls:{...urls,rest:"../other.json"}}),/路径/);
  const link = "./data/thumb-0." + hash("{}") + ".json";
  await symlink("terms." + hash("{}") + ".json",join(site,link));
  await assert.rejects(restore({linkedCovers:true,urls:{...urls,"thumb-0":link}}),/普通文件/);
  await writeFile(join(site,urls.boxes),"[]");
  await assert.rejects(restore(),/校验失败/);
});

test("a published index cannot silently lose vote packs", async t => {
  const {site,urls,meta,restore} = await release(t);
  meta.pollPacks = 64;
  await assert.rejects(restore(),/投票分块/);
  delete meta.pollPacks;
  const top = JSON.parse(await readFile(join(site,urls.top)));
  const data = JSON.stringify({...top,age:[8],rage:[6],ld:[2],fewVotes:[0]});
  urls.top = "./data/top." + hash(data) + ".json";
  await writeFile(join(site,urls.top),data);
  await assert.rejects(restore(),/汇总列/);
});

test("relation packs are optional but must be complete and hashed", async t => {
  const {site,urls,meta,restore} = await release(t);
  meta.relationPacks = 64;
  await assert.rejects(restore(),/关联分块/);
  for (let i = 0; i < 64; i++) {
    const key = "relation-" + i;
    const data = i === 1 ? '{"1":[[],[[2,"Expansion",null,2020,1,0]],[]]}' : "{}";
    urls[key] = "./data/" + key + "." + hash(data) + ".json";
    await writeFile(join(site,urls[key]),data);
  }
  const out = await restore();
  assert.deepEqual(await readFile(join(out,"relation-1.json")),await readFile(join(site,urls["relation-1"])));
  await writeFile(join(site,urls["relation-1"]),"{}");
  await assert.rejects(restore(),/校验失败/);
});
