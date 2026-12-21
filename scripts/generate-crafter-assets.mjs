// Original pixel art for the Enhanced Crafter, drawn from scratch as 16x16
// character maps. No vanilla image is copied, sampled, traced or recolored.
// This generator owns the enhanced_crafter textures, their terrain atlas entries
// and the art140 preview. Models, build scripts and package metadata stay untouched.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pngjs from "pngjs";

const { PNG } = pngjs;
const addonRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const rp = "packs/Placer_RP/";
function writeIfChanged(target, bytes) {
  let existing;
  try {
    existing = readFileSync(target);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (existing !== undefined && existing.equals(bytes)) return false;
  writeFileSync(target, bytes);
  return true;
}
const save = (path, png) => writeIfChanged(join(addonRoot, path), PNG.sync.write(png));
const newPng = (width, height) => new PNG({ width, height });

function put(img, x, y, rgb, alpha = 255) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = (rgb >> 16) & 255;
  img.data[i + 1] = (rgb >> 8) & 255;
  img.data[i + 2] = rgb & 255;
  img.data[i + 3] = alpha;
}

function get(img, x, y) {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

function fill(img, x0, y0, x1, y1, rgb) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(img, x, y, rgb);
}

// Palette: neutral slate casing, muted oak, copper-orange fittings, and a
// restrained dark-redstone-to-bright-red ramp for local state lighting.
const P = {
  "0": 0x121416, "1": 0x1d2022, "2": 0x2b2e31, "3": 0x3a3d41,
  "4": 0x4c5054, "5": 0x64686c, "6": 0x80858a, "7": 0xa3a8ad,
  "8": 0xcbd0d4,
  v: 0x0c0d0f, w: 0x15171a, x: 0x202326,
  o: 0x2e1e14, p: 0x49301f, q: 0x66462d, r: 0x835d3e,
  s: 0xa17857, t: 0xbd9878, u: 0xdac0a0,
  A: 0x5b2716, B: 0x7d351b, C: 0xa44923, D: 0xc75e2e,
  E: 0xe1763b, F: 0xf5934e, G: 0xffb66b, H: 0xffdca8,
  i: 0x2d090d, j: 0x471015, k: 0x641617, l: 0x811b18,
};

const LIT = {
  active: { i: 0x6e1116, j: 0xb51c1b, k: 0xec3323, l: 0xff6b3e },
  crafting: { i: 0x8f1718, j: 0xdf2a1e, k: 0xff6b37, l: 0xffe2a0 },
};

function render(rows, phase = "base") {
  const png = newPng(16, 16);
  if (rows.length !== 16) throw new Error("Expected 16 rows, got " + rows.length);
  for (let y = 0; y < 16; y++) {
    const row = rows[y];
    if (row.length !== 16) throw new Error(`Row ${y} has ${row.length} cells: ${row}`);
    for (let x = 0; x < 16; x++) {
      const ch = row[x];
      const lit = phase === "base" ? undefined : LIT[phase]?.[ch];
      const rgb = lit ?? P[ch];
      if (rgb === undefined) throw new Error(`Missing palette entry '${ch}' at ${x},${y}`);
      put(png, x, y, rgb);
    }
  }
  return png;
}

// One shared neutral-gray stone/metal casing. Only the 12x12 interior differs.
function grayShell(body) {
  if (body.length !== 12) throw new Error("Shell body must have 12 rows");
  const rows = ["0000000000000000", "0" + "6".repeat(13) + "5" + "0"];
  for (let y = 0; y < 12; y++) {
    if (body[y].length !== 12) throw new Error(`Shell body row ${y} has ${body[y].length} cells`);
    rows.push("0" + (y === 0 ? "6" : "5") + body[y] + (y === 0 ? "4" : "3") + "0");
  }
  rows.push("0" + "5" + "4".repeat(12) + "3" + "0");
  rows.push("0000000000000000");
  return rows;
}

