import {readFile} from "node:fs/promises";
import {join} from "node:path";

// Origin trials are public, origin-bound browser metadata. The browser checks
// the signature. Never copy arbitrary HTML or a different kind of token.
function expires(token) {
  try {
    const bytes = Buffer.from(token, "base64");
    if (token.length > 2048 || bytes.toString("base64") !== token ||
        ![2,3].includes(bytes[0]) || bytes.readUInt32BE(65) !== bytes.length - 69) throw Error();
    const trial = JSON.parse(bytes.subarray(69));
    if (trial.feature !== "WebMCP" || !Number.isSafeInteger(trial.expiry) ||
        typeof trial.origin !== "string" || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(trial.origin) ||
        trial.isThirdParty || trial.usage === "subset") throw Error();
    return trial.expiry;
  } catch {
    throw new Error("请提供本站的 WebMCP Origin Trial 令牌，每行一个。");
  }
}

export async function trialTags(file, site) {
  let tokens = [];
  if (file) tokens = (await readFile(file, "utf8")).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  else if (site) {
    const head = (await readFile(join(site, "index.html"), "utf8")).split("</head>", 1)[0];
    const pattern = /<meta http-equiv="origin-trial" content="([A-Za-z0-9+/=]+)">/g;
    tokens = Array.from(head.matchAll(pattern), m => m[1]);
  }
  return [...new Set(tokens)].filter(token => expires(token) * 1000 > Date.now())
    .map(token => '<meta http-equiv="origin-trial" content="' + token + '">').join("\n  ");
}
