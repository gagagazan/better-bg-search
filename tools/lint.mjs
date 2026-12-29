// Always launch from the checkout. The config and source may live together in
// a clean Git index snapshot, while dependencies stay outside that snapshot.
import {execFileSync} from "node:child_process";
import {existsSync, readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";

const require = createRequire(resolve("package.json"));
const {ESLint} = require("eslint");
const js = require("@eslint/js");
const globals = require("globals");
const snapshot = process.argv[2] === "--snapshot";
const root = resolve(process.argv[snapshot ? 3 : 2] || ".");
const files = snapshot ? process.argv.slice(4) : execFileSync("git",
  ["ls-files","-z","--cached","--others","--exclude-standard","--",...process.argv.slice(3)],
  {cwd:root,encoding:"utf8"}).split("\0").filter(f => f && existsSync(resolve(root,f)));

const rules = {
  ...js.configs.recommended.rules,
  "array-callback-return":"error",
  "no-unreachable-loop":"error",
  "no-unused-vars":["error",{ignoreRestSiblings:true,varsIgnorePattern:"^_$",argsIgnorePattern:"^_",caughtErrors:"none"}],
  "no-empty":["error",{allowEmptyCatch:true}],
};
// These bindings are prepended by the static builder, only in their own module.
const injected = {
  "web/appearance.js":"sheets", "web/draw.js":"drawCSS", "web/library.js":"libraryCSS",
  "web/relations.js":"css", "web/saved-searches.js":"savedCSS", "benchmark/search.js":"initSqlJs",
  "benchmark/phone.html.mjs":"stats",
};
const lint = new ESLint({cwd:root,globInputPaths:false,overrideConfigFile:true,overrideConfig:[
  {rules},
  // Search, import and sharing deliberately recognize invisible characters.
  {files:["web/{collection,engine,share,webmcp}.js"],rules:{"no-control-regex":"off"}},
  {files:["web/query.js"],rules:{"no-irregular-whitespace":["error",{skipRegExps:true}]}},
  {files:["**/*.js","benchmark/page.mjs","**/*.html.mjs"],languageOptions:{globals:globals.browser}},
  {files:["**/*.mjs"],ignores:["benchmark/page.mjs","**/*.html.mjs"],languageOptions:{globals:globals.nodeBuiltin}},
  // Browser callbacks passed to Playwright are serialized from Node modules.
  {files:["benchmark/*.mjs","web/tests/*.mjs"],languageOptions:{globals:globals.browser}},
  {files:["benchmark/search.js"],languageOptions:{globals:globals.worker}},
  ...Object.entries(injected).map(([file,name]) => ({files:[file],languageOptions:{globals:{[name]:"readonly"}}})),
  {files:["web/share-qr.js"],rules:{"no-unused-vars":"off","no-useless-escape":"off"}},
]});
const scripts = files.filter(f => /\.m?js$/.test(f));
const reports = scripts.length ? await lint.lintFiles(scripts) : [];
let inline = 0;
for (const file of files.filter(f => f.endsWith(".html"))) {
  const html = readFileSync(resolve(root,file),"utf8");
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!match[2].trim() || match[1].includes("application/json")) continue;
    const code = file === "benchmark/phone.html" ? match[2].replace("/* config */","{}") : match[2];
    const prefix = "\n".repeat(html.slice(0,match.index).split("\n").length - 1);
    const [report] = await lint.lintText(prefix+code,{filePath:file+".mjs"});
    report.filePath = resolve(root,file);
    reports.push(report);
    inline++;
  }
}
if (reports.some(report => report.errorCount || report.warningCount)) {
  console.error((await lint.loadFormatter("stylish")).format(reports));
  process.exitCode = 1;
}
const python = files.filter(f => f.endsWith(".py"));
if (python.length) {
  const ruff = resolve(".benchmark/lint/bin/ruff");
  try {
    execFileSync(ruff,["check","--isolated","--no-cache","--target-version","py311",
      "--select","E4,E7,E9,F,B,PLE,ASYNC,RUF006","--ignore","B905","--",...python],{cwd:root,stdio:"inherit"});
  } catch (error) {
    if (error.code === "ENOENT") console.error("请先运行 npm run setup:lint 安装 Ruff。");
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log(`静态检查通过，${scripts.length} 个 JS 模块、${inline} 段内联脚本、${python.length} 个 Python 文件。`);
