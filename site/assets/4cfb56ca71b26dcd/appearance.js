const sheets = {"B":"@layer palette {\n:root[data-variant=B] {--head:108px;--radius:4px;--edge:clamp(30px,4.3vw,90px);--width:1820px}\n}\n\n/* B — 索引. Tabular figures share a baseline across the entire list. */\n[data-variant=B] .mast {padding-top:10px}\n[data-variant=B] .symbol {font:900 32px/1 \"Arial Black\",var(--heavy);letter-spacing:-.083em}\n[data-variant=B] #search {background:color-mix(in srgb,var(--accent) 4%,var(--paper))}\n[data-variant=B] .criteria {height:46px;border-bottom:1.5px solid var(--text)}\n[data-variant=B] :is(.record,#columns) {\n  display:grid;grid-template-columns:4.7% 56px minmax(0,1fr) 7.8% 7.3% 10.5% 6.5% 6.5% 20%;\n  grid-template-areas:\"ord pic name yr pl tm wt score tags\";padding:0 6px;\n  align-items:center;border-bottom:1px solid var(--line);font-size:15px;\n}\n[data-variant=B] #columns {\n  grid-template-areas:\"ord name name yr pl tm wt score tags\";position:sticky;z-index:4;top:var(--head);\n  color:var(--muted);background:var(--paper);font-weight:400;font-size:14px;height:48px;\n}\n#columns button {display:flex;justify-content:start;gap:4px;height:100%;width:max-content}\n#columns button:hover,#columns .sorted {color:var(--accent)}\n#columns button:first-child {grid-area:ord}\n#columns>span:nth-child(2) {grid-area:name}\n#columns [data-col=year],.record .year {grid-area:yr}\n#columns .player-heading,.record .people {grid-area:pl}\n#columns [data-col=time],.record .minutes {grid-area:tm}\n#columns [data-col=weight],.record .difficulty {grid-area:wt}\n#columns [data-col=average] {grid-area:score}\n#columns .topic-heading {grid-area:tags}\n[data-variant=B] .record {\n  min-height:clamp(60px,4.44vw,78px);scroll-margin-top:calc(var(--head) + 50px);transition:background-color 90ms ease-out;\n}\n[data-variant=B] .record:is(:hover,:focus-within) {background:var(--tint)}\n[data-variant=B] .ordinal {font-size:14px;color:var(--accent);font-weight:500}\n[data-variant=B] .cover {width:40px;height:40px;font-size:14px}\n[data-variant=B] .titles {display:flex;align-items:baseline;gap:14px;padding-right:20px}\n[data-variant=B] .titles h2 {font-size:16px;flex-shrink:0;max-width:100%;font-weight:550}\n[data-variant=B] .titles h2 button,[data-variant=B] .byline {\n  overflow:hidden;white-space:nowrap;text-overflow:ellipsis;\n}\n[data-variant=B] .byline {font-size:14px}\n[data-variant=B] .byline .pub,[data-variant=B] .numbers :is(i,.place,.expansion) {display:none}\n[data-variant=B] .byline:not(:has([lang])) {display:none}\n[data-variant=B] .numbers {display:contents;color:var(--text)}\n[data-variant=B] .numbers .absent {display:block;color:var(--muted)}\n[data-variant=B] .grade {font-size:16px;font-weight:600}\n[data-variant=B] .topics {color:var(--sub);font-size:14px}\n[data-variant=B] .topics .tag {font-size:inherit;flex-shrink:1;display:block;min-width:0;text-overflow:ellipsis;overflow:hidden}\n@media (min-width:1161px) and (hover:hover) {\n  [data-variant=B] .record>.links {\n    display:flex;grid-area:name;gap:18px;font-size:12px;justify-self:start;transform:translateY(20px);\n    opacity:0;pointer-events:none;transition:opacity var(--ease);\n  }\n  [data-variant=B] .record>.links .icon {height:12px;width:12px}\n  [data-variant=B] .record:is(:hover,:focus-within)>.links {opacity:1;pointer-events:auto}\n}\n@media (min-width:901px) {\n  [data-variant=B] #columns {height:39px;font-size:13px}\n  [data-variant=B] .record {min-height:clamp(51px,3.8vw,61px);font-size:14px;scroll-margin-top:calc(var(--head) + 41px)}\n  [data-variant=B] .cover {width:35px;height:35px}\n  [data-variant=B] .titles h2,[data-variant=B] .grade {font-size:15px}\n  [data-variant=B] :is(.byline,.ordinal,.topics) {font-size:13px}\n  [data-variant=B] .record>.links {transform:translateY(17px);line-height:14px}\n}\n@media (max-width:1160px) {\n  [data-variant=B] :is(.record,#columns) {\n    grid-template-columns:6% 52px minmax(0,1fr) 9% 9% 13% 8% 7% 0;grid-template-areas:\"ord pic name yr pl tm wt score tags\"\n  }\n  [data-variant=B] .topics,#columns .topic-heading {display:none}\n}\n@media (max-width:900px) {\n  [data-variant=B] .symbol {font-size:29px}\n  [data-variant=B] .criteria {height:49px}\n  [data-variant=B] :is(.record,#columns) {grid-template-columns:6.5% 49px minmax(0,1fr) 9% 9% 14% 9% 7% 0;padding-inline:2px;font-size:14px}\n  [data-variant=B] .titles {display:block;padding-right:12px}\n  [data-variant=B] .byline {font-size:12px}\n  [data-variant=B] .titles h2 {font-size:15px}\n  [data-variant=B] #columns {font-size:13px;height:41px}\n  [data-variant=B] #columns [data-col=time] {font-size:0}\n  [data-variant=B] #columns [data-col=time]::before {content:\"分钟\";font-size:13px}\n  [data-variant=B] #columns [data-col=time] span {font-size:13px}\n  [data-variant=B] .ordinal {font-size:13px}\n}\n@media (max-width:720px) {\n  [data-variant=B] :is(.record,#columns) {grid-template-columns:7.5% 46px minmax(0,1fr) 0 11% 17% 9% 8% 0}\n  [data-variant=B] .year,#columns [data-col=year] {display:none}\n}\n@media (max-width:560px) {\n  :root[data-variant=B] {--edge:15px}\n  [data-variant=B] :is(.record,#columns) {grid-template-columns:12% 0 minmax(0,1fr) 0 12% 20% 0 11.5% 0;font-size:13px;padding-inline:0}\n  [data-variant=B] .cover,[data-variant=B] .record .difficulty,#columns [data-col=weight] {display:none}\n  [data-variant=B] .record {min-height:61px}\n  [data-variant=B] #columns {font-size:12px}\n  [data-variant=B] #columns button {gap:1px}\n  [data-variant=B] .titles h2 {font-size:14px}\n  [data-variant=B] .grade {font-size:14px}\n  [data-variant=B] .titles {padding-right:8px}\n  [data-variant=B] .ordinal {font-size:12px;overflow:hidden}\n  [data-variant=B] #columns button span {font-size:11px}\n  [data-variant=B] #columns [data-col=time]::before,\n  [data-variant=B] #columns [data-col=time] span {font-size:12px}\n  [data-variant=B] .symbol {font-size:26px}\n  [data-variant=B] .byline .pub {display:inline}\n  [data-variant=B] .byline {display:flex;flex-direction:row-reverse;justify-content:start;gap:6px;max-width:100%}\n  [data-variant=B] .byline [lang] {text-overflow:ellipsis;overflow:hidden}\n  [data-variant=B] .byline:not(:has([lang])) {display:block}\n  [data-variant=B] .grade,#columns [data-col=average] {justify-self:end}\n}\n@media (max-width:380px) {\n  [data-variant=B] :is(.record,#columns) {grid-template-columns:13.5% 0 minmax(0,1fr) 0 12% 21% 0 13% 0;font-size:12px}\n}\n","C":"@layer palette {\n:root[data-variant=C] {\n  --accent:#90600c;--paper:#f4f2ec;--surface:#fcfbf7;--text:#252525;\n  --head:118px;--edge:clamp(32px,4.8vw,100px);--width:1720px;--radius:4px;\n}\n:root[data-variant=C][data-theme=dark] {\n  --paper:#171716;--surface:#222220;--text:#f6f4ef;--accent:#f5da8e;--sub:#cfcdc7;--muted:#aaa8a2;\n}\n}\n\n/* C — 影厅. Keep the original box proportions. The gallery is edge-to-edge artwork. */\n[data-variant=C] .symbol {font:900 italic 35px/1 \"Arial Black\",var(--heavy);letter-spacing:-.075em;transform:skewX(-5deg)}\n[data-variant=C] .mast {gap:clamp(26px,3.2vw,62px);padding-top:11px}\n[data-variant=C] #search {\n  padding-inline:0;gap:14px;background:none;border-radius:0;border-bottom:1px solid color-mix(in srgb,var(--sub) 44%,transparent);\n}\n[data-variant=C] #search:focus-within {box-shadow:none;border-color:var(--accent)}\n[data-variant=C] #query {font-size:16px}\n[data-variant=C] .criteria {color:var(--sub);height:48px}\n[data-variant=C] #results {grid-template-columns:repeat(6,minmax(0,1fr));gap:clamp(33px,2.8vw,45px) clamp(18px,1.85vw,35px);margin-top:15px}\n[data-variant=C] .record .cover {aspect-ratio:1.03}\n[data-variant=C] .cover img {object-position:center}\n[data-variant=C] .titles h2 {font-size:clamp(15px,1.1vw,17px);letter-spacing:.005em;font-weight:550}\n[data-variant=C] .numbers {font-size:clamp(13px,.92vw,16px)}\n[data-variant=C] .record .grade {font-weight:550;letter-spacing:.012em}\n@media (min-width:901px) and (hover:hover) {\n  [data-variant=C] #results {row-gap:calc(clamp(33px,2.8vw,45px) - 27px)}\n}\n@media (min-width:1081px) and (max-width:1280px) {\n  [data-variant=C] #results {grid-template-columns:repeat(5,minmax(0,1fr))}\n}\n@media (max-width:1080px) {\n  [data-variant=C] #results {grid-template-columns:repeat(4,minmax(0,1fr))}\n  [data-variant=C] .mast {gap:34px}\n}\n@media (max-width:900px) {\n  [data-variant=C] #results {grid-template-columns:repeat(3,minmax(0,1fr))}\n  [data-variant=C] .titles h2 {font-size:16px}\n  [data-variant=C] .mast {gap:7px 14px;padding-top:8px}\n  [data-variant=C] .symbol {font-size:32px}\n  [data-variant=C] .criteria {height:48px}\n  [data-variant=C] #search {gap:10px}\n  [data-variant=C] #query {font-size:16px}\n  [data-variant=C] #results {margin-top:12px}\n}\n@media (max-width:735px) {\n  [data-variant=C] #results {grid-template-columns:repeat(2,minmax(0,1fr));gap:30px 18px}\n}\n@media (max-width:535px) {\n  [data-variant=C] .symbol {font-size:27px}\n}\n@media (max-width:355px) {\n  [data-variant=C] #home {column-gap:5px}\n  [data-variant=C] .symbol {font-size:23px}\n}\n","D":"@layer palette {\n:root[data-variant=D] {\n  --edge:clamp(24px,3vw,54px);--width:none;--head:108px;--left:clamp(340px,35.5vw,620px);\n  --panel:#f1f4f7;--selected:#dde8f5;--accent:#2d5c95;--text:#192536;--sub:#4c5b6d;--muted:#627184;\n}\n:root[data-variant=D][data-theme=dark] {\n  --paper:#171d26;--surface:#1d2531;--text:#e4ebf7;--accent:#90b9ec;--sub:#becada;--muted:#a3b2c4;\n  --panel:#131922;--selected:#27374b;\n}\n}\n\n/* D — 对照. Page scroll follows the list. The selected game's reading pane stays put. */\n[data-variant=D] #site {box-shadow:0 1px var(--line)}\n[data-variant=D] .symbol {color:var(--text);font-size:32px}\n[data-variant=D] .criteria {height:46px}\n[data-variant=D] #search {background:var(--panel)}\n[data-variant=D] .record {\n  grid-template-columns:max-content 54px minmax(0,1fr) auto;\n  grid-template-rows:1fr 1fr;grid-template-areas:\"ord pic name score\" \"ord pic info score\";\n  padding:15px var(--edge);min-height:85px;column-gap:16px;row-gap:1px;\n  border-bottom:1px solid var(--line);scroll-margin-top:calc(var(--head) + 51px);\n  transition:background-color var(--ease);\n}\n[data-variant=D] .ordinal {min-width:26px;font-size:14px;color:var(--muted)}\n[data-variant=D] .record .cover {height:54px;font-size:17px}\n[data-variant=D] .titles {align-self:end}\n[data-variant=D] .titles h2 {font-size:17px;font-weight:550;line-height:1.6}\n[data-variant=D] .titles h2 button {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n[data-variant=D] .record :is(.topics,.byline,.place,.year,.difficulty) {display:none}\n[data-variant=D] .numbers {align-self:start;color:var(--sub);font-size:14px}\n[data-variant=D] .numbers .people:not(.absent) ~ .minutes:before,\n[data-variant=D] .numbers .expansion:before {content:\"·\";margin:0 .59em}\n[data-variant=D] .numbers:has(.people.absent) .year {display:inline}\n[data-variant=D] .grade {font-weight:550;font-size:17px}\n[data-variant=D] .record:is(:hover,:focus-within) {background:var(--tint)}\n[data-variant=D] #collection #notice:not([hidden]) {padding:18px 24px;flex-wrap:wrap;justify-content:center}\n@media (min-width:901px) {\n  [data-variant=D] .record {grid-template-columns:max-content 46px minmax(0,1fr) auto;padding-block:11px;min-height:72px;column-gap:13px}\n  [data-variant=D] .record .cover {height:46px}\n  [data-variant=D] .titles h2 {font-size:16px;line-height:1.45}\n  [data-variant=D] .numbers,[data-variant=D] .ordinal {font-size:13px}\n  [data-variant=D] body {padding:0;background:linear-gradient(to right,var(--panel) var(--left),var(--paper) var(--left))}\n  [data-variant=D] .summary {\n    position:absolute;top:100%;left:0;width:var(--left);height:48px;gap:16px;justify-content:space-between;\n    padding-inline:var(--edge);background:var(--panel);border-bottom:1px solid var(--line);font-size:14px;\n  }\n  [data-variant=D] #count .missing {display:none}\n  [data-variant=D] main.frame {display:grid;grid-template-columns:var(--left) minmax(0,1fr);padding:0;align-items:start}\n  [data-variant=D] #collection {padding-top:48px}\n  [data-variant=D] #collection footer {padding-bottom:84px}\n  [data-variant=D] .record[aria-current=true] {background:var(--selected);box-shadow:inset 3px 0 var(--accent);border-color:transparent}\n  [data-variant=D] .record[aria-current=true] h2 button {color:var(--accent)}\n  [data-variant=D] #reader {\n    display:block;position:sticky;top:var(--head);overflow-y:auto;height:calc(100dvh - var(--head));\n    overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--line) transparent;\n  }\n  .leaf {max-width:980px;margin:0 auto;padding:clamp(24px,2.15vw,40px) clamp(24px,3.6vw,72px) 66px}\n  .plate {display:grid;grid-template-columns:clamp(120px,10.9vw,174px) minmax(0,1fr);gap:clamp(20px,2.1vw,40px);align-items:center}\n  .plate .cover {aspect-ratio:1;height:auto;font-size:40px}\n  .plate h2 {font-size:clamp(24px,2.02vw,32px);font-weight:650;letter-spacing:-.035em;line-height:1.32;overflow-wrap:anywhere}\n  .plate p[lang] {margin-top:5px;color:var(--sub);font:italic clamp(17px,1.45vw,24px)/1.35 var(--roman);overflow-wrap:anywhere}\n  .plate p:not([lang]) {font-size:14px;color:var(--muted);margin-top:11px;letter-spacing:.005em}\n  .plate .links {gap:20px;margin-top:10px;font-size:14px}\n  .plate .links a {gap:6px}\n  .plate .links svg.icon {width:16px;height:16px}\n  .measurements {\n    margin-top:clamp(15px,1.2vw,23px);padding:18px 0;\n    border-block:1px solid var(--rule);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 20px;\n  }\n  .measurements dt {font-size:13px;color:var(--muted);margin:0 0 3px}\n  .measurements dd {font-variant-numeric:tabular-nums;font-size:clamp(16px,1.22vw,20px);line-height:1.35;letter-spacing:-.015em}\n  .glossary {display:grid;grid-template-columns:clamp(60px,6.6vw,100px) minmax(0,1fr);padding-block:16px 18px}\n  .glossary + .glossary {border-top:1px solid var(--line)}\n  .glossary h3 {font-size:15px;font-weight:600;line-height:1.5}\n  .glossary>div {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 18px}\n  .glossary .tag span {color:var(--muted)}\n  .glossary .tag:hover,.glossary .tag[aria-pressed=true] {color:var(--accent);text-decoration:underline;text-underline-offset:3px}\n}\n@media (max-width:1180px) {\n  [data-variant=D] .record {column-gap:12px;padding-inline:20px}\n  [data-variant=D] .titles h2 {font-size:16px}\n  [data-variant=D] .ordinal {min-width:19px;font-size:13px}\n  [data-variant=D] .numbers {font-size:13px}\n  [data-variant=D] .grade {font-size:16px}\n  .glossary>div {column-gap:13px}\n  .plate p:not([lang]),.plate .links {margin-top:13px;font-size:14px}\n  .plate h2 {font-size:26px}\n}\n@media (max-width:900px) {\n  [data-variant=D] main.frame {padding-inline:0}\n  [data-variant=D] .symbol {font-size:28px}\n  [data-variant=D] .criteria {height:49px}\n  [data-variant=D] .record {padding-inline:var(--edge);min-height:82px;scroll-margin-top:var(--head)}\n  [data-variant=D] .record:after {content:\"\";height:7px;width:7px;border:solid var(--muted);border-width:1.3px 1.3px 0 0;transform:rotate(45deg);grid-area:arrow}\n  [data-variant=D] .record {grid-template-columns:max-content 52px minmax(0,1fr) auto 12px;\n    grid-template-areas:\"ord pic name score arrow\" \"ord pic info score arrow\"}\n  [data-variant=D] .record .cover {height:52px}\n  [data-variant=D] #detail[open] {width:100%;max-width:none;height:min(92dvh,890px);max-height:96dvh;border:0;margin:auto 0 0;border-radius:15px 15px 0 0}\n  [data-variant=D] #detail .sheet-head {padding-block:22px 11px}\n  [data-variant=D] #detail .sheet-head h2 {font-size:24px}\n  [data-variant=D] #detail .original:first-child {font:italic 20px/1.4 var(--roman)}\n}\n@media (max-width:420px) {\n  [data-variant=D] .record {column-gap:10px;padding:12px 16px;min-height:76px;grid-template-columns:max-content 44px minmax(0,1fr) auto 9px}\n  [data-variant=D] .record .cover {height:44px}\n  [data-variant=D] .titles h2 {font-size:15px}\n  [data-variant=D] .symbol {font-size:26px}\n}\n@media (max-width:350px) {\n  [data-variant=D] .record {grid-template-columns:max-content 38px minmax(0,1fr) auto 0;column-gap:7px}\n  [data-variant=D] .record:after {display:none}\n}\n","E":"@layer palette {\n:root[data-variant=E] {\n  --edge:clamp(28px,4vw,86px);--width:1540px;--head:123px;--side:clamp(206px,18.25vw,300px);--radius:1px;\n  --panel:#bfd7e6;--blue:#527eaf;--ink:#132f52;--accent:#244b79;--text:#171d25;--ground:#f2f4f6;\n}\n:root[data-variant=E][data-theme=dark] {\n  --paper:#14191e;--surface:#202830;--panel:#213b55;--accent:#aacbef;--text:#eaf0f6;\n  --ink:#d1e5f3;--ground:#20272f;--blue:#668fb5;\n}\n}\n\n/* E — 展柜. A permanent filter spine with one graphic made of board-game symbols. */\n[data-variant=E] .mast {gap:clamp(26px,3.2vw,58px)}\n[data-variant=E] #search {height:48px;background:none;border-radius:0;border-bottom:2px solid var(--text);padding:0;gap:16px}\n[data-variant=E] #search:focus-within {box-shadow:none;border-color:var(--accent)}\n[data-variant=E] #query {font-size:clamp(16px,1.25vw,19px);font-weight:500}\n[data-variant=E] #search>.icon {width:22px;height:22px;color:var(--text)}\n[data-variant=E] .criteria {height:55px}\n[data-variant=E] .summary {width:100%;justify-content:space-between}\n[data-variant=E] #count {color:var(--text);font-size:14px}\n[data-variant=E] #results {grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(34px,2.75vw,46px) clamp(18px,1.6vw,32px)}\n[data-variant=E] .record .cover {aspect-ratio:1.2;background:var(--ground);margin-bottom:15px}\n[data-variant=E] .cover img {\n  width:82%;height:78%;object-fit:contain;margin:auto;\n  filter:drop-shadow(0 3px 3px #18273a18) drop-shadow(0 8px 10px #18273a0e);\n}\n[data-variant=E] .cover .monogram {inset:12% 19%;font-family:var(--heavy);font-weight:750}\n[data-variant=E] .titles h2 {font-size:clamp(17px,1.32vw,22px);font-weight:650;letter-spacing:-.015em}\n[data-variant=E] .record .grade {font-size:clamp(17px,1.32vw,22px);letter-spacing:-.02em}\n@media (min-width:901px) and (hover:hover) {\n  [data-variant=E] #results {row-gap:calc(clamp(34px,2.75vw,46px) - 27px)}\n}\n[data-variant=E] .full-name {color:var(--ink)}\n@media (min-width:901px) {\n  [data-variant=E] body {padding-left:var(--side)}\n  [data-variant=E] .titles h2,[data-variant=E] .record .grade {font-size:clamp(15px,1.16vw,18px)}\n  [data-variant=E] .rail {position:fixed;inset:0 auto 0 0;width:var(--side);display:flex;align-items:flex-end;\n    background:var(--panel);color:var(--ink);overflow:hidden;pointer-events:none}\n  [data-variant=E] .rail svg {width:100%;height:auto;transform-origin:50% 100%}\n  [data-variant=E] .mast h1 {position:fixed;left:0;top:0;width:var(--side);height:auto;padding:clamp(26px,2.75vw,54px) 0 0 2.35vw}\n  [data-variant=E] #home {display:flex;width:max-content;flex-direction:column;align-items:flex-start;gap:11px;color:var(--ink)}\n  [data-variant=E] .symbol {\n    color:inherit;font:900 clamp(52px,4.7vw,78px)/.95 \"Arial Black\",var(--heavy);letter-spacing:-.087em;margin-left:-.055em;\n  }\n  [data-variant=E] .han {font-size:clamp(16px,1.18vw,19px);font-weight:600;letter-spacing:.04em}\n  [data-variant=E] .full-name {margin-top:-7px}\n  [data-variant=E] #filters {\n    position:fixed;left:0;top:clamp(172px,14.8vw,258px);width:var(--side);padding-inline:min(2.35vw,44px);\n    flex-direction:column;align-items:stretch;gap:0;color:var(--ink);font-size:clamp(14px,1.06vw,17px);\n  }\n  [data-variant=E] #filters button {\n    height:clamp(42px,5.8vh,60px);width:100%;justify-content:space-between;\n    border-top:1px solid color-mix(in srgb,var(--ink) 28%,transparent);font-weight:550;\n  }\n  [data-variant=E] #filters .arrow {display:none}\n  [data-variant=E] #filters button:after {content:\"+\";font:300 25px/1 var(--ui);padding-right:2px}\n  [data-variant=E] #filters button[aria-expanded=true]:after {content:\"−\"}\n  [data-variant=E] #filters button:hover,[data-variant=E] #filters button[aria-expanded=true] {color:var(--accent)}\n  [data-variant=E] .exclude {border-top:1px solid color-mix(in srgb,var(--ink) 28%,transparent);\n    height:clamp(56px,7.5vh,84px);font-size:16px;gap:11px}\n  [data-variant=E] .exclude input {width:17px;height:17px;border-color:var(--ink);border-radius:1px}\n}\n@media (min-width:901px) and (max-height:900px) {\n  [data-variant=E] #filters {top:clamp(156px,13.75vw,215px)}\n  [data-variant=E] .rail svg {max-height:calc(100dvh - 43dvh - 212px)}\n}\n@media (min-width:901px) and (max-height:660px) {\n  [data-variant=E] #filters {top:125px;max-height:calc(100dvh - 126px);overflow:auto}\n  [data-variant=E] #filters button {flex:none;height:42px}\n  [data-variant=E] .mast h1 {padding-top:14px}\n  [data-variant=E] .symbol {font-size:60px}\n  [data-variant=E] .han {font-size:16px}\n  [data-variant=E] .rail svg {display:none}\n}\n@media (min-width:901px) and (max-width:1180px) {\n  [data-variant=E] #results {grid-template-columns:repeat(3,minmax(0,1fr))}\n}\n@media (max-width:900px) {\n  :root[data-variant=E] {--head:202px}\n  [data-variant=E] #results {grid-template-columns:repeat(3,minmax(0,1fr))}\n  [data-variant=E] .mast {gap:8px;padding-top:5px}\n  [data-variant=E] .mast:before {content:\"\";position:absolute;inset:0 0 auto;height:54px;background:var(--panel);z-index:-1}\n  [data-variant=E] #home,[data-variant=E] .utilities button {color:var(--ink)}\n  [data-variant=E] .symbol {color:inherit;font:900 29px/1 \"Arial Black\",var(--heavy);letter-spacing:-.08em}\n  [data-variant=E] #search {height:48px;border-bottom-width:1.5px;gap:10px}\n  [data-variant=E] #query {font-size:16px}\n  [data-variant=E] #search>.icon {width:20px;height:20px}\n  [data-variant=E] .criteria {height:94px;position:relative;display:block;font-size:14px}\n  [data-variant=E] #compact {display:none}\n  [data-variant=E] #filters {\n    display:flex;gap:0;justify-content:space-between;color:var(--ink);\n    border-bottom:1px solid var(--line);height:45px;font-weight:550;\n  }\n  [data-variant=E] #filters .arrow {display:none}\n  [data-variant=E] #filters button:after {content:\"+\";font:400 16px/1 var(--ui);margin-top:-2px}\n  [data-variant=E] #filters button[aria-expanded=true]:after {content:\"−\"}\n  [data-variant=E] .exclude {position:absolute;top:48px;left:50%;transform:translateX(-50%);font-size:13px;color:var(--text);gap:5px}\n  [data-variant=E] .exclude input {width:14px;height:14px}\n  [data-variant=E] #count {font-size:14px}\n  [data-variant=E] .summary {height:49px}\n  [data-variant=E] #order {max-width:30%}\n  [data-variant=E] .record .numbers {font-size:13px}\n  [data-variant=E] .record .cover {aspect-ratio:1.05}\n}\n@media (max-width:760px) {\n  [data-variant=E] #results {grid-template-columns:repeat(2,minmax(0,1fr));gap:30px 16px}\n}\n@media (max-width:535px) {\n  [data-variant=E] .symbol {font-size:26px}\n  [data-variant=E] .record .cover {margin-bottom:11px}\n  [data-variant=E] .record h2 {font-size:15px}\n  [data-variant=E] .record .grade {font-size:14px}\n  [data-variant=E] .record .numbers {font-size:12px}\n}\n@media (max-width:359px) {\n  [data-variant=E] #home {column-gap:6px}\n  [data-variant=E] .symbol {font-size:7vw}\n  [data-variant=E] #count,[data-variant=E] #order,[data-variant=E] .exclude {font-size:12px}\n  [data-variant=E] #filters {font-size:13px}\n  [data-variant=E] .exclude {left:51%}\n}\n","gallery":"[data-variant] .record {\n  grid-template-columns:minmax(0,1fr) auto;\n  grid-template-rows:auto auto 1fr;align-self:start;align-items:start;\n  grid-template-areas:\"pic pic\" \"name score\" \"info info\";column-gap:8px;\n  contain-intrinsic-block-size:auto clamp(232px,20vw,405px);\n}\n[data-variant] .record :is(.ordinal,.byline,.difficulty) {display:none}\n[data-variant] .record .cover {\n  height:auto;aspect-ratio:1.1;margin-bottom:17px;font-size:38px;\n}\n[data-variant] .record h2 button {\n  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden\n}\n[data-variant] .topics {display:none}\n[data-variant] .grade {color:var(--accent);line-height:1.4;font-size:18px}\n[data-variant] .numbers {font-size:14px;line-height:1.6;margin-top:5px;color:var(--muted);padding-right:36px}\n[data-variant] .record .quick {grid-area:info;top:0}\n@media (min-width:536px) {\n  [data-variant]:not([data-destination]) .record .numbers {min-height:27px}\n}\n[data-variant] .numbers :is(span:not(.absent) + span,.expansion):before {\n  content:\"·\";color:var(--muted);margin-inline:.51em;\n}\n@media (min-width:901px) {\n  [data-variant] .record .cover {margin-bottom:12px}\n  [data-variant] .numbers {margin-top:3px;font-size:13px}\n  [data-variant] .grade {font-size:16px}\n  [data-variant] .record {container-type:inline-size}\n}\n/* Keep rank + year and players + duration together on narrow shelves. */\n@container (max-width:232px) {\n  [data-variant] .record .numbers:has(.people:not(.absent))::after {content:\"\";flex-basis:100%;order:1}\n  [data-variant] .record .numbers :is(.people,.minutes,.expansion) {order:2}\n  [data-variant] .record .numbers .people::before {content:none}\n  [data-variant] .record .numbers :is(.year,.minutes)::before {margin-inline:.38em}\n}\n@media (min-width:901px) and (hover:hover) {\n  /* Show links in the row gap so they never cover the artwork. */\n  [data-variant] .record {padding-bottom:27px}\n  [data-variant] .record .links {\n    display:flex;position:absolute;bottom:0;left:0;gap:16px;height:26px;\n    opacity:0;pointer-events:none;transition:opacity var(--ease);font-size:13px;\n  }\n  [data-variant] .record:is(:hover,:focus-within) .links {opacity:1;pointer-events:auto}\n}\n@media (max-width:535px) {\n  [data-variant] .record {\n    column-gap:5px;grid-template-areas:\"pic pic\" \"name name\" \"info score\";\n  }\n  [data-variant] .record .cover {margin-bottom:11px;font-size:28px}\n  [data-variant] .record .quick {grid-area:name;top:-5px}\n  [data-variant] .record .titles {padding-right:36px}\n  [data-variant] .record h2 {font-size:15px;line-height:1.4;letter-spacing:0}\n  [data-variant] .record .grade {font-size:14px;margin-top:4px}\n  [data-variant] .record .numbers {font-size:12px;line-height:1.55;margin-top:4px;padding-right:0}\n  [data-variant] .numbers .year {display:none}\n  [data-variant] .record .numbers span:before {margin-inline:.3em}\n  [data-variant] .record .numbers .year:last-of-type {display:inline}\n  [data-variant] .record .numbers:has(.people.absent) .year {display:inline}\n  [data-variant] .record h2 button {text-wrap:balance}\n}\n@media (max-width:379px) {\n  [data-variant] .record .numbers:not(:has(.people.absent)) .place {display:none}\n  [data-variant] .record .numbers .people:before {display:none}\n  [data-variant] .record .numbers i {font-size:11px}\n}\n"};
import {reader} from "./render.js";

