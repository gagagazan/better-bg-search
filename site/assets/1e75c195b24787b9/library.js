const libraryCSS = "/* The editor occupies one existing results column. It has no effect on the\n   catalog or the optional themes until the user opens it. */\n#library,#manage {\n  --heading:650 22px/1.36 var(--ui);\n  --mark:color-mix(in srgb,var(--text) 6%,var(--paper));\n  font:400 15px/1.5 var(--ui);color:var(--text);\n}\n[data-variant=A] :is(#library,#manage) {--heading:900 24px/1.34 var(--song)}\n#library {\n  display:flex;flex-direction:column;position:sticky;top:var(--head);min-width:0;\n  max-height:calc(100dvh - var(--head));background:var(--paper);\n}\n#library :is(button,a):hover,#manage button:not(.primary,.danger):enabled:hover {color:var(--accent)}\n#library :is(button,a):focus-visible,#manage :is(button,a):focus-visible {outline-offset:-1px}\n#library .shelf-nav,#library .board-bar,#library .shelf-foot {\n  display:flex;align-items:center;gap:clamp(14px,1.55vw,25px);\n}\n#library .shelf-nav {flex:none;border-bottom:1px solid var(--rule);min-height:58px}\n.shelf-nav button {min-height:44px;align-self:stretch;position:relative}\n.shelf-nav [aria-pressed=true] {color:var(--accent);font-weight:600}\n.shelf-nav [aria-pressed=true]:after {content:\"\";height:2px;position:absolute;bottom:-1px;left:0;right:0;background:currentColor}\n.shelf-nav :is([data-action=backup],.save-copy) {margin-left:auto}\n.shelf-nav [data-action=backup] {color:var(--sub);font-size:14px}\n.shelf-nav .read-only:focus {outline:none}\n.shelf-nav .save-copy,.read-only {color:var(--accent);font-weight:550}\n.shelf-nav [data-action=close] {width:30px}\n.shelf-nav [data-action=close] .icon {width:21px;height:21px}\n.shelf-body {\n  min-height:0;overflow-y:auto;padding-bottom:12px;\n  overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--rule) transparent;\n}\n.shelf-body:has(.shelf-foot) {padding-bottom:0;scroll-padding-bottom:64px}\n.board-bar {min-height:72px;padding-block:8px}\n.board-bar button,.shelf-foot button {min-height:42px;gap:4px;font-size:14px}\n.board-bar [data-action=more] {width:30px;margin-left:-8px}\n.board-bar .switch-board,.library-title {\n  min-width:0;margin-right:auto;overflow-wrap:anywhere;text-align:left;white-space:normal;\n  font:var(--heading);letter-spacing:-.015em;\n}\n.board-bar .switch-board {gap:8px;justify-content:flex-start}\n.switch-board span {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;text-wrap:balance}\n.switch-board .icon {width:18px;height:18px}\n.board-description {\n  white-space:pre-wrap;overflow-wrap:anywhere;text-align:left;\n  margin:0 0 16px;color:var(--sub);font:400 15px/1.65 var(--ui);\n}\n.board-legend {display:flex;flex-wrap:wrap;gap:4px 16px;margin:0 0 12px;color:var(--sub);font-size:13px}\n.board-legend span {display:flex;align-items:center;gap:5px}\n.board-legend .icon {color:var(--accent)}\n.bands {--size:clamp(44px,calc((100dvh - var(--head) - 450px)/7),68px);--cell:calc(var(--size) + 8px)}\n.band {display:flex;align-items:stretch;border-bottom:1px solid var(--rule)}\n.band:first-child {border-top:1px solid var(--rule)}\n[data-group=\"0\"],[data-rank=\"0\"],[data-rank-label=\"0\"] {--ink:#d47863}\n[data-group=\"1\"],[data-rank=\"1\"],[data-rank-label=\"1\"] {--ink:#e3a575}\n[data-group=\"2\"],[data-rank=\"2\"],[data-rank-label=\"2\"] {--ink:#e6cb80}\n[data-group=\"3\"],[data-rank=\"3\"],[data-rank-label=\"3\"] {--ink:#a0bba3}\n[data-group=\"4\"],[data-rank=\"4\"],[data-rank-label=\"4\"] {--ink:#9daebe}\n[data-group=\"5\"],[data-rank=\"5\"],[data-rank-label=\"5\"] {--ink:#b7a9c3}\n.band h3,.rank-options button,.tier-fields label span {\n  background:color-mix(in srgb,var(--ink) 83%,var(--paper));color:#221f1d;\n  font:600 16px/1.3 var(--ui);margin:0;text-align:center;white-space:normal;overflow-wrap:anywhere;text-wrap:balance;\n}\n[data-theme=dark] :is(.band h3,.rank-options button,.tier-fields label span) {background:color-mix(in srgb,var(--ink) 38%,var(--paper));color:var(--text)}\n.band h3 {flex:none;width:clamp(68px,5.65vw,84px);display:flex;align-items:center;justify-content:center;padding:4px}\n.band h3.long-rank {font-size:13px}\n.band h3:has(button) {padding:0}\n.band h3 button {width:100%;align-self:stretch;padding:4px;white-space:normal;overflow-wrap:anywhere;text-wrap:balance}\n#library .band h3 button:hover {color:inherit;text-decoration:underline;text-underline-offset:3px}\n.band[data-group=\"6\"] {margin-top:14px;border-top:1px solid var(--rule)}\n.tier .band[data-group=\"6\"] h3,#manage .rank-options [data-rank=\"6\"] {background:var(--mark);color:var(--sub)}\n.tiles {\n  display:flex;flex-wrap:wrap;align-items:center;align-content:center;flex:1;min-width:0;\n  gap:10px;min-height:calc(var(--size) + 32px);padding:7px 12px;\n}\n.band.over {outline:2px solid var(--accent);outline-offset:-2px;background:var(--tint)}\n.band .insert {box-shadow:-3px 0 var(--accent)}\n.bands.list .tiles {padding:18px 0;gap:20px 12px;min-height:144px}\n.bands.list {--size:clamp(80px,6.6vw,110px)}\n.game-tile {\n  width:var(--cell);display:flex;flex-direction:column;gap:3px;align-self:flex-start;\n  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;\n}\n.game-tile[data-movable] {cursor:grab}\n.game-tile[data-movable]:active {cursor:grabbing}\n.game-tile[data-movable] .book-pic {touch-action:none}\n.book-pic {\n  display:grid;position:relative;place-items:center;width:var(--size);height:var(--size);\n  background:var(--tint);color:var(--accent);font:500 23px/1 var(--roman);\n}\n.book-pic img {position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}\n.book-pic.loaded {background:none}\n.book-pic.loaded span {display:none}\n.cloud-badge {\n  position:absolute;top:-3px;left:-3px;z-index:1;display:grid;place-items:center;\n  width:20px;height:20px;color:var(--accent);background:var(--surface);border-radius:50%;\n  box-shadow:0 0 0 1px color-mix(in srgb,var(--text) 14%,transparent);\n}\n.cloud-badge .icon {width:15px;height:15px;stroke-width:2.1}\n.floating-pic {\n  --size:52px;position:fixed;inset:0 auto auto 0;z-index:21;opacity:.85;\n  pointer-events:none;filter:drop-shadow(0 2px 5px #0003);\n}\n.book-name {display:block;max-width:100%;text-overflow:ellipsis;overflow:hidden;font:400 12px/1.4 var(--ui)}\n.list .book-name {font-size:14px;white-space:normal;text-wrap:balance;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}\n.list .game-tile {gap:6px}\n.list .game-tile:has(.book-review) {align-self:stretch}\n.list .game-tile:has(.book-review) .book-name {margin-block:auto}\n.book-review {display:flex;align-items:center;gap:3px;color:var(--accent);font:550 13px/1.15 var(--ui);font-variant-numeric:tabular-nums}\n.book-review .icon {width:14px;height:14px}\n:is(.book-review,.board-legend) .icon:has([href=\"#i-star\"]) {fill:currentColor}\n.book-review .icon+.icon {margin-left:4px;color:var(--sub)}\n.empty-note,#library .note,.shelf-foot {font-size:14px;color:var(--sub);text-wrap:pretty}\n.empty-note {padding:8px 0}\n.shelf-foot {padding-block:7px 12px;justify-content:space-between;background:var(--paper);position:sticky;bottom:0;z-index:2}\n.shelf-foot button,.reveal {color:var(--accent);min-height:42px}\n#library .shelf-foot:has([data-filter-mine]) {gap:5px;flex-wrap:wrap}\n@media (max-width:377px) {\n  .shelf-foot:has([data-filter-mine]) .icon {display:none}\n}\n.choose {display:flex;width:100%;justify-content:space-between;border-bottom:1px solid var(--line);min-height:48px;text-align:left;gap:12px;padding:8px 0}\n.choose span {overflow-wrap:anywhere;white-space:normal;min-width:0;margin-right:auto}\n.choose small {display:flex;gap:5px;align-items:center;color:var(--sub);font-size:14px}\n.choose .icon {width:16px;height:16px;color:var(--accent)}\n.list-dot {flex:none;width:9px;height:9px;border-radius:50%;background:var(--ink)}\n.board-rows:has(.list-dot) .choose>span:first-child {margin-left:21px}\n.picker input {margin-block:6px}\n#manage .picker .choose small {color:var(--sub);flex:none}\n.membership i:last-child {\n  display:grid;place-items:center;flex:none;width:19px;height:19px;border:1px solid var(--rule);border-radius:3px;\n}\n.membership[aria-checked=true] i:last-child {border-color:var(--accent);background:var(--accent)}\n.membership[aria-checked=false] .icon {visibility:hidden}\n.membership .icon {color:var(--surface);stroke-width:2.5}\n#picking {display:flex;position:sticky;top:var(--head);z-index:6;padding:8px 12px;align-items:center;\n  gap:12px;justify-content:space-between;background:var(--surface);border-bottom:1px solid var(--rule);font-size:14px}\n#picking span {white-space:nowrap;text-overflow:ellipsis;overflow:hidden}\n#picking button {color:var(--accent);height:32px;font-weight:550}\n[data-picking] #columns {top:calc(var(--head) + 49px)}\n#saved-note {\n  position:fixed;bottom:max(22px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:25;\n  background:var(--text);color:var(--paper);padding:11px 18px;max-width:min(90vw,490px);width:max-content;\n  display:flex;gap:20px;align-items:center;box-shadow:var(--shade);border-radius:var(--radius);font-size:14px;\n}\n#saved-note span {min-width:0;overflow-wrap:anywhere;max-height:5em;overflow:auto}\n#saved-note button {font-weight:550;text-decoration:underline;text-underline-offset:4px}\n#manage {width:475px}\n#manage .sheet-head {gap:12px;align-items:flex-start}\n#manage .sheet-head h2 {\n  font:var(--heading);text-wrap:balance;min-width:0;overflow-wrap:anywhere;margin-block:3px;\n  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;\n}\n#manage .sheet-body {padding-top:8px;overflow-wrap:anywhere}\n#manage .sheet-body h3 {margin:16px 0 8px;font:600 16px/1.5 var(--ui)}\n#manage .sheet-body>h3:first-child,#manage section>h3:first-child {margin-top:3px}\n#manage .close {flex:none}\n#manage section + section {border-top:1px solid var(--rule);margin-top:12px;padding-top:12px}\n#manage .subhead {display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:38px}\n#manage .subhead h3 {margin:0}\n#manage .subhead :is(button,span) {min-height:38px;display:flex;align-items:center;gap:4px;color:var(--accent);font-size:14px}\n#manage .subhead .icon {width:16px;height:16px}\n#manage .choose:last-child {border:0}\n#manage .choose:hover {background:var(--tint)}\n#manage .choose small {color:var(--accent);max-width:56%;overflow-wrap:anywhere;white-space:normal;text-align:right}\n#manage label {font-size:14px;white-space:normal;display:flex;align-items:center;gap:7px;justify-content:flex-start;min-height:36px}\n#manage :is(input:not([type=checkbox]),textarea,select) {\n  display:block;width:100%;min-width:0;padding:10px 11px;border:1px solid var(--rule);background:var(--paper);\n  font:400 16px/1.45 var(--ui);color:var(--text);border-radius:var(--radius);resize:vertical;\n}\n#manage :is(input,textarea,select):focus {border-color:var(--accent);outline:1px solid var(--accent);outline-offset:-1px}\n#manage .intro-label {margin-top:10px}\n#manage .intro-label span,#manage .tier-setup summary span,.label-head {color:var(--sub);font-size:13px}\n#intro-length {margin-left:auto;font-variant-numeric:tabular-nums}\n#manage :is(input,textarea)[aria-invalid=true] {border-color:currentColor}\n#manage .tier-setup summary span {margin-left:10px}\n.label-head {display:flex;align-items:center;justify-content:space-between;gap:12px}\n.label-head button {color:var(--accent);min-height:38px}\n.tier-fields {display:grid;gap:7px;margin-top:8px}\n#manage .tier-fields label {display:grid;grid-template-columns:78px 1fr}\n.tier-fields label span {display:grid;place-items:center;height:100%;font-size:14px;border-radius:var(--radius)}\n#manage .tier-fields input {padding-block:8px}\n.cloud-toggle {\n  display:grid;grid-template-columns:20px auto minmax(0,1fr) 34px;gap:7px;width:100%;min-height:46px;\n  white-space:normal;text-align:left;border-block:1px solid var(--line);padding-block:8px;\n}\n.cloud-toggle small {color:var(--sub);font-size:13px}\n.cloud-toggle::after {\n  content:\"\";height:20px;border-radius:10px;\n  background:radial-gradient(circle at 10px 50%,var(--surface) 6.5px,transparent 7.5px) var(--muted);\n}\n.cloud-toggle[aria-checked=true] {color:var(--accent)}\n.cloud-toggle[aria-checked=true]::after {\n  background:radial-gradient(circle at 24px 50%,var(--surface) 6.5px,transparent 7.5px) var(--accent);\n}\n#manage #share-link {margin-top:12px;font-size:14px}\n#manage .share-qr {width:fit-content;cursor:pointer;color:var(--sub)}\n#share-qr {margin:0;width:16px;height:16px;accent-color:var(--accent);cursor:pointer}\n#manage .actions {display:flex;align-items:center;flex-wrap:wrap;margin:14px 0 6px;gap:10px}\n#manage .actions :is(a,button) {min-height:42px;padding:0 14px;border:1px solid var(--rule);border-radius:var(--radius);font-size:14px;font-weight:500}\n.import-games {list-style:none;padding:0;margin:14px 0 0;--size:52px}\n.import-games li {display:flex;gap:14px;padding:13px 0;align-items:center;border-top:1px solid var(--rule)}\n.import-games .book-pic {flex:none;align-self:flex-start}\n.import-games p {margin-top:3px;line-height:1.55;white-space:pre-wrap}\n#manage .import-actions {flex:none;border-top:1px solid var(--rule);margin:0;padding:14px var(--pad);justify-content:flex-end}\n.import-actions small {margin-right:auto;color:var(--sub);font-size:13px}\n.review-head,.game-links,.review-submit {display:flex;align-items:center;gap:12px;font-size:14px}\n.review-head {margin-top:12px}\n.review-head output {color:var(--accent);font-weight:600;font-variant-numeric:tabular-nums}\n.review-head button {margin-left:auto;color:var(--sub);min-height:36px}\n.review-head button:disabled {visibility:hidden}\n.rating-scale {display:grid;grid-template-columns:auto repeat(10,minmax(0,1fr));align-items:center;touch-action:pan-y pinch-zoom;user-select:none}\n[data-rating=\"0\"] {font-size:14px;height:40px;padding-right:8px;color:var(--sub)}\n[data-rating=\"0\"][aria-checked=true] {color:var(--accent);font-weight:650;text-decoration:underline;text-underline-offset:5px}\n.review-star {position:relative;display:flex;align-items:center;justify-content:center;min-width:0}\n.review-star button {height:44px;flex:1;min-width:0}\n#manage .review-star .icon {position:absolute;pointer-events:none;color:var(--muted);width:96%;max-width:32px;height:auto;aspect-ratio:1;stroke-width:1.35}\n#manage .review-star .icon+.icon {color:var(--accent);fill:currentColor}\n.review-star[data-fill=empty] .icon+.icon {display:none}\n.review-star[data-fill=half] .icon+.icon {clip-path:inset(0 50% 0 0)}\n#manage .review-form label {margin-top:6px;justify-content:space-between}\n#review-length,#review-privacy {color:var(--sub);font-size:13px}\n#review-length {font-variant-numeric:tabular-nums}\n#review-privacy {margin-left:auto}\n.review-form:has([aria-invalid=true]) #review-length {color:#a13622}\n[data-theme=dark] .review-form:has([aria-invalid=true]) #review-length {color:#ffb297}\n.review-submit {gap:6px;margin:14px 0;flex-wrap:wrap}\n.review-submit button {min-height:40px;padding:0 18px;border-radius:var(--radius)}\n.game-links {border-top:1px solid var(--line);margin-top:16px;gap:4px 16px;flex-wrap:wrap}\n.game-links button {min-height:44px;color:var(--accent)}\n.game-links button:last-child {margin-left:auto}\n@media(max-width:400px) {\n  .game-links {font-size:13px;column-gap:10px}\n  [data-rating=\"0\"] {padding-right:4px;font-size:13px}\n}\n#manage .primary:is(a,button) {border-color:var(--accent);background:var(--accent);color:var(--surface)}\n#manage .primary:enabled:hover,#manage a.primary:hover {filter:brightness(.91)}\n#manage .danger,#manage [data-delete],.form-error,.warning,#manage [aria-invalid=true],#manage .intro-label:has(+ [aria-invalid=true]) #intro-length {color:#a13622}\n[data-theme=dark] :is(#manage .danger,#manage [data-delete],.form-error,.warning,#manage [aria-invalid=true],#manage .intro-label:has(+ [aria-invalid=true]) #intro-length) {color:#ffb297}\n.form-error,.warning,#manage .feedback:not(:empty) {text-wrap:pretty;font:400 14px/1.55 var(--ui);margin:8px 0}\n.form-error {padding-inline:var(--pad)}\n#manage .feedback {color:var(--accent)}\n.marker-label {display:flex;justify-content:space-between;align-items:center;margin-top:16px;font-size:14px}\n.marker-label output {font-size:13px;color:var(--sub)}\n.swatches {display:grid;grid-template-columns:repeat(8,minmax(0,1fr));margin-block:4px}\n.swatches button {position:relative;min-height:44px}\n.swatches button::before {\n  content:\"\";width:min(25px,74%);aspect-ratio:1;box-sizing:border-box;border-radius:50%;background:var(--ink);\n}\n.swatches [data-color=none]::before {\n  border:1px solid var(--muted);\n  background:linear-gradient(135deg,transparent 47%,var(--muted) 48% 52%,transparent 53%);\n}\n.swatches .icon {position:absolute;width:16px;height:16px;stroke-width:2.8;color:var(--surface)}\n.swatches :is([aria-pressed=false],[data-color=none]) .icon {visibility:hidden}\n.swatches button[aria-pressed=true]::before {outline:1.5px solid var(--ink);outline-offset:2px}\n@media (hover:hover) {\n  .swatches button[aria-pressed=false]:hover::before {outline:1px solid var(--rule);outline-offset:2px}\n}\n@media (max-width:355px) {\n  .review-submit button {padding-inline:12px}\n  .swatches {grid-template-columns:repeat(4,minmax(0,1fr))}\n}\n#manage .rank-options {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}\n#manage .rank-options button {min-height:46px;font-size:15px;padding:6px}\n#manage .rank-options [data-rank=\"6\"] {grid-column:1/-1;min-height:38px}\n#manage .rank-options button:hover {color:var(--text);outline:1px solid var(--accent);outline-offset:-1px}\n#manage .rank-options button[aria-pressed=true] {box-shadow:inset 0 0 0 2px var(--text)}\n#picture img {display:block;width:100%;height:auto;margin:14px 0}\n#manage #import-text {margin-top:10px}\n.table-picker {position:relative}\n.table-picker .icon {position:absolute;top:50%;right:12px;transform:translateY(-50%);pointer-events:none;color:var(--sub)}\n#manage #export-list {appearance:none;height:42px;padding:0 38px 0 11px;cursor:pointer;text-overflow:ellipsis}\n#manage .sheet-body[aria-busy=true] {cursor:progress}\n#manage .sheet-body[aria-busy=true] button {pointer-events:none;opacity:.55}\n.table-preview {list-style:none;padding:0;margin:14px 0;border-top:1px solid var(--rule)}\n.table-preview li {display:grid;grid-template-columns:minmax(0,1fr) 46px minmax(0,1.15fr);align-items:baseline;gap:8px;\n  padding:9px 0;font-size:14px;border-bottom:1px solid var(--rule);font-variant-numeric:tabular-nums}\n.table-preview li strong {color:var(--accent)}\n.table-preview li small {display:block;font-size:12px;color:var(--sub)}\n.table-preview li span:first-child {font-weight:500;text-wrap:balance}\n.table-preview li span:last-child {white-space:pre-wrap;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}\n#manage details {margin-top:18px}\n\n/* In the editor the text button is scoped to the visible destination.\n   The ellipsis keeps its own hit area and always opens the full menu. */\n.game-tools {\n  display:flex;align-items:center;justify-content:flex-end;gap:6px;\n  font:500 13px/1.3 var(--ui);z-index:1;pointer-events:none;\n}\n.game-tools button {pointer-events:auto;min-height:32px}\n.game-tools .assign {color:var(--accent);gap:3px;min-width:68px}\n.game-tools .assign span {overflow:hidden;text-overflow:ellipsis;max-width:54px}\n.game-tools .assign.joined {color:var(--sub)}\n.assign .icon {width:15px;height:15px;stroke-width:2}\n.game-tools .assign:is(:hover,:focus-visible) {color:var(--accent);text-decoration:underline;text-underline-offset:4px}\n#results .game-tools .quick {position:static;flex:none;color:var(--muted);background:none}\n#results .game-tools .quick:is(:hover,:focus-visible) {color:var(--accent);background:var(--tint)}\n#results .game-tools .quick .icon {width:19px;height:19px}\n[data-variant=A] .game-tools {position:absolute;grid-area:info;bottom:0;right:0}\n[data-variant=A][data-destination] .record .numbers {padding-right:112px}\nhtml[data-variant=B][data-destination] #collection :is(.record,#columns) {padding-right:117px}\n[data-variant=B] .game-tools {position:absolute;right:0;top:calc(50% - 16px)}\n[data-variant=B][data-destination] #columns:after {\n  position:absolute;right:38px;width:70px;text-align:center;font-size:13px;color:var(--muted);\n}\n[data-variant=B][data-destination=list] #columns:after {content:\"当前清单\"}\n[data-variant=B][data-destination=tier] #columns:after {content:\"当前榜单\"}\n[data-variant=D] .game-tools {position:absolute;grid-area:score;right:-5px;bottom:-4px}\n[data-variant=D][data-destination] .record .numbers {padding-right:64px}\n:is([data-variant=C],[data-variant=E]) .game-tools {\n  grid-area:4 / 1 / 5 / -1;justify-content:space-between;margin-top:3px;\n}\n:is([data-variant=C],[data-variant=E]) .assign {justify-content:start}\n:is([data-variant=C],[data-variant=E])[data-destination] .record .numbers {padding-right:0}\n:is([data-variant=C],[data-variant=E])[data-destination] .record .titles {padding-right:0}\n@media (max-width:610px) {\n  [data-variant=A][data-destination] .record .numbers {padding-right:0}\n  [data-variant=A][data-destination] .record .topics {padding-right:112px;min-height:25px}\n  [data-variant=A] .game-tools {grid-area:tags;bottom:-4px}\n}\n@media (max-width:720px) {\n  html[data-variant=B][data-destination] #collection :is(.record,#columns) {padding-right:0}\n  [data-variant=B][data-destination] #columns:after {content:none}\n  [data-variant=B] .game-tools {position:static;grid-area:2 / name-start / 3 / -1}\n  html[data-variant=B][data-destination] #collection .record {padding-block:9px 2px}\n}\n@media (max-width:480px),(min-width:901px) {\n  [data-variant=D][data-picking] .game-tools {position:static;grid-area:3 / name-start / 4 / score-end}\n  [data-variant=D][data-picking] .record .numbers {padding-right:0}\n}\n@media (min-width:901px) {\n  html[data-variant=D]:is([data-library],[data-picking]) .summary {\n    position:static;width:auto;height:auto;padding:0;background:none;border-bottom:0;\n  }\n  html[data-variant=D]:is([data-library],[data-picking]) #collection {padding-top:0}\n  html[data-variant=D][data-library=local] {--left:calc(50% - var(--edge))}\n  html[data-variant=D][data-library=shared] body {background:var(--paper)}\n}\n\n@media (min-width:961px) {\n  html[data-library] main.frame {\n    display:grid;grid-template-columns:minmax(0,1fr) minmax(380px,1fr);\n    column-gap:clamp(32px,5vw,96px);align-items:start;\n  }\n  html[data-library] #collection {min-width:0}\n  html[data-library] #reader {display:none}\n  html[data-library] #results {grid-template-columns:minmax(0,1fr)}\n  html[data-library]:is([data-variant=C],[data-variant=E]) #results {\n    grid-template-columns:repeat(auto-fit,minmax(min(158px,100%),1fr));gap:28px 18px;\n  }\n  html[data-library][data-variant=D] main.frame {padding-right:var(--edge);column-gap:var(--edge)}\n  html[data-library][data-variant=D] .record[aria-current] {background:none;box-shadow:none;border-color:var(--line)}\n  html[data-library][data-variant=D] .record[aria-current] h2 button {color:var(--text)}\n  html[data-library][data-variant=B] #collection :is(.record,#columns) {\n    grid-template-columns:minmax(51px,9%) 42px minmax(0,1fr) 0 minmax(46px,11%) minmax(89px,18%) 0 minmax(48px,11%) 0;\n    font-size:14px;\n  }\n  html[data-library][data-variant=B] :is(.record .year,.record .difficulty,.record .topics,#columns .topic-heading,#columns [data-col=year],#columns [data-col=weight]) {display:none}\n  html[data-library][data-variant=B] .titles {display:block;padding-right:10px}\n  html[data-library][data-variant=B] .titles h2 {font-size:15px}\n  html[data-library][data-variant=B] .record .cover {width:34px;height:34px}\n  html[data-library][data-variant=B] #columns [data-col=time] {font-size:0;gap:2px}\n  html[data-library][data-variant=B] #columns [data-col=time]:before {content:\"分钟\";font-size:13px}\n  html[data-library][data-variant=B] #columns [data-col=time] span {font-size:13px}\n  html[data-library=shared] main.frame {grid-template-columns:minmax(0,1fr);max-width:1000px}\n  html[data-library=shared] #collection {display:none}\n}\n@media (min-width:961px) and (max-width:1200px) {\n  html[data-library][data-variant=B] #collection :is(.record,#columns) {\n    grid-template-columns:46px 0 minmax(0,1fr) 0 42px 72px 0 42px 0;font-size:13px;\n  }\n  html[data-library][data-variant=B] .record .cover {display:none}\n  html[data-library][data-variant=B] .grade {font-size:15px}\n}\n@media (min-width:961px) and (max-width:1080px) {\n  html[data-library][data-variant=A] .record {--size:96px;--sp:12px;grid-template-areas:\"ord pic name score\" \"ord pic info info\" \"ord pic tags tags\"}\n  html[data-library][data-variant=A] .record>.links {display:none}\n  html[data-library][data-variant=A] .record .titles h2 {font-size:18px}\n  html[data-library][data-variant=A] .numbers {font-size:13px}\n}\n@media (min-width:961px) and (max-height:929px) {\n  #library .shelf-nav {min-height:46px}\n  .board-bar {min-height:58px;padding-block:3px}\n  .bands.tier {--size:clamp(38px,calc((100dvh - var(--head) - 290px)/7),56px)}\n  .tier .game-tile {width:clamp(100px,8.55vw,138px);flex-direction:row;text-align:left;gap:7px;justify-content:start}\n  .tier .book-pic {flex:none}\n  .tier .book-name {white-space:normal;text-wrap:balance;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}\n  .tier .tiles {min-height:calc(var(--size) + 14px);gap:8px;padding:6px 9px}\n  .tier .band[data-group=\"6\"] {margin-top:10px}\n  .band h3 {font-size:15px}\n}\n@media (max-width:960px) {\n  html[data-library] {overflow:hidden}\n  #library {\n    position:fixed;inset:0;z-index:12;height:100dvh;max-height:none;\n    padding:max(6px,env(safe-area-inset-top)) var(--edge) env(safe-area-inset-bottom);\n  }\n  #library .shelf-nav {min-height:52px;gap:clamp(12px,3.9vw,24px)}\n  #library .board-bar {gap:14px;min-height:62px}\n  #library .switch-board,#library .library-title {font-size:21px}\n  .shelf-nav [data-action=close] {width:28px}\n  .bands {--size:54px}\n  .band .tiles {padding:8px 6px;gap:9px 3px}\n  .band h3 {width:62px;font-size:15px}\n  .bands.list {--size:clamp(75px,18vw,105px)}\n  .bands.list .tiles {gap:17px 7px}\n  .band .empty-note {font-size:13px;padding-inline:6px}\n}\n@media (max-width:430px) {\n  #library .shelf-nav {gap:12px;font-size:14px}\n  #library .board-bar {gap:10px}\n  .board-bar [data-action=more] {margin-left:-5px;width:26px}\n  .band .tiles {padding:8px;gap:11px 6px}\n  .band .book-name {font-size:12px}\n  .list .book-name {font-size:13px}\n  .shelf-nav [data-action=backup] {font-size:13px}\n  .board-bar button,.shelf-foot button {font-size:14px}\n  .shelf-foot .how {font-size:13px}\n  #manage .actions :is(a,button) {padding:0 10px}\n}\n@media (max-width:359px) {\n  #library .shelf-nav {gap:9px;font-size:13px}\n  #library .board-bar {gap:9px}\n  #library .switch-board,#library .library-title {font-size:18px}\n  .band h3 {width:55px;font-size:14px}\n  .bands.list {--size:74px}\n  .bands.tier {--size:46px}\n  .board-bar .icon {width:16px;height:16px}\n  .board-bar [data-action=new] .icon {display:none}\n  .board-bar button {font-size:13px}\n}\n\n.list-order {\n  color:var(--sub);background:var(--paper);font:inherit;font-size:14px;\n  border:0;min-height:38px;cursor:pointer;field-sizing:content;\n}\n.list-order:hover {color:var(--accent)}\n.next-batch {height:1px}\n#review-tip {\n  position:fixed;z-index:100;pointer-events:none;width:max-content;max-width:min(280px,100vw - 16px);\n  padding:9px 12px;color:var(--text);background:var(--paper);border:1px solid var(--rule);\n  box-shadow:0 3px 14px #0002;font:14px/1.55 var(--ui);white-space:pre-wrap;overflow-wrap:anywhere;\n}\n@media(max-width:540px) {\n  #library .board-bar:has(.list-order) {flex-wrap:wrap;row-gap:0}\n  .board-bar:has(.list-order) .switch-board {flex-basis:100%}\n  .list-order {margin-right:auto}\n}\n";
import {orderedList, countGames, changeBoard, convertBoard, createBoard, groupOf, key, localCopy, mergeBackup, move, names, tierLabels} from "./collection.js";
import {forms} from "./library-forms.js";
import {resultControls} from "./library-controls.js";
import {escape, icon, number} from "./render.js";
import {personalWord} from "./query.js";

