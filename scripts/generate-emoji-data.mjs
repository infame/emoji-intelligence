import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const source = "https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt";
const sha256 = "8f3735cda1f92a779d78af67cf86066bb1f07143dc22f2ac29394d9bc57ab21a";
const destination = new URL("../src/data/emoji-18.0.json", import.meta.url);

async function downloadRelease() {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Could not fetch emoji-test.txt: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const bytes = process.argv[2] ? await readFile(process.argv[2]) : await downloadRelease();
if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
  throw new Error("Unexpected SHA-256 for the Emoji 18.0 test data");
}

// The release groups each fully-qualified spelling with its listed variants.
const groups = [];
for (const line of bytes.toString("utf8").split("\n")) {
  const data = line.split("#", 1)[0].trim();
  if (!data) continue;
  const [points, status] = data.split(";").map((field) => field.trim());
  if (status === "component") continue;

  const codePoints = points.split(/\s+/).map((point) => Number.parseInt(point, 16));
  const spelling = String.fromCodePoint(...codePoints);
  if (status === "fully-qualified") {
    groups.push([spelling]);
    continue;
  }

  const group = groups.at(-1);
  if (
    !["minimally-qualified", "unqualified"].includes(status) ||
    spelling.replaceAll("\uFE0F", "") !== group?.[0].replaceAll("\uFE0F", "")
  ) {
    throw new Error(`Unexpected qualification group at ${points}`);
  }
  group.push(spelling);
}

const rows = groups.map((spellings) => "  " + JSON.stringify(spellings));
await writeFile(destination, "[\n" + rows.join(",\n") + "\n]\n");
console.log(`Generated ${groups.length} canonical groups for Emoji 18.0.`);