// The static build puts the B–E styles in this module. Only the live layout's
// rules enter the CSSOM. The default book layout is part of the initial HTML.
const data = document.documentElement.dataset;
const get = id => document.getElementById(id);
const picker = get("picker"), menu = get("variants"), mode = get("theme");
const choices = [...menu.children];
const wide = matchMedia("(min-width: 901px)");

// Normal search links carry no appearance preferences. Remove an old preview
// override when the user explicitly changes that preference, keeping the hash.
function remember(param, value) {
  try { localStorage.setItem("bg-" + param, value); } catch {}
  const url = new URL(location.href);
  if (url.searchParams.has(param)) {
    url.searchParams.delete(param);
    try { history.replaceState(history.state, "", url); } catch {}
  }
}

function reflect() {
  for (const item of choices) {
    const active = item.dataset.pick === data.variant;
    item.setAttribute("aria-pressed", String(active));
    if (active) {
      picker.title = "切换主题 · " + item.querySelector("span").textContent;
      picker.setAttribute("aria-label", picker.title);
    }
  }
  mode.title = data.theme === "dark" ? "切换到亮色模式" : "切换到暗色模式";
  mode.setAttribute("aria-label", mode.title);
}

function close() {
  menu.hidden = true;
  picker.setAttribute("aria-expanded", "false");
}

