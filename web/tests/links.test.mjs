import test from "node:test";
import assert from "node:assert/strict";
import {cards, details, reader} from "../render.js";

const game = {id:9100001, name:"Night Ferry Books"};
const views = row => [
  cards([row], {}, []),
  details(row, {}, []),
  details(row, {}, [], true),
  reader(row, {}, []),
];

test("卡片和各个详情视图都用普通网页链接打开集石和 BGG", () => {
  for (const html of views({...game, stone:9100002})) {
    for (const url of ["https://boardgamegeek.com/boardgame/9100001", "https://www.gstonegames.com/game/info-9100002-1.html#maodian"]) {
      assert.ok(html.includes('<a href="' + url + '" target="_blank" rel="noopener noreferrer">'));
    }
  }
});

test("没有集石 ID 时只提供 BGG 链接", () => {
  for (const html of views(game)) {
    assert.ok(html.includes("https://boardgamegeek.com/boardgame/9100001"));
    assert.doesNotMatch(html, /gstonegames|集石/);
  }
});
