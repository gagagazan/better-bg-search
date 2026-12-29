import test from "node:test";
import assert from "node:assert/strict";
import {searchNavigation} from "../search-session.js";

globalThis.css = "";
globalThis.document = {
  createElement:() => ({}), head:{append() {}}, documentElement:{dataset:{index:"full"}},
};
const {mount} = await import("../relations.js");

for (const method of ["replaceState","pushState"]) {
  test("关联详情在 " + method + " 失败后保留原页，重试只前进一层", async () => {
    const shown = [], writes = [];
    let fail = true;
    function write(action,state) {
      writes.push(action);
      if (fail && action === method) throw new DOMException("rate limit","SecurityError");
      history.state = state;
    }
    globalThis.history = {state:{bbgsDetail:1,bbgsDepth:2},
      replaceState:state => write("replaceState",state),pushState:state => write("pushState",state)};
    const dialog = {open:true,querySelector:() => ({open:false,scrollTop:12})};
    const status = {};
    const slot = {isConnected:true,dataset:{},closest:() => dialog,querySelector:() => status,querySelectorAll:() => []};
    await mount(slot,{id:1},"fixture",{
      fetchData:async () => Response.json({1:[[],[[2,"Next",null,2025,1]],[]]}),
      resolve:async () => [{id:2}],
      showDetail:row => shown.push(row.id),
      openRelated:searchNavigation().openRelated,
    });
    const click = () => slot.onclick({target:{closest:() => ({hasAttribute:() => false,dataset:{related:"2"}})}});
    await click();
    assert.deepEqual(shown,[]);
    assert.equal(history.state.bbgsDetail,1);
    assert.equal(writes.at(-1),method);
    assert.match(status.textContent,/重试/);
    assert.equal(slot.ariaBusy,"false");
    fail = false;
    await click();
    assert.deepEqual(shown,[2]);
    assert.equal(history.state.bbgsDetail,2);
    assert.equal(history.state.bbgsDepth,3);
    assert.equal(status.textContent,"");
  });
}