function open() {
  menu.hidden = false;
  picker.setAttribute("aria-expanded", "true");
  menu.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
}

export function appearance(app) {
  let layout = {}, largeCovers, loadingCovers;
  function covers() {
    if (largeCovers) return largeCovers();
    if (!app.large || loadingCovers || !wide.matches || data.index !== "full" ||
        !["C","D","E"].includes(data.variant)) return;
    loadingCovers = import("./covers.js").then(module => {
      largeCovers = module.observeLargeCovers;
      largeCovers();
    }).catch(() => { loadingCovers = null; });
  }
  function sync() {
    layout.sync?.();
    covers();
  }
  const context = {app, wide, covers};
  const layouts = {B:mountIndex, D:mountReader, E:mountCabinet};
  wide.addEventListener("change", sync);

  function choose(key, initial = false) {
    if (key !== data.variant) {
      const first = !initial && scrollY &&
        document.elementFromPoint(innerWidth / 4, get("site").getBoundingClientRect().bottom + 88)?.closest(".record");
      layout.destroy?.();
      const gallery = key === "C" || key === "E" ? sheets.gallery : "";
      get("theme-css").textContent = gallery + (sheets[key] || "");
      data.variant = key;
      layout = layouts[key]?.(context) || {};
      sync();
      if (first) {
        layout.select?.(first);
        first.scrollIntoView({block:"start", behavior:"instant"});
      }
    }
    if (!initial) remember("variant", key);
    reflect();
  }

  mode.onclick = () => {
    close();
    data.theme = data.theme === "dark" ? "light" : "dark";
    remember("theme", data.theme);
    reflect();
  };
  picker.onclick = () => menu.hidden ? open() : close();
  menu.onclick = event => {
    const item = event.target.closest("[data-pick]");
    if (!choices.includes(item)) return;
    close();
    picker.focus({preventScroll:true});
    choose(item.dataset.pick);
  };
  const group = get("appearance");
  group.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.stopPropagation();
      close();
      picker.focus({preventScroll:true});
    }
    const i = choices.indexOf(event.target);
    const next = {ArrowUp:i - 1, ArrowDown:i + 1, Home:0, End:choices.length - 1}[event.key];
    if (next == null) return;
    event.preventDefault();
    if (menu.hidden) open();
    else choices[(next + choices.length) % choices.length].focus();
  });
  group.addEventListener("focusout", event => {
    if (event.relatedTarget && !group.contains(event.relatedTarget)) close();
  });
  document.addEventListener("pointerdown", event => {
    if (!menu.hidden && !group.contains(event.target)) close();
  });
  choose(data.initial || "A", true);
  delete data.initial;
  return {
    sync, covers,
    select: item => layout.select?.(item),
    position: (popup, anchor) => layout.position?.(popup, anchor),
  };
}