// FRONT: neutral housing, copper-rimmed dark feed mouth, and a recessed
// redstone bus beneath it. The bus is dark maroon at rest and lights locally.
const FRONT_BODY = [
  "DE55555555DE",
  "BC44555544BC",
  "44FGGFFEDC44",
  "45EwvvvvvD43",
  "44DvvvvvvC44",
  "44CvvvvvvC44",
  "44CwvvvvwB44",
  "44ABCDDCBA44",
  "44444jk44444",
  "4C2jkllkj2C4",
  "DE33k33k33DE",
  "BC32kiik23BC",
];
const FRONT_ROWS = grayShell(FRONT_BODY);

// BACK: gray casing with a dark inset relay board. Two copper bus leads feed
// a hollow rectangular redstone trace; the centre stays dark and mechanical.
const BACK_BODY = [
  "DE55555555DE",
  "BC45555554BC",
  "442222222244",
  "44wjkllkjw44",
  "CDwkwxxwkwDC",
  "BCwkwxxwkwAB",
  "44wjkllkjw44",
  "442222222244",
  "443333333344",
  "444555555444",
  "DE44444444DE",
  "BC33333333BC",
];
const BACK_ROWS = grayShell(BACK_BODY);

// SIDE: stone-gray casing with slim copper rails around a louvered vent.
// A redstone conduit runs below the vent. West is the exact mirror of east.
const SIDE_BODY = [
  "DE55555555DE",
  "BC44555544BC",
  "4C33333333C4",
  "4C3wwwwww3C4",
  "4C44444444C4",
  "4C3wwwwww3C4",
  "4C44444444C4",
  "4C3wwwwww3C4",
  "4C34444443C4",
  "4CjkkllkkjC4",
  "DE44444444DE",
  "BC33333333BC",
];
const RIGHT_ROWS = grayShell(SIDE_BODY);
const LEFT_ROWS = RIGHT_ROWS.map((row) => [...row].reverse().join(""));

// BOTTOM: slate underside with a recessed service panel, copper octagonal
// mounting ring and a 4x4 redstone contact matrix at its centre.
const BOTTOM_BODY = [
  "DE55555555DE",
  "BC44444444BC",
  "443333333344",
  "443DFGGED344",
  "443FijjiE344",
  "443EjlljD344",
  "443DjlljC344",
  "443CijjiB344",
  "443CDEEDC344",
  "443333333344",
  "DE33333333DE",
  "BC33333333BC",
];
const BOTTOM_ROWS = grayShell(BOTTOM_BODY);

// TOP: a wooden 3x3 crafting tabletop. Each 4x4 cell is a recessed oak well.
// Four 2x2 copper corner brackets are the only metal on this face. A 4-pixel
// redstone status inlay sits in the front rim.
const CELL = ["ooop", "opqr", "oqrs", "prst"];
function makeTopRows() {
  const rows = [
    "GF" + "ttutttutttut" + "FE",
    "ED" + "ssrssstssrss" + "DC",
  ];
  for (let y = 2; y <= 13; y++) {
    const cellRow = (y - 2) % 4;
    rows.push("ts" + CELL[cellRow].repeat(3) + "qp");
  }
  rows.push("ED" + "rssrjkkjrsss" + "DC");
  rows.push("BC" + "oppooppooppo" + "BA");
  return rows;
}
const TOP_ROWS = makeTopRows();

const ROWS = {
  front: FRONT_ROWS, back: BACK_ROWS, left: LEFT_ROWS,
  right: RIGHT_ROWS, top: TOP_ROWS, bottom: BOTTOM_ROWS,
};
const NAMES = ["front", "back", "left", "right", "top", "bottom"];
const faces = { base: {}, active: {}, crafting: {} };
for (const phase of ["base", "active", "crafting"]) {
  for (const name of NAMES) faces[phase][name] = render(ROWS[name], phase);
}

for (const phase of ["base", "active", "crafting"]) {
  for (const name of NAMES) {
    const middle = phase === "base" ? "" : phase + "_";
    save(rp + `textures/blocks/enhanced_crafter_${middle}${name}.png`, faces[phase][name]);
  }
}

