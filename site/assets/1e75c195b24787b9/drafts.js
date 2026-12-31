// Merge only fields this editor touched. Never replace an entire stale record.
const names = {title:"名称",description:"简介",color:"颜色",comment:"短评",rating:"评分",labels:"档名"};
const equal = (a,b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");

export function mergeDraft(base, latest, draft) {
  const changes = {}, conflicts = [];
  for (const [key,value] of Object.entries(draft)) {
    if (equal(value,base[key])) continue;
    changes[key] = value;
    if (latest && !equal(latest[key],base[key]) && !equal(value,latest[key])) conflicts.push(key);
  }
  return {changes,conflicts};
}

function describe(fields, keys = Object.keys(fields)) {
  return keys.map(k => names[k]+"："+(fields[k] ?? "未设置")).join("\n");
}

// Require a second, explicit choice tied to the exact revision displayed.
// requestSubmit rechecks validation and reads the current inputs once more.
export function reconcile(form, base, latest, draft, revision, reload) {
  const {changes,conflicts} = mergeDraft(base,latest,draft);
  form.querySelector(".draft-conflict")?.remove();
  const confirmed = form.confirmedRevision === revision;
  delete form.confirmedRevision;
  if (latest && (!conflicts.length || confirmed)) return {...latest,...changes};
  const note = document.createElement("section");
  note.className = "draft-conflict";
  note.setAttribute("role","alert");
  note.textContent = latest ? "另一页已修改相同内容。新版如下\n"+describe(latest,conflicts) :
    "另一页已移除此记录，请先复制草稿。";
  const copy = document.createElement("textarea");
  copy.readOnly = true;
  copy.setAttribute("aria-label","我的草稿");
  copy.value = describe(draft);
  note.append(copy);
  function action(label,run) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = run;
    note.append(button);
  }
  action("复制草稿",async () => {
    copy.focus();
    copy.select();
    try { await navigator.clipboard.writeText(copy.value); }
    catch { document.execCommand("copy"); }
  });
  if (latest) {
    action("使用新版",reload);
    action("保留我的修改",() => {
      form.confirmedRevision = revision;
      try { form.requestSubmit(); } finally { delete form.confirmedRevision; }
    });
  }
  form.append(note);
  note.scrollIntoView({block:"nearest"});
  return null;
}