// In the book layout the full dialog scrolls. Keep the close control accessible
// even when the title is long enough to occupy most of a small screen.
let bookObserver;
export function bookDetail(dialog) {
  if (typeof ResizeObserver === "undefined") return;
  bookObserver?.disconnect();
  const title = get("detail-title");
  bookObserver = new ResizeObserver(() => {
    const height = title.offsetHeight;
    const pin = height <= Math.min(dialog.clientHeight * .3, 110);
    dialog.style.setProperty("--pin", pin ? "0px" : "auto");
    dialog.style.setProperty("--pinned-height", pin ? height + "px" : "0px");
  });
  bookObserver.observe(title);
  bookObserver.observe(dialog);
  dialog.onclose = () => { if (!dialog.open) bookObserver.disconnect(); };
}


function mountIndex({app}) {
  const list = get("results");
  list.insertAdjacentHTML("beforebegin", `<div id="columns">
        <button data-col="rank" data-sort="rank" class="sorted">排名<span>↑</span></button>
        <span>桌游</span>
        <button data-col="year" data-sort="-year">年份<span></span></button>
        <span class="player-heading">人数</span>
        <button data-col="time" data-sort="time" title="按最长时长排序">时长（分钟）<span></span></button>
        <button data-col="weight" data-sort="weight">重度<span></span></button>
        <button data-col="average" data-sort="-average">评分<span></span></button>
        <span class="topic-heading">机制 / 类别</span>
      </div>`);
  const header = list.previousElementSibling;
  let last;
  function sync() {
    const sort = app.sort;
    if (sort === last) return;
    last = sort;
    for (const button of header.querySelectorAll("[data-col]")) {
      const col = button.dataset.col;
      const sorted = sort.replace(/^-/, "") === col;
      const desc = sort.startsWith("-");
      button.classList.toggle("sorted", sorted);
      button.firstElementChild.textContent = sorted ? (desc ? "↓" : "↑") : "";
      const reverse = sorted ? !desc : ["year","average"].includes(col);
      button.dataset.sort = (reverse ? "-" : "") + col;
      button.title = "按" + (col === "time" ? "最长时长" : button.firstChild.textContent) + (reverse ? "降序" : "升序");
    }
  }
  return {sync, destroy:() => header.remove()};
}

