import { inflateRawSync } from "node:zlib";

/** Reads the first sheet of an Excel (.xlsx) file into rows of text cells. Dates stay as Excel's day numbers; the importer turns them into dates. */
export function readXlsx(buffer: Buffer): string[][] {
  const files = unzip(buffer);
  const shared = files.get("xl/sharedStrings.xml");
  const strings = shared ? [...shared.toString("utf8").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1] ?? "")) : [];
  const sheetName = [...files.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")))[0];
  const sheet = sheetName ? files.get(sheetName) : undefined;
  if (!sheet) throw new Error("No sheet found in the file.");
  const rows: string[][] = [];
  for (const rowMatch of sheet.toString("utf8").matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cell of (rowMatch[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1] ?? "";
      const body = cell[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? "";
      const type = /\bt="([^"]*)"/.exec(attrs)?.[1] ?? "";
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "";
      let value = raw;
      if (type === "s") value = strings[Number(raw)] ?? "";
      else if (type === "inlineStr") value = textOf(body);
      else value = unescapeXml(raw);
      if (ref) cells[columnIndex(ref)] = value;
      else cells.push(value);
    }
    rows.push(Array.from(cells, (c) => c ?? ""));
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const columnIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

const unescapeXml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const textOf = (xml: string) => unescapeXml([...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1] ?? "").join(""));

/** A small zip reader: enough for the parts of an .xlsx file (stored or deflated entries). */
function unzip(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66_000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("This is not an Excel file.");
  const count = buf.readUInt16LE(end + 10);
  let pos = buf.readUInt32LE(end + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const size = buf.readUInt32LE(pos + 20);
    const nameLength = buf.readUInt16LE(pos + 28);
    const extraLength = buf.readUInt16LE(pos + 30);
    const commentLength = buf.readUInt16LE(pos + 32);
    const local = buf.readUInt32LE(pos + 42);
    const name = buf.toString("utf8", pos + 46, pos + 46 + nameLength);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (/^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(name)) files.set(name, method === 0 ? data : inflateRawSync(data));
    pos += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}
