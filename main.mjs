import { readFileSync, writeFileSync, readdirSync } from "node:fs";

// Calling-code table from the brief: code, trunk flag (t = a trunk 0 after
// the code is dropped, n = none), allowed national-number lengths
// (6-9 as themselves, a = 10, b = 11). Italy (+39) keeps a leading 0.
const DATA =
  "1na 20t89a 27t9 30na 31t9 32t89 33t9 34n9 39n6789ab 40t9 41t9 44t9a " +
  "45n8 46t789 47n8 48n9 49t6789ab 51t89 52na 55tab 56n9 60t89a 61t9 " +
  "64t89a 65n8 66t89 81t9a 82t89a 84t9a 86tab 90ta 91ta 92t9a 94t9 " +
  "212t9 234t8a 254t9 351n9 353t789 380t9 420n9 852n8 886t89 966t9 971t89 972t89";

// Packed info per code: length bitmask (bit L set = length L allowed) << 2,
// Italy bit << 1, trunk bit. Two- and three-digit codes get flat tables.
const T2 = new Int32Array(100);
const T3 = new Int32Array(1000);
let info1 = 0;
for (const e of DATA.split(" ")) {
  let i = 0;
  let code = 0;
  while (e.charCodeAt(i) >= 48 && e.charCodeAt(i) <= 57)
    code = code * 10 + (e.charCodeAt(i++) - 48);
  let mask = 0;
  for (let j = i + 1; j < e.length; j++) {
    const c = e.charCodeAt(j);
    mask |= 1 << (c >= 97 ? c - 87 : c - 48);
  }
  const info = (mask << 2) | (code === 39 ? 2 : 0) | (e.charCodeAt(i) === 116 ? 1 : 0);
  if (code < 10) info1 = info;
  else if (code < 100) T2[code] = info;
  else T3[code] = info;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir)[0];
const raw = readFileSync(inDir + "/" + name);
// Plain Uint8Array views index a little faster than Buffers in the hot loop.
const buf = new Uint8Array(raw.buffer, raw.byteOffset, raw.length);
const len = buf.length;
// Worst case out is 8 bytes ("INVALID\n") for a 1-byte empty line.
const outRaw = Buffer.allocUnsafe(len * 4 + 64);
const out = new Uint8Array(outRaw.buffer, outRaw.byteOffset, outRaw.length);
const dig = new Uint8Array(64);

function invalid(op) {
  out[op] = 73; out[op + 1] = 78; out[op + 2] = 86; out[op + 3] = 65;
  out[op + 4] = 76; out[op + 5] = 73; out[op + 6] = 68; out[op + 7] = 10;
  return op + 8;
}

// The tail from the first letter or # must be exactly an extension:
// marker (x, ext, ext., extension, #, any letter case), blanks, 1-6
// digits, blanks, end of line.
function tail(i, e) {
  let j;
  const c = buf[i];
  if (c === 35 || (c | 32) === 120) {
    j = i + 1; // # or x
  } else if ((c | 32) === 101) {
    // e: must be ext, ext. or extension
    if (i + 2 >= e || (buf[i + 1] | 32) !== 120 || (buf[i + 2] | 32) !== 116)
      return false;
    j = i + 3;
    if (
      j + 5 < e &&
      (buf[j] | 32) === 101 && (buf[j + 1] | 32) === 110 &&
      (buf[j + 2] | 32) === 115 && (buf[j + 3] | 32) === 105 &&
      (buf[j + 4] | 32) === 111 && (buf[j + 5] | 32) === 110
    )
      j += 6; // extension
    else if (j < e && buf[j] === 46) j++; // ext.
  } else return false;
  while (j < e && (buf[j] === 32 || buf[j] === 9)) j++;
  let d = 0;
  while (j < e && buf[j] >= 48 && buf[j] <= 57) { j++; d++; }
  if (d === 0 || d > 6) return false;
  while (j < e && (buf[j] === 32 || buf[j] === 9)) j++;
  return j === e;
}

function line(s, e, op) {
  let n = 0; // digits collected
  let plus = 0;
  let bad = 0;
  let i = s;
  for (; i < e; i++) {
    const c = buf[i];
    if (c >= 48 && c <= 57) dig[n++] = c - 48;
    else if (c === 43) { if (plus || n) bad = 1; plus = 1; }
    else if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 || c === 40 || c === 41) {}
    else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) break;
    else bad = 1;
  }
  if (i < e && !bad && !tail(i, e)) bad = 1;
  if (bad || n === 0) return invalid(op);

  // International prefix: +, 00, 011, a lone trunk 0 (invalid), ten
  // digits starting 2-9 (North American), else code + national as-is.
  let a = 0;
  if (!plus) {
    if (dig[0] === 0) {
      if (n >= 2 && dig[1] === 0) a = 2;
      else if (n >= 3 && dig[1] === 1 && dig[2] === 1) a = 3;
      else return invalid(op);
    } else if (n === 10 && dig[0] >= 2) {
      out[op++] = 43;
      out[op++] = 49;
      for (let k = 0; k < 10; k++) out[op++] = dig[k] + 48;
      out[op++] = 10;
      return op;
    }
  }

  // Calling code: no code in the table prefixes another.
  const m = n - a;
  let clen;
  let info;
  if (m >= 1 && dig[a] === 1) { clen = 1; info = info1; }
  else if (m >= 2 && (info = T2[dig[a] * 10 + dig[a + 1]])) clen = 2;
  else if (m >= 3 && (info = T3[dig[a] * 100 + dig[a + 1] * 10 + dig[a + 2]])) clen = 3;
  else return invalid(op);

  let b = a + clen; // national part starts here
  if ((info & 1) && b < n && dig[b] === 0) b++; // drop one trunk 0
  const nl = n - b;
  if (nl < 6 || nl > 11 || !((info >> 2) & (1 << nl))) return invalid(op);
  const f = dig[b];
  if (clen === 1) { if (f < 2) return invalid(op); }
  else if (f === 0 && !(info & 2)) return invalid(op); // Italy keeps its 0

  out[op++] = 43;
  for (let k = a; k < a + clen; k++) out[op++] = dig[k] + 48;
  for (let k = b; k < n; k++) out[op++] = dig[k] + 48;
  out[op++] = 10;
  return op;
}

let op = 0;
let pos = 0;
while (pos < len) {
  let eol = buf.indexOf(10, pos);
  if (eol < 0) eol = len;
  let end = eol;
  if (end > pos && buf[end - 1] === 13) end--; // CR of a CR LF ending
  op = line(pos, end, op);
  pos = eol + 1;
}
writeFileSync(outDir + "/" + name.slice(0, -2) + "out", outRaw.subarray(0, op));