function mountReader({app, wide, covers}) {
  const list = get("results");
  const pane = document.createElement("aside");
  pane.id = "reader";
  pane.setAttribute("aria-label", "所选桌游详情");
  document.querySelector("main").append(pane);
  let selected, marked, sequence, lastKey;
  function sync() {
    const result = app.result;
    if (sequence !== result?.sequence) selected = null;
    sequence = result?.sequence;
    const row = wide.matches && (result?.rows.find(item => item.id === selected) || result?.rows[0]);
    // Cached cards may be detached and reused on a different page or in another layout.
    const item = row ? list.querySelector('[data-id="' + row.id + '"]') : null;
    if (item !== marked) {
      marked?.removeAttribute("aria-current");
      item?.setAttribute("aria-current", "true");
      marked = item;
    }
    // A size filter may select a different edition of the same game.
    const key = row && row.id + "/" + (row.box?.[0] || "") + "/" + result.active.join();
    if (lastKey === key) return;
    lastKey = key;
    if (!row) return pane.replaceChildren();
    pane.innerHTML = reader(row, app.terms, result.active);
    app.decorate(pane);
    pane.scrollTop = 0;
    const cover = pane.querySelector("[data-pack]");
    if (cover) app.showCover(cover);
  }
  function select(item) {
    if (!wide.matches || !item || !app.result || data.library) return false;
    selected = +item.dataset.id;
    sync();
    covers();
    return true;
  }
  function navigate(event) {
    if (!wide.matches || data.library || !marked || !["ArrowDown","ArrowUp"].includes(event.key) ||
        event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector("dialog[open], #popup:not([hidden]), #variants:not([hidden])") ||
        event.target.matches("input,textarea,select") || event.target.isContentEditable) return;
    const next = event.key === "ArrowDown" ? marked.nextElementSibling : marked.previousElementSibling;
    if (!next) return;
    event.preventDefault();
    next.querySelector("h2 button").focus({preventScroll:true});
    select(next);
    next.scrollIntoView({block:"nearest"});
  }
  document.addEventListener("keydown", navigate);
  function destroy() {
    document.removeEventListener("keydown", navigate);
    marked?.removeAttribute("aria-current");
    pane.remove();
  }
  return {select, sync, destroy};
}