// Every base and state face is its own finished PNG. The atlas references that
// PNG directly so only the lit pixels glow; atlas-wide tint_color would recolor
// the whole face and must not be used for these keys.
const atlasPath = join(addonRoot, rp + "textures/terrain_texture.json");
const atlas = JSON.parse(readFileSync(atlasPath, "utf8"));
if (atlas.texture_name !== "atlas.terrain" || typeof atlas.texture_data !== "object" || atlas.texture_data === null) {
  throw new Error("textures/terrain_texture.json is not a terrain atlas");
}
for (const phase of ["base", "active", "crafting"]) {
  for (const name of NAMES) {
    const middle = phase === "base" ? "" : phase + "_";
    const key = `enhanced_crafter_${middle}${name}`;
    atlas.texture_data[key] = { textures: `textures/blocks/${key}` };
  }
}
writeIfChanged(atlasPath, Buffer.from(JSON.stringify(atlas, null, 2) + "\n", "utf8"));

// The inventory icon is an orthographic projection of the neutral base art:
// top, front (left half) and right side (darker), with no smoothing and a
// transparent silhouette outside the cube.
function makeIcon(size, base) {
  const png = newPng(size, size);
  const radius = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5 - size / 2) / radius;
    const v = (y + 0.5 - size / 2) / radius + 1;
    if (Math.abs(u) >= 1 || v < Math.abs(u) / 2 || v >= 2 - Math.abs(u) / 2) continue;
    const top = v < 1 - Math.abs(u) / 2;
    const side = u < 0;
    const tx = top ? v + u / 2 : side ? -u : 1 - u;
    const ty = top ? 1 + u / 2 - v : v - 1 + Math.abs(u) / 2;
    const i = Math.min(15, Math.max(0, Math.floor(tx * 16)));
    const j = Math.min(15, Math.max(0, Math.floor(ty * 16)));
    const tex = top ? base.top : side ? base.front : base.right;
    const rgb = get(tex, i, j).slice(0, 3);
    const light = top ? 1.08 : side ? 1.0 : 0.82;
    const r = Math.min(255, Math.round(rgb[0] * light));
    const g = Math.min(255, Math.round(rgb[1] * light));
    const b = Math.min(255, Math.round(rgb[2] * light));
    put(png, x, y, (r << 16) | (g << 8) | b);
  }
  return png;
}

const icon = makeIcon(32, faces.base);
save(rp + "textures/items/enhanced_crafter_icon.png", icon);

// ---------------------------------------------------------------------------
// art140 preview: 10x nearest-neighbour faces, local-light states and icon.
// No atlas tint is simulated because the new states carry their own lighting.
// ---------------------------------------------------------------------------
const GLYPHS = {
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  K: ["101", "101", "110", "101", "101"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "111", "101", "101"],
  N: ["101", "111", "111", "111", "101"],
  O: ["010", "101", "101", "101", "010"],
  P: ["110", "101", "110", "100", "100"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  V: ["101", "101", "101", "101", "010"],
  W: ["101", "101", "111", "111", "101"],
  " ": ["00", "00", "00", "00", "00"],
};

function textWidth(text, scale) {
  let cells = 0;
  for (let i = 0; i < text.length; i++) {
    cells += text[i] === " " ? 2 : 3;
    if (i < text.length - 1) cells += 1;
  }
  return cells * scale;
}

function drawText(img, text, x, y, scale, rgb) {
  for (let cx = 0; cx < text.length; cx++) {
    const glyph = GLYPHS[text[cx]];
    if (!glyph) throw new Error("Missing preview glyph: " + text[cx]);
    for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < glyph[gy].length; gx++) {
      if (glyph[gy][gx] !== "1") continue;
      fill(img, x + gx * scale, y + gy * scale, x + gx * scale + scale - 1, y + gy * scale + scale - 1, rgb);
    }
    x += ((text[cx] === " " ? 2 : 3) + 1) * scale;
  }
}

function blitScaled(dst, src, dx, dy, scale) {
  for (let sy = 0; sy < src.height; sy++) for (let sx = 0; sx < src.width; sx++) {
    const [r, g, b, a] = get(src, sx, sy);
    if (a === 0) continue;
    fill(dst, dx + sx * scale, dy + sy * scale, dx + (sx + 1) * scale - 1,
      dy + (sy + 1) * scale - 1, (r << 16) | (g << 8) | b);
  }
}

