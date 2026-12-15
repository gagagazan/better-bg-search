importScripts("/sql-wasm-browser.js");

let database;

function search(request) {
  const started = performance.now();
  let fromWhere;
  let params;
  if (request.dataset === "sample") {
    const column = request.players === "best" ? "best_two" : "recommended_two";
    fromWhere = "FROM games JOIN details USING (id) WHERE " + column
      + " = 1 AND max_minutes BETWEEN 1 AND ? AND (? = 0 OR is_expansion = 0)";
    params = [request.minutes, Number(request.exclude)];
  } else {
    fromWhere = "FROM games WHERE (? = '' OR instr(lower(name), lower(?)) > 0)"
      + " AND (? = 0 OR average >= ?)";
    params = [request.name, request.name, request.rating, request.rating];
  }
  const count = database.exec("SELECT count(*) " + fromWhere, params)[0].values[0][0];
  const rows = database.exec(
    "SELECT id, name " + fromWhere + " ORDER BY rank IS NULL, rank, id LIMIT 20", params,
  )[0]?.values ?? [];
  return {count, rows, sql: performance.now() - started};
}

self.onmessage = async ({data}) => {
  try {
    if (!database) {
      const SQL = await initSqlJs({wasmBinary: data.wasm});
      database = new SQL.Database(new Uint8Array(data.bytes));
    }
    const result = search(data);
    self.postMessage({...result, sequence: data.sequence, started: data.started});
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