const tabs = {list:names.list,tier:names.tier};
const local = type => {
  try { return localStorage.getItem("bbgs-" + type); } catch { return null; }
};
function remember(type, value) {
  try { localStorage.setItem("bbgs-" + type,value); } catch {}
}

export function mountLibrary(app) {
  const style = document.createElement("style");
  style.textContent = libraryCSS;
  document.head.append(style);
  const get = id => document.getElementById(id);
  const root = document.documentElement, panel = get("library"), dialog = get("manage");
  const mine = get("mine"), picking = get("picking"), mobile = matchMedia("(max-width:960px)");
  let db, edit, controls, warning = "", preview;
  const cache = new Map(), visible = new Map();
  const ids = {list:local("list"), tier:local("tier")};
  let tab = local("tab") || "list", shared, target, drawID = 0, toastTimer;
  let opener, previousFocus;
  if (!Object.prototype.hasOwnProperty.call(tabs,tab)) tab = "list";
  const toast = document.createElement("div");
  toast.id = "saved-note";
  toast.setAttribute("role","status");
  toast.hidden = true;
  document.body.append(toast);
  // A shared board is self-contained. Only opening personal tools or saving
  // a copy needs the local database, which can be slow in embedded browsers.
  function connect(vault) {
    if (db) return;
    db = vault;
    if (db.temporary) warning = '<p class="warning">浏览器未允许本地保存。资料暂存在本页，请在离开前导出。</p>';
    edit = forms({db, sheet, guard, done, select, open, show, backup,
      rememberChoice(board) { if (panel.hidden && !target) select(board); }});
    controls = resultControls({edit, put, guard, decorate:app.decorate});
    db.listen(onStorage);
  }
  function syncControls() {
    if (!controls) return;
    if (target) controls.set(target.type,target);
    else if (shared || panel.hidden) controls.set(null);
    else controls.set(tab,current());
  }
  const transfer = {ordered, get db() { return db; }, sheet, guard, done, games, select, shareHost:app.shareHost,
    currentList:() => shared ? null : ids.list,
    async catalog(ids) { await resolve(ids); return cache; }};
  async function backup() { (await import("./transfer.js")).backup(transfer); }
  function coverObserver(root = null) {
    return new IntersectionObserver((entries,observer) => {
      for (const item of entries) if (item.isIntersecting) {
        observer.unobserve(item.target);
        app.showCover(item.target);
      }
    }, {root,rootMargin:"80px"});
  }
  const watcher = coverObserver();

  function flash(message, before, onUndo) {
    clearTimeout(toastTimer);
    toast.hidden = !message;
    if (!message) return;
    toast.replaceChildren();
    const text = document.createElement("span");
    text.textContent = message;
    toast.append(text);
    if (before) {
      const after = db.data;
      const undo = document.createElement("button");
      undo.textContent = "撤销";
      undo.onclick = guard(async () => {
        await db.save(before, after);
        onUndo?.();
        flash("已撤销");
      });
      toast.append(undo);
    }
    toastTimer = setTimeout(() => { toast.hidden = true; }, before ? 6000 : 3400);
  }
  function guard(action) {
    return async event => {
      if (event?.type === "submit") event.preventDefault();
      const error = dialog.querySelector(".form-error");
      if (error) error.hidden = true;
      try { await action(event); }
      catch (e) {
        if (!dialog.open) return flash(e.message);
        const out = dialog.querySelector(".form-error");
        out.hidden = false;
        out.textContent = e.message;
      }
    };
  }
  function done(message, before) {
    dialog.close();
    if (message) {
      get("detail").close();
      flash(message,before);
    }
  }
  function sheet(title, html) {
    flash("");
    dialog.innerHTML = '<div class="sheet-head"><h2 id="manage-title" title="' + escape(title) + '">' + escape(title) +
      '</h2><button class="close" aria-label="关闭">' + icon("close") + '</button></div>' +
      '<div class="form-error" role="alert" hidden></div><div class="sheet-body">' + warning + html + '</div>';
    if (!dialog.open) app.showModal(dialog);
    const body = dialog.querySelector(".sheet-body");
    body.scrollTop = 0;
    for (const b of body.querySelectorAll("[data-cancel]")) b.onclick = () => dialog.close();
    return body;
  }
  function select(board) {
    // Saving a game from a read-only link may target a different board type.
    // Keep the shared page unchanged until the user chooses to leave it.
    if (shared) return;
    tab = board.type;
    ids[tab] = board.id;
    if (target) target = null;
    visible.clear();
    remember("tab",tab);
    remember(tab, board.id);
    if (!panel.hidden) draw(true);
    pickBar();
  }
  function current() {
    if (shared) return shared;
    const boards = db.data.boards.filter(b => b.type === tab);
    return boards.find(b => b.id === ids[tab]) || boards[0];
  }
  function pickBar() {
    if (!target) {
      picking.hidden = true;
      delete root.dataset.picking;
      return;
    }
    picking.hidden = false;
    root.dataset.picking = "true";
    picking.innerHTML = '<span>添加到「' + escape(target.title) + '」</span><button>完成</button>';
    picking.querySelector("button").onclick = () => open(target.type);
  }
  function pick(board) {
    target = board;
    close(false);
    pickBar();
    window.scrollTo(0,0);
    get("query").focus({preventScroll:true});
  }
  function place() {
    const full = !panel.hidden && mobile.matches;
    get("site").inert = get("collection").inert = full;
    if (get("reader")) get("reader").inert = full;
    if (panel.hidden) delete root.dataset.library;
    else root.dataset.library = shared ? "shared" : "local";
    mine.setAttribute("aria-expanded",String(!panel.hidden));
    syncControls();
  }
  mobile.addEventListener("change", () => {
    place();
    if (shared && !mobile.matches) app.resumeSearch();
  });

  function open(type = tab) {
    if (panel.hidden) {
      opener = document.activeElement;
      previousFocus = window.scrollY;
    }
    tab = type;
    if (!shared) remember("tab", type);
    target = null;
    pickBar();
    panel.hidden = false;
    place();
    visible.clear();
    draw(true);
    if (!mobile.matches && shared) window.scrollTo(0,0);
    if (shared) panel.querySelector(".read-only").focus({preventScroll:true});
    else if (mobile.matches) panel.querySelector("button")?.focus({preventScroll:true});
  }
  function close(returnFocus = true, release = app.release) {
    stopDrag();
    hideTip();
    more?.disconnect();
    if (shared) {
      release();
      shared = null;
      tab = local("tab") || "list";
      if (!Object.prototype.hasOwnProperty.call(tabs,tab)) tab = "list";
    }
    watcher.disconnect();
    drawID++;
    panel.hidden = true;
    panel.replaceChildren();
    place();
    if (returnFocus) {
      if (mobile.matches) window.scrollTo(0,previousFocus || 0);
      (opener?.isConnected && opener !== document.body ? opener : mine).focus({preventScroll:true});
    }
  }

  function cacheRows(rows) {
    for (const row of rows) cache.set(row.id,{...row,title:row.display || row.name});
  }
  const placeholder = id => ({id,title:"BGG #" + id,missing:true});
  let retryTiles;
  async function resolve(requested, onPartial) {
    const missing = requested.filter(id => !cache.has(id));
    if (!missing.length) return;
    const {rows,partial} = await app.lookup(missing,false,onPartial);
    cacheRows(rows);
    // A partial reply can confirm a title but cannot prove a game is absent.
    if (!partial) for (const id of missing) if (!cache.has(id)) cache.set(id,placeholder(id));
  }
  async function games(board) {
    const all = board.groups.flat();
    await resolve(all);
    const out = new Map();
    await Promise.all(all.map(async id => {
      const game = cache.get(id) ?? placeholder(id);
      const cover = game.missing ? undefined : await app.coverURL(id,game.pack,undefined,"print");
      out.set(id,{...game,cover});
    }));
    return out;
  }
  // Allow for a slow mobile round trip before competing with a much larger
  // catalog download. A missing file or a rejected fetch falls back at once.
  async function briefly(request) {
    let timer;
    try {
      return await Promise.race([request,new Promise(resolve => { timer = setTimeout(resolve,3000); })]);
    } finally { clearTimeout(timer); }
  }
  let selection = 0;
  async function show(id) {
    const ticket = ++selection, board = shared;
    const shelf = cache.get(id)?.shelf;
    let row, quick;
    if (board && shelf != null && root.dataset.index !== "full") {
      // A visitor may tap a newly visible tile before its search columns
      // arrive. The picker already has a small file with the same details.
      quick = app.shelfRows(shelf).then(rows => rows?.find(r => r.id === id)).catch(() => null);
      if (mobile.matches && !root.dataset.index) row = await briefly(quick);
    }
    if (!row && ticket === selection && board === shared) {
      const lookup = app.resolve([id],true).then(rows => rows[0]);
      row = quick ? await Promise.race([quick.then(r => r || lookup),lookup]) : await lookup;
    }
    if (ticket !== selection || board !== shared) return;
    if (row) return app.showDetail(row);
    sheet("BGG #" + id, '<p>当前目录暂未收录这款游戏。导出和再次分享时仍会保留它。</p>' +
      '<div class="actions"><a href="https://boardgamegeek.com/boardgame/' + id +
      '" target="_blank" rel="noopener noreferrer">查看 BGG' + icon("ext") + '</a></div>');
  }
  function initials(title) {
    return title.split(/[\s:–-]+/).slice(0,2).map(word => Array.from(word)[0]).join("").toUpperCase();
  }

  async function previewImport(board,signal) {
    const ids = board.groups[0];
    signal.throwIfAborted();
    await resolve(ids);
    signal.throwIfAborted();
    if (document.querySelector("dialog[open]")) throw new Error("请先关闭当前弹窗，再预览清单。");
    const count = Object.keys(board.reviews ?? {}).length;
    const body = sheet("导入清单",
      '<h3>' + escape(board.title) + '</h3><p class="note">助手整理 · ' + ids.length + ' 款桌游' +
      (count ? ' · ' + count + ' 条短评' : '') + '</p><ol class="import-games">' +
      ids.map(id => {
        const {title,pack} = cache.get(id) ?? placeholder(id);
        const comment = board.reviews?.[id]?.comment;
        return '<li data-id="' + id + '"><span class="book-pic" aria-hidden="true" data-pack="' + (pack ?? "") +
          '"><span>' + escape(initials(title)) + '</span></span><div><strong>' + escape(title) + '</strong>' +
          (comment ? '<p dir="auto">' + escape(comment) + '</p>' : '') + '</div></li>';
      }).join("") + '</ol><div class="actions import-actions">' +
      (count ? '<small>短评不会随清单分享</small>' : '') +
      '<button data-cancel>取消</button><button class="primary">保存清单</button></div>');
    // This draft creates a new list. Its merge reads the latest vault only on confirmation.
    body.dataset.independentDraft = "";
    const actions = body.querySelector(".import-actions"), save = actions.querySelector(".primary");
    body.after(actions);
    const covers = coverObserver(body);
    for (const pic of body.querySelectorAll(".book-pic")) covers.observe(pic);
    dialog.addEventListener("close",function clearDraft() {
      // A previous close event can arrive after this dialog has reopened.
      if (dialog.open && body.isConnected) return;
      dialog.removeEventListener("close",clearDraft);
      covers.disconnect();
      if (body.isConnected) dialog.replaceChildren();
    });

    // Only the user's confirmation can open the vault or persist this draft.
    save.onclick = guard(async event => {
      if (!event.isTrusted || save.disabled) return;
      save.disabled = true;
      try {
        if (!db) connect(await app.storage());
        if (!dialog.open || !save.isConnected) return;
        if (db.temporary) throw new Error("浏览器未允许本地保存，请开启后重试。");
        const before = db.data;
        const {data,newBoards} = mergeBackup(before,{boards:[board],searches:[]});
        if (!newBoards) return done("已有相同的清单，已跳过");
        await db.save(data,before);
        if (!dialog.open || !save.isConnected) return;
        const added = data.boards[data.boards.length-1];
        done("已保存「" + added.title + "」",before);
        if (shared) close(false);
        select(added);
        if (panel.hidden) open("list");
      } finally { save.disabled = false; }
    });
  }

  const modes = {forward:"清单顺序 ↑",reverse:"清单顺序 ↓",high:"打分从高到低",low:"打分从低到高"};
  const preferences = new Map();
  function orderOf(board) {
    if (board?.type !== "list" || board === shared) return "forward";
    const mode = preferences.get(board.id) || local("order-" + board.id);
    return Object.prototype.hasOwnProperty.call(modes,mode) ? mode : "forward";
  }
  function ordered(board) {
    return orderedList(board,orderOf(board));
  }
  let manual, more;
  panel.onchange = event => {
    if (!event.target.matches(".list-order")) return;
    const id = current().id, mode = event.target.value;
    preferences.set(id,mode);
    remember("order-" + id,mode);
    visible.clear();
    draw(true);
    panel.querySelector(".list-order").focus({preventScroll:true});
  };

  function tile(id, cloud, review) {
    const game = cache.get(id), title = game?.title || "BGG #" + id;
    const info = game && !game.missing ? ' data-pack="' + (game.pack ?? "") + '"' : "";
    const scored = review?.rating !== undefined;
    const annotation = review ? '<span class="book-review">' +
      (scored ? icon("star") + review.rating : "") + (review.comment ? icon("review") : "") + '</span>' : "";
    const status = (cloud ? "，云评" : "") + (scored ? (shared ? "，清单作者评分 " : "，我的评分 ") + review.rating + " 分" : "") +
      (review?.comment ? "，有短评" : "");
    return '<button class="game-tile" data-id="' + id + '" data-game="' + id + '" draggable="' +
      (manual && tab === "list") + '"' + (manual ? ' data-movable' : '') + (review?.comment ? ' data-comment' : ' title="' + escape(title) + '"') + ' aria-label="' + escape(title) + status + '"' +
      (!game ? ' data-status="' + status + '"' : "") +
      (game ? "" : ' data-resolving') + '>' +
      '<span class="book-pic"' + info + '><span>' + escape(initials(title)) + '</span>' +
      (cloud ? '<i class="cloud-badge" title="云评">' + icon("cloud") + '</i>' : "") + '</span>' +
      '<span class="book-name">' + escape(title) + '</span>' + annotation + '</button>';
  }

  function fillTiles() {
    // Resolving names must not replace a focused tile, detach a drag target
    // or jump back to the top of a long collection.
    for (const tile of panel.querySelectorAll("[data-resolving]")) {
      const game = cache.get(+tile.dataset.game);
      if (!game) continue;
      delete tile.dataset.resolving;
      if (game.missing) continue;
      if (!tile.hasAttribute("data-comment")) tile.title = game.title;
      tile.setAttribute("aria-label",game.title + tile.dataset.status);
      delete tile.dataset.status;
      tile.querySelector(".book-name").textContent = game.title;
      const pic = tile.querySelector(".book-pic");
      pic.firstChild.textContent = initials(game.title);
      pic.dataset.pack = game.pack ?? "";
      if (game.thumb) pic.dataset.thumb = game.thumb;
      watcher.observe(pic);
    }
  }

  function actions(board) {
    if (shared) return '<div class="board-bar"><h2 class="library-title">' + escape(board.title) +
      '</h2><button data-action="share">' + icon("share") + '分享</button></div>';
    const mode = orderOf(board);
    const sort = board && tab === "list" ? '<select class="list-order" aria-label="清单排序">' +
      Object.entries(modes).map(([value,label]) => '<option value="' + value + '"' +
        (mode === value ? ' selected' : '') + '>' + label + '</option>').join("") + '</select>' : "";
    return '<div class="board-bar">' + (board ?
      '<button class="switch-board" title="切换' + names[tab] + '" data-action="switch">' +
      (board.color ? '<i class="list-dot" aria-hidden="true" data-tone="' + board.color + '"></i>' : "") + '<span>' + escape(board.title) +
      '</span>' + icon("down") + '</button>' : '<h2 class="library-title">我的' + names[tab] + '</h2>') +
      sort + '<button data-action="new">' + icon("plus") + '新建</button>' +
      (board ? '<button data-action="share">' + icon("share") + '分享</button>' +
       '<button aria-label="更多操作" title="更多操作" data-action="more">' + icon("more") + '</button>' : "") + '</div>';
  }

  function boardHTML(board, requested) {
    const tier = tab === "tier";
    const ranks = tierLabels(board);
    const groups = shared && tier ? board.groups.slice(0,-1) : board?.groups || (tier ? ranks.map(() => []) : [[]]);
    const total = board ? countGames(board) : 0;
    const clouds = new Set(board?.cloudIds);
    const description = !tier && board?.description ? '<p class="board-description">' + escape(board.description) + '</p>' : "";
    const marks = (shared && board.reviews ? '<span>' + icon("star") + '清单作者评分</span>' : "") +
      (clouds.size ? '<span>' + icon("cloud") + '云评</span>' : "");
    const legend = marks ? '<p class="board-legend">' + marks + '</p>' : "";
    const heading = i => {
      const rank = escape(ranks[i]);
      const editable = board && !shared && i < ranks.length - 1;
      const label = editable ? '<button data-action="labels" data-index="' + i + '" title="编辑档名" aria-label="编辑档名「' +
        rank + '」">' + rank + '</button>' : rank;
      return '<h3' + ([...ranks[i]].length > 4 ? ' class="long-rank"' : '') + '>' + label + '</h3>';
    };
    const renderGroup = (list,i) => {
      const limit = visible.get(i) || 80;
      const slice = list.slice(0,limit);
      requested.push(...slice);
      return '<div class="band" data-group="' + i + '">' + (tier ? heading(i) : "") +
        '<div class="tiles">' + slice.map(id => tile(id,clouds.has(id),board.reviews?.[id])).join("") +
        (!list.length && !tier ? '<span class="empty-note">' + (shared ? "清单里还没有游戏" :
          '从检索结果拖入游戏，或点加号添加。') + '</span>' : "") +
        (tier && slice.length < list.length ? '<button class="reveal" data-reveal="' + i + '">再看 ' +
          Math.min(80,list.length-slice.length) + ' 款</button>' : "") + '</div></div>';
    };
    return actions(board) + description + legend + '<div class="bands ' + tab + '">' + groups.map(renderGroup).join("") + '</div>' +
      (!tier && requested.length < total ? '<div class="next-batch"></div>' : "") +
      '<div class="shelf-foot">' +
        (shared ? '<span>' + number(total) + ' 款 · 点游戏查看详情</span>' :
          '<button data-action="pick">' + icon("plus") + '添加游戏</button>' +
          (board && !tier ? '<button data-filter-mine="' + escape(board.title) + '" title="检索清单「' + escape(board.title) +
            '」">' + icon("search") + '在当前结果中筛选</button>' : "") +
          (total ? '<button data-action="convert">' + (tier ? "复制并新建清单" : "复制并新建夯拉榜") + icon("right") + '</button>' :
            tier ? '<span class="how">' + (mobile.matches ? "点封面调整档位" : "拖动游戏或点封面调整档位") + '</span>' : "")) +
      '</div>';
  }

  function draw(reset = false) {
    syncControls();
    if (panel.hidden) return;
    stopDrag();
    const epoch = ++drawID;
    hideTip();
    more?.disconnect();
    const board = ordered(current());
    manual = !shared && orderOf(board) === "forward";
    const y = reset ? 0 : panel.querySelector(".shelf-body")?.scrollTop || 0;
    const requested = [];
    const nav = shared ?
      '<span class="read-only" tabindex="-1">分享的' + names[tab] + '</span><button data-action="copy" class="save-copy">存为副本</button>' :
      Object.entries(tabs).map(([id,name]) => '<button data-tab="' + id + '" aria-pressed="' + (tab===id) + '">' + name +
        '</button>').join("") + '<button data-action="backup">导入导出</button>';
    const content = boardHTML(board,requested);
    panel.innerHTML = '<nav class="shelf-nav" aria-label="我的桌游">' + nav +
      '<button aria-label="关闭我的桌游" data-action="close">' + icon("close") + '</button></nav>' +
      '<div class="shelf-body">' + warning + content + "</div>";
    const body = panel.querySelector(".shelf-body");
    body.scrollTop = y;
    watcher.disconnect();
    for (const pic of panel.querySelectorAll(".book-pic[data-pack]")) watcher.observe(pic);
    const marker = body.querySelector(".next-batch");
    if (marker) {
      const grid = body.querySelector(".tiles"), list = board.groups[0], clouds = new Set(board.cloudIds);
      let start = requested.length;
      more = new IntersectionObserver(([entry],observer) => {
        if (!entry.isIntersecting || epoch !== drawID || panel.hidden) return;
        observer.unobserve(marker);
        const batch = list.slice(start,start+80);
        const last = grid.lastElementChild;
        grid.insertAdjacentHTML("beforeend",batch.map(id => tile(id,clouds.has(id),board.reviews?.[id])).join(""));
        for (let el = last.nextElementSibling; el; el = el.nextElementSibling) {
          const pic = el.querySelector(".book-pic[data-pack]");
          if (pic) watcher.observe(pic);
        }
        start += batch.length;
        visible.set(0,start);
        hydrate(batch,epoch);
        if (start < list.length) observer.observe(marker);
        else marker.remove();
      },{root:body,rootMargin:"0px 0px 260px"});
      more.observe(marker);
    }
    hydrate(requested,epoch);
  }

  function hydrate(requested,epoch) {
    if (!requested.some(id => !cache.has(id))) return;
    const update = rows => {
      if (epoch !== drawID) return;
      cacheRows(rows);
      fillTiles();
    };
    const lookup = () => {
      if (epoch !== drawID) return;
      resolve(requested,update).then(() => {
        if (epoch !== drawID) return;
        fillTiles();
        if (requested.some(id => !cache.has(id))) retryTiles = epoch;
      }).catch(error => flash(error.message));
    };
    if (shared && preview && app.cardFiles && !root.dataset.index) {
      const batch = preview(requested.filter(id => !cache.has(id)),app.cardFiles,update);
      // Wider screens also expose the search bar, so search loads in parallel.
      if (batch && mobile.matches) return briefly(batch).then(lookup);
    }
    lookup();
  }

  async function put(board,id,{group,beforeID,title}) {
    const before = db.data;
    if (board) {
      board = before.boards.find(item => item.id === board.id);
      if (!board) return flash("这份资料已删除，请重新选择。");
    } else board = createBoard(tab,"我的" + names[tab]);
    const present = groupOf(board,id);
    if (group == null && present !== -1) {
      // The clicked result already carries its title. Never pair a stale
      // board with a newer database revision after an asynchronous lookup.
      return edit.game(board,id,title || cache.get(id)?.title || "BGG #" + id);
    }
    const next = move(board,id,group,beforeID);
    if (next === board) return;
    await db.save(changeBoard(before,next),before);
    const label = board.type === "tier" ? tierLabels(board)[group ?? board.groups.length - 1] : board.title;
    flash((present === -1 ? "已加入" : "已移到") + "「" + label + "」",before);
  }
  async function quick(id,title) {
    if (!title) { await resolve([id]); title = (cache.get(id) ?? placeholder(id)).title; }
    edit.quick(id,title);
  }
  function filter(name, negative = false, force, keep = false) {
    get("detail").close();
    if (!panel.hidden && (!keep || mobile.matches)) close(false);
    app.toggleFilter((negative ? "!" : "") + personalWord(name),"",force);
  }

  panel.onclick = guard(async event => {
    const button = event.target.closest("button");
    if (!button) return;
    const {action,tab:nextTab,filterMine,game,reveal} = button.dataset;
    const board = current();
    if (action === "close" || action === "back") return close();
    if (nextTab) return open(nextTab);
    if (filterMine) return filter(filterMine,false,true,true);
    if (reveal != null) {
      visible.set(+reveal,(visible.get(+reveal) || 80) + 80);
      return draw();
    }
    if (game) {
      if (shared) return show(+game);
      return edit.game(board,+game,button.querySelector(".book-name").textContent);
    }
    if (action === "share") return (await import("./transfer.js")).sharing(ordered(board),transfer);
    if (action === "copy") {
      if (!db) {
        button.disabled = true;
        try { connect(await app.storage()); }
        finally { button.disabled = false; }
        if (shared !== board) return;
      }
      const data = db.data, copy = localCopy(data.boards,{...board,id:key()});
      await db.save(changeBoard(data,copy),data);
      close(false);
      select(copy);
      open(copy.type);
      return flash("已存为本机副本");
    }
    if (shared) return;
    if (action === "backup") return backup();
    if (action === "new") return edit.nameForm(tab);
    if (action === "switch") return edit.choose(board);
    if (action === "more") return edit.more(board);
    if (action === "labels") return edit.editLabels(board,+button.dataset.index);
    if (action === "pick") {
      if (!board) return edit.nameForm(tab, null, null, pick);
      return pick(board);
    }
    if (action === "convert") {
      const before = db.data;
      const next = localCopy(before.boards,convertBoard(board));
      const previous = ids[next.type];
      await db.save(changeBoard(before,next),before);
      select(next);
      const result = next.type === "tier" ? "放入待排，原清单已保留" : "加入新清单，原榜单已保留";
      flash("已将 " + number(countGames(board)) + " 款" + result, before, () => {
        if (ids[next.type] !== next.id) return;
        ids[next.type] = previous;
        remember(next.type,previous || "");
        if (tab === next.type) select(board);
      });
    }
  });
  const tip = document.createElement("div");
  tip.id = "review-tip";
  tip.setAttribute("role","tooltip");
  tip.hidden = true;
  document.body.append(tip);
  let tipTimer, tipTile;
  function hideTip() {
    if (!tipTile) return;
    clearTimeout(tipTimer);
    tipTile?.removeAttribute("aria-describedby");
    tipTile = null;
    tip.hidden = true;
    tip.textContent = "";
  }
  function scheduleTip(tile) {
    hideTip();
    if (!tile || shared) return;
    tipTile = tile;
    tipTimer = setTimeout(() => {
      const rect = tile.getBoundingClientRect();
      tip.textContent = current().reviews[tile.dataset.game].comment;
      tile.setAttribute("aria-describedby",tip.id);
      tip.hidden = false;
      const left = rect.left + (rect.width-tip.offsetWidth)/2;
      const top = rect.top >= tip.offsetHeight+16 ? rect.top-tip.offsetHeight-8 : rect.bottom+8;
      tip.style.left = Math.max(8,Math.min(left,innerWidth-tip.offsetWidth-8)) + "px";
      tip.style.top = Math.max(8,Math.min(top,innerHeight-tip.offsetHeight-8)) + "px";
    },300);
  }
  panel.onpointerover = event => {
    const tile = event.target.closest("[data-comment]");
    if (event.pointerType === "mouse" && tile && !tile.contains(event.relatedTarget) && !event.buttons) scheduleTip(tile);
  };
  panel.onpointerout = event => {
    if (tipTile && !tipTile.contains(event.relatedTarget)) hideTip();
  };
  panel.addEventListener("focusin",event => scheduleTip(event.target.closest("[data-comment]:focus-visible")));
  panel.addEventListener("focusout",hideTip);
  panel.addEventListener("pointerdown",hideTip);
  window.addEventListener("scroll",hideTip,true);
  window.addEventListener("resize",hideTip);
  panel.oncontextmenu = event => {
    const tag = event.target.closest("[data-filter-mine]");
    if (!tag) return;
    event.preventDefault();
    filter(tag.dataset.filterMine,true,undefined,true);
  };
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || document.querySelector("dialog[open]") ||
        !get("popup").hidden || !get("suggestions").hidden || !get("variants").hidden) return;
    if (drag?.ghost) {
      event.preventDefault();
      cancelledDrag = {id:drag.id};
      stopDrag();
      return;
    }
    if (tipTile) return hideTip();
    if (!panel.hidden) close();
    else if (target) open(target.type);
  },true);

  const gameType = "application/x-bbgs-game";
  let hover, insertion;
  function highlight(element, x) {
    hover?.classList.remove("over");
    insertion?.classList.remove("insert");
    hover = element?.closest(".band");
    insertion = manual && element?.closest("[data-game]");
    if (insertion) {
      const rect = insertion.getBoundingClientRect();
      if (x > rect.x + rect.width/2) insertion = insertion.nextElementSibling?.closest("[data-game]");
    }
    hover?.classList.add("over");
    insertion?.classList.add("insert");
  }
  async function drop(id) {
    const lane = hover, before = insertion?.dataset.game;
    highlight(null);
    if (!lane || shared || !id) return;
    if (!manual && current()?.groups[0].includes(id)) return;
    await put(current(),id,{group:+lane.dataset.group,beforeID:before ? +before : undefined});
  }
  panel.ondragstart = event => {
    const tile = event.target.closest("[data-game]");
    hideTip();
    if (!manual || !tile?.draggable) return event.preventDefault();
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(gameType,tile.dataset.game);
  };
  panel.ondragover = event => {
    if (shared || !event.dataTransfer.types.includes(gameType)) return;
    event.preventDefault();
    highlight(event.target,event.clientX);
  };
  panel.ondragleave = event => { if (!panel.contains(event.relatedTarget)) highlight(null); };
  panel.ondrop = guard(event => {
    event.preventDefault();
    if (!event.dataTransfer.types.includes(gameType)) return;
    highlight(event.target,event.clientX);
    return drop(+event.dataTransfer.getData(gameType));
  });
  document.addEventListener("dragend", () => {
    highlight(null);
    mine.classList.remove("over");
  });
  // Tier moves stay in the page even when native HTML drag is unavailable.
  // On touch screens only covers start a drag, leaving captions scrollable.
  let drag, cancelledDrag, disarmClick = () => {};
  function stopDrag() {
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    drag.ghost?.remove();
    if (drag.tile.hasPointerCapture(drag.id)) drag.tile.releasePointerCapture(drag.id);
    drag = null;
    highlight(null);
  }
  // After a real drag ends, the browser can still emit one compatibility click at
  // the release point (not always on the captured source tile). Swallow only that
  // click; a new pointerdown or timeout disarms the guard before the next click.
  function swallowDragClick() {
    disarmClick();
    const cleanup = () => {
      window.removeEventListener("click", cancel, true);
      window.removeEventListener("pointerdown", cleanup, true);
      clearTimeout(timer);
      disarmClick = () => {};
    };
    const cancel = event => {
      if (!panel.contains(event.target) || !event.target.closest?.("[data-game]")) return;
      cleanup();
      event.stopImmediatePropagation();
      event.preventDefault();
    };
    const timer = setTimeout(cleanup, 400);
    disarmClick = cleanup;
    window.addEventListener("click", cancel, true);
    window.addEventListener("pointerdown", cleanup, true);
  }
  window.addEventListener("blur",stopDrag);
  panel.onlostpointercapture = event => {
    // On touch, the inner cover first yields implicit capture to its tile.
    if (event.pointerId === drag?.id && event.target === drag.tile) stopDrag();
  };
  // Holding still near the edge should let a game travel between the first
  // tier and a waiting list several screens away. The footer covers the
  // bottom of the scroll area, so use its visible edge as the boundary.
  function scrollDrag(now) {
    const t = drag;
    if (!t?.ghost) return;
    t.frame = 0;
    const top = t.body.getBoundingClientRect().top;
    const bottom = t.foot.getBoundingClientRect().top;
    const outside = Math.min(0,t.cy-top-40) + Math.max(0,t.cy-bottom+40);
    const speed = Math.min(1,Math.max(-1,outside/40));
    if (!speed) return;
    const before = t.body.scrollTop;
    t.body.scrollTop += Math.sign(speed) * Math.max(1,Math.abs(speed)*.78*Math.min(32,now-t.time));
    if (before === t.body.scrollTop) return;
    t.time = now;
    highlight(document.elementFromPoint(t.cx,t.cy),t.cx);
    t.frame = requestAnimationFrame(scrollDrag);
  }
  panel.onpointerdown = event => {
    const mouse = event.pointerType === "mouse";
    if (!manual || !event.isPrimary || event.button !== 0 || (mouse && tab !== "tier")) return;
    const tile = (mouse ? event.target : event.target.closest(".book-pic"))?.closest("[data-game]");
    if (!tile) return;
    cancelledDrag = null;
    stopDrag();
    if (mouse) tile.setPointerCapture(event.pointerId);
    drag = {tile, id:event.pointerId, x:event.clientX, y:event.clientY, mouse};
  };
  panel.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    if (drag.mouse && !(event.buttons & 1)) return stopDrag();
    const x = event.clientX, y = event.clientY;
    if (!drag.ghost) {
      if (Math.hypot(x-drag.x,y-drag.y) < 8) return;
      if (!drag.mouse) drag.tile.setPointerCapture(drag.id);
      const ghost = drag.tile.querySelector(".book-pic").cloneNode(true);
      ghost.classList.add("floating-pic");
      document.body.append(ghost);
      drag.ghost = ghost;
      drag.body = panel.querySelector(".shelf-body");
      drag.foot = panel.querySelector(".shelf-foot");
    }
    drag.ghost.style.transform = "translate(" + (x-26) + "px," + (y-(drag.mouse ? 26 : 64)) + "px)";
    highlight(document.elementFromPoint(x,y),x);
    drag.cx = x;
    drag.cy = y;
    if (!drag.frame) {
      drag.time = performance.now();
      drag.frame = requestAnimationFrame(scrollDrag);
    }
  };
  panel.onpointerup = panel.onpointercancel = guard(event => {
    if (cancelledDrag?.id === event.pointerId) {
      cancelledDrag = null;
      if (event.type !== "pointercancel") swallowDragClick();
      return;
    }
    if (drag?.id !== event.pointerId) return;
    const {tile,ghost} = drag;
    stopDrag();
    if (!ghost || event.type === "pointercancel") return;
    swallowDragClick();
    const hit = document.elementFromPoint(event.clientX,event.clientY);
    if (event.pointerType === "mouse" && mine.contains(hit)) return quick(+tile.dataset.game);
    highlight(hit,event.clientX);
    return drop(+tile.dataset.game);
  });

  function onStorage(external) {
    if (target) {
      target = db.data.boards.find(board => board.id === target.id);
      pickBar();
    }
    if (!shared) draw();
    if (external) {
      if (dialog.open && !dialog.querySelector("form, [data-independent-draft]")) dialog.close();
      flash("本机资料已在另一个页面更新");
    }
  }

  return {
    catalogReady() {
      if (retryTiles !== drawID || panel.hidden) return;
      retryTiles = undefined;
      fillTiles();
      hydrate([...panel.querySelectorAll("[data-resolving]")].map(tile => +tile.dataset.game),drawID);
    },
    toggle() { if (panel.hidden) open(); else close(); },
    connect, quick, filter, backup, previewImport, cardControls:(button,id) => controls?.decorate(button,id),
    async readShare(url) {
      try {
        const {readShareURL,previewCards} = await import("./share.js");
        const board = await readShareURL(url);
        if (!board || url !== location.href) return;
        dialog.close();
        get("detail").close();
        shared = board;
        preview = previewCards;
        open(board.type);
      } catch (error) {
        if (url !== location.href) return;
        if (shared) close(false);
        app.release();
        sheet("无法打开分享",'<p>' + escape(error.message) + '</p><div class="actions"><button data-cancel>回到检索</button></div>');
      }
    },
    // The search router owns history on this path, including delayed writes.
    leaveShare() { if (shared) close(false,app.resumeSearch); },
  };
}