function mountCabinet({wide}) {
  const site = get("site");
  site.insertAdjacentHTML("afterbegin", `<div class="rail" aria-hidden="true">
      <svg viewBox="0 0 300 288" focusable="false">
        <defs>
          <pattern id="checks" width="102" height="102" patternUnits="userSpaceOnUse">
            <path d="M0 0h51v51H0zM51 51h51v51H51z" fill="currentColor"/>
          </pattern>
        </defs>
        <rect x="-51" y="204" width="408" height="153" fill="url(#checks)" transform="translate(0 14) rotate(-9 150 204)"/>
        <use href="#i-meeple" x="-23" y="42" width="158" height="158" color="var(--blue)" transform="rotate(-17 60 120)"/>
        <g transform="translate(168 27) rotate(18 64 64)">
          <rect width="128" height="128" rx="23" fill="currentColor"/>
          <g fill="var(--panel)">
            <circle cx="31" cy="31" r="11"/><circle cx="97" cy="31" r="11"/>
            <circle cx="64" cy="64" r="11"/>
            <circle cx="31" cy="97" r="11"/><circle cx="97" cy="97" r="11"/>
          </g>
        </g>
      </svg>
    </div>`);
  const rail = site.firstElementChild;
  function position(popup, anchor) {
    if (!wide.matches || !anchor.closest("#filters")) return;
    const rect = anchor.getBoundingClientRect();
    popup.style.left = (rail.offsetWidth + 12) + "px";
    popup.style.maxHeight = (innerHeight - 32) + "px";
    popup.style.top = Math.max(16, Math.min(rect.top, innerHeight - popup.offsetHeight - 16)) + "px";
  }
  return {position, destroy:() => rail.remove()};
}
