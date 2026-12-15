const dataset = new URL(location.href).searchParams.get("dataset") === "sample" ? "sample" : "catalog";
const isSample = dataset === "sample";
const form = document.querySelector("#filters");
const fields = form.querySelector("fieldset");
const status = document.querySelector("#status");
const results = document.querySelector("#results");

for (const name of ["name", "rating"]) {
  document.querySelector("#" + name + "-filter").hidden = isSample;
}
for (const name of ["players", "time", "expansion"]) {
  document.querySelector("#" + name + "-filter").hidden = !isSample;
}

const worker = new Worker("/search.js");
let sequence = 0;
const indexPath = "/" + dataset + ".sqlite";

function failed(message) {
  status.textContent = message;
  fields.disabled = true;
  document.body.dataset.error = "true";
}

function search(initial) {
  const started = initial ? 0 : performance.now();
  worker.postMessage({
    sequence: ++sequence,
    dataset,
    started,
    name: form.elements.namedItem("name").value.trim(),
    rating: Number(form.elements.namedItem("rating").value),
    players: form.elements.namedItem("players").value,
    minutes: Number(form.elements.namedItem("minutes").value) || 60,
    exclude: form.elements.namedItem("exclude").checked,
    ...initial,
  }, initial ? [initial.bytes, initial.wasm] : []);
}

worker.addEventListener("message", ({data}) => {
  if (data.error) {
    failed(data.error);
    return;
  }
  if (data.sequence !== sequence) return;
  status.textContent = data.count + " 款匹配";
  const entries = data.rows.map(([id, name]) => {
    const item = document.createElement("li");
    item.dataset.id = id;
    item.textContent = name;
    return item;
  });
  results.replaceChildren(...entries);
  fields.disabled = false;

  // A frame boundary after the DOM update lets Chromium paint the new results.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (data.sequence !== sequence) return;
    document.body.dataset.measurement = JSON.stringify({
      sequence,
      elapsed: performance.now() - data.started,
      sql: data.sql,
      count: data.count,
      ids: data.rows.map(([id]) => id),
      indexTransfer: performance.getEntriesByName(location.origin + indexPath)[0]?.transferSize,
    });
  }));
});
worker.addEventListener("error", (event) => failed(event.message));
form.addEventListener("submit", (event) => event.preventDefault());
form.addEventListener("input", () => search());

async function fetchBytes(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path + " 下载失败（HTTP " + response.status + "）");
  return response.arrayBuffer();
}

try {
  const [bytes, wasm] = await Promise.all([
    fetchBytes(indexPath),
    fetchBytes("/sql-wasm-browser.wasm"),
  ]);
  search({bytes, wasm});
} catch (error) {
  failed(error.message);
}
