// A uniform slot across the entire catalog keeps small and large shelves fair.
export function locateShelf(sizes, slot) {
  for (let group = 0; group < sizes.length; group++) {
    if (slot < sizes[group]) return {group,index:slot};
    slot -= sizes[group];
  }
  throw new RangeError("抽取位置超出书架范围");
}

export function unpackShelf(columns) {
  if (!Array.isArray(columns?.id)) return;
  const rows = columns.id.map(() => ({}));
  for (const [key,values] of Object.entries(columns)) {
    if (key === "__proto__" || !values || typeof values !== "object") return;
    for (let i = 0; i < rows.length; i++) {
      if (values[i] !== undefined) rows[i][key] = values[i];
    }
  }
  return rows;
}