function drawPreview() {
  const tile = 160, gap = 16, margin = 24, labelGap = 8, labelHeight = 10, rowGap = 20;
  const cols = 5, rows = 4;
  const width = margin * 2 + cols * tile + (cols - 1) * gap;
  const height = margin * 2 + rows * (tile + labelGap + labelHeight) + (rows - 1) * rowGap;
  const img = newPng(width, height);
  fill(img, 0, 0, width - 1, height - 1, 0x17151c);
  const items = [
    { label: "FRONT", src: faces.base.front },
    { label: "BACK", src: faces.base.back },
    { label: "LEFT", src: faces.base.left },
    { label: "RIGHT", src: faces.base.right },
    { label: "TOP", src: faces.base.top },
    { label: "BOTTOM", src: faces.base.bottom },
    { label: "ICON", src: icon, scale: 5 },
    { label: "ACTIVE FRONT", src: faces.active.front },
    { label: "ACTIVE BACK", src: faces.active.back },
    { label: "ACTIVE LEFT", src: faces.active.left },
    { label: "ACTIVE RIGHT", src: faces.active.right },
    { label: "ACTIVE TOP", src: faces.active.top },
    { label: "ACTIVE BOTTOM", src: faces.active.bottom },
    { label: "CRAFTING FRONT", src: faces.crafting.front },
    { label: "CRAFTING BACK", src: faces.crafting.back },
    { label: "CRAFTING LEFT", src: faces.crafting.left },
    { label: "CRAFTING RIGHT", src: faces.crafting.right },
    { label: "CRAFTING TOP", src: faces.crafting.top },
    { label: "CRAFTING BOTTOM", src: faces.crafting.bottom },
    { label: "LOCAL GLOW", legend: true },
  ];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const col = index % cols, row = Math.floor(index / cols);
    const x = margin + col * (tile + gap);
    const y = margin + row * (tile + labelGap + labelHeight + rowGap);
    // Dark checkerboard behind every tile exposes the transparent icon edge.
    for (let py = 0; py < tile; py++) for (let px = 0; px < tile; px++) {
      const checker = (Math.floor(px / 16) + Math.floor(py / 16)) % 2 === 0;
      put(img, x + px, y + py, checker ? 0x24212b : 0x2b2733);
    }
    if (item.legend) {
      fill(img, x + 8, y + 8, x + tile - 9, y + tile - 9, 0x1b1922);
      fill(img, x + 8, y + 8, x + tile - 9, y + 8, 0x3a3546);
      fill(img, x + 8, y + 8, x + 8, y + tile - 9, 0x3a3546);
      const legendRows = [
        { text: "OFF", rgb: P.j, textRgb: 0xd9c7ae },
        { text: "ACTIVE", rgb: LIT.active.k, textRgb: 0xffb199 },
        { text: "CRAFTING", rgb: LIT.crafting.l, textRgb: 0xffe4a6 },
      ];
      for (let i = 0; i < legendRows.length; i++) {
        const entry = legendRows[i];
        const sy = y + 28 + i * 38;
        fill(img, x + 24, sy, x + 47, sy + 23, entry.rgb);
        fill(img, x + 24, sy, x + 47, sy, 0xffffff);
        fill(img, x + 24, sy + 23, x + 47, sy + 23, P["0"]);
        drawText(img, entry.text, x + 62, sy + 7, 2, entry.textRgb);
      }
    } else {
      blitScaled(img, item.src, x, y, item.scale ?? 10);
    }
    const tw = textWidth(item.label, 2);
    drawText(img, item.label, x + Math.floor((tile - tw) / 2), y + tile + labelGap, 2, 0xd9c7ae);
  }
  return img;
}

const artDir = join(addonRoot, "..", "art140");
mkdirSync(artDir, { recursive: true });
writeIfChanged(join(artDir, "enhanced_crafter_preview.png"), PNG.sync.write(drawPreview()));
process.stdout.write("Generated 6 base faces, 12 local-light state faces, direct atlas references, the 32x32 icon and art140 preview (unchanged files are left untouched).\n");
