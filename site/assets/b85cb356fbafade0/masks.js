// Two bits per record. Unknown is represented by neither bit being set, so
// excluding a condition only swaps the two masks. One entry is ~43 KB at 174k.
function empty(size) {
  return {yes:new Uint32Array(Math.ceil(size / 32)), no:new Uint32Array(Math.ceil(size / 32))};
}

// Build the ID lookup only when a saved game is needed. Sparse pages avoid
// sizing arrays by untrusted IDs from a link or backup. Zero means absent.
const lookups = new WeakMap();
export function position(data, id) {
  let pages = lookups.get(data);
  if (!pages) {
    pages = [];
    for (let i = 0; i < data.id.length; i++) {
      const game = data.id[i];
      (pages[game >>> 12] ??= new Uint32Array(4096))[game & 4095] = i + 1;
    }
    lookups.set(data, pages);
  }
  return (pages[id >>> 12]?.[id & 4095] || 0) - 1;
}

function build(data, test) {
  const n = data.id.length;
  const result = empty(n);
  if (test.ids) {
    const {yes, no} = result;
    for (const id of test.ids) {
      const i = position(data, id);
      if (i >= 0) yes[i >>> 5] |= 1 << (i & 31);
    }
    for (let k = 0; k < no.length; k++) no[k] = ~yes[k];
    if (n & 31) no[no.length - 1] &= 0xffffffff >>> (32 - (n & 31));
    return test.exclude ? {yes:no, no:yes, personal:true} : {yes, no, personal:true};
  }
  if (test.detail && !data.time && !data.extra) return result;
  // Every other row is unknown for a gameplay term, positive or negated.
  const packed = test.detail && data.extra;
  const length = packed ? packed.rows.length : n;
  for (let j = 0; j < length; j++) {
    const i = packed ? packed.rows[j] : j;
    const answer = test(packed || data, j);
    if (answer === true) result.yes[i >>> 5] |= 1 << (i & 31);
    else if (answer === false) result.no[i >>> 5] |= 1 << (i & 31);
  }
  return result;
}
function countBits(n) {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export class Masks {
  constructor(data) {
    this.data = data;
    this.cache = new Map();
    if (data.extra) {
      this.detailed = new Uint32Array(Math.ceil(data.id.length / 32));
      for (const i of data.extra.rows) this.detailed[i >>> 5] |= 1 << (i & 31);
    }
  }
  clearPersonal() {
    for (const [key, value] of this.cache) if (value.personal) this.cache.delete(key);
  }
  evaluate(node) {
    if (node.unboxed) {
      // Evaluate the query with unknown measurements first. Only undecided
      // games with actual editions need the more expensive same-edition test.
      const base = this.evaluate(node.unboxed);
      const yes = base.yes.slice(), no = base.no.slice();
      if (this.boxes !== this.data.box) {
        this.boxes = this.data.box;
        this.boxRows = Object.keys(this.boxes).map(Number);
      }
      for (const i of this.boxRows) {
        const k = i >>> 5, bit = 1 << (i & 31);
        if ((yes[k] | no[k]) & bit) continue;
        const answer = node(this.data, i);
        if (answer === true) yes[k] |= bit;
        else if (answer === false) no[k] |= bit;
      }
      return {yes, no};
    }
    if (node.word != null) {
      const hit = this.cache.get(node.word);
      if (hit) return hit;
      const mask = build(this.data, node);
      if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(node.word, mask);
      return mask;
    }
    if (!node.parts) return build(this.data, node);
    const first = this.evaluate(node.parts[0]);
    if (node.op === "not") return {yes:first.no, no:first.yes};
    // Never modify a cached operand.
    const yes = first.yes.slice(), no = first.no.slice();
    for (let j = 1; j < node.parts.length; j++) {
      const next = this.evaluate(node.parts[j]);
      if (node.op === "or") {
        for (let k = 0; k < yes.length; k++) {
          yes[k] |= next.yes[k];
          no[k] &= next.no[k];
        }
      } else {
        for (let k = 0; k < yes.length; k++) {
          yes[k] &= next.yes[k];
          no[k] |= next.no[k];
        }
      }
    }
    return {yes, no};
  }
  scan(test, offset, hits) {
    const {yes, no} = this.evaluate(test);
    let unknown = this.data.id.length, detailed = 0;
    for (let k = 0; k < yes.length; k++) {
      unknown -= countBits(yes[k] | no[k]);
      if (this.detailed) detailed += countBits(yes[k] & this.detailed[k]);
      for (let bits = yes[k]; bits; bits &= bits - 1) {
        hits.push(offset + k * 32 + 31 - Math.clz32(bits & -bits));
      }
    }
    return {unknown, detailed};
  }
}
