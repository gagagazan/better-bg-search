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
