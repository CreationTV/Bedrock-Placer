// Original 16 px block faces. The inventory icon uses these same texels.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pngjs from "pngjs";

const { PNG } = pngjs;
const root = dirname(dirname(fileURLToPath(import.meta.url)));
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
const save = (path, png) => writeIfChanged(join(root, path), PNG.sync.write(png));
const pixel = (img, x, y, rgb) => img.data.writeUInt32BE(rgb * 256 + 255, (y * img.width + x) * 4);
function shade(rgb, light) {
  return [16, 8, 0].reduce((sum, shift) =>
    sum + (Math.min(255, Math.round(((rgb >> shift) & 255) * light)) << shift), 0);
}
const copper = [0x65332b, 0x8a4534, 0xa65437, 0xbc6543, 0xc9724a, 0xd77f53, 0xe89664, 0xffb87f];
const steel = [0x26252a, 0x39383e, 0x515157, 0x626268, 0x6c6c70, 0x7a7a7e, 0x949494, 0xb6b4ac];

function face(name) {
  const png = new PNG({ width: 16, height: 16 });
  const dot = (x, y, color) => pixel(png, x, y, color);
  // Fixed, low-contrast hammer marks shared across the seams.
  let seed = 577;
  function metal(palette, index) {
    seed = (seed * 16807) % 2147483647;
    return palette[index + (seed % 9 === 0 ? -1 : seed % 7 === 0 ? 1 : 0)];
  }
  function panel(x0, y0, x1, y1, palette, raised = true, mid = 4) {
    const light = raised ? 6 : 1, dark = raised ? 1 : 6;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const tone = y === y1 || x === x1 ? dark : y === y0 || x === x0 ? light : mid;
        dot(x, y, metal(palette, tone));
      }
    }
  }
  function stud(x, y) {
    dot(x, y, copper[7]); dot(x + 1, y, copper[4]);
    dot(x, y + 1, copper[3]); dot(x + 1, y + 1, copper[1]);
  }
  panel(0, 0, 15, 15, copper);
  if (name === "top" || name === "bottom") {
    panel(1, 1, 14, 14, copper, true, name === "top" ? 4 : 3);
    for (const x of [2, 12]) for (const y of [2, 12]) stud(x, y);
    return png;
  }
  panel(0, 4, 15, 11, steel, false);
  for (let x = 0; x < 16; x++) {
    dot(x, 3, metal(copper, 2));
    dot(x, 12, metal(copper, 6));
  }
  if (name === "front") {
    // A square copper collar and a deep, beveled outlet.
    panel(2, 2, 13, 13, steel);
    panel(3, 3, 12, 12, copper);
    panel(4, 4, 11, 11, steel, false);
    for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) {
      dot(x, y, y === 5 || x === 5 ? 0x100f14 : y === 10 ? 0x302b2e : 0x1d1b20);
    }
  } else if (name === "back") {
    for (const y of [6, 8]) for (let x = 5; x <= 10; x++) {
      dot(x, y, steel[0]); dot(x, y + 1, steel[5]);
    }
  } else {
    for (const x of [2, 12]) stud(x, 7);
  }
  return png;
}
const faces = {};
for (const name of ["front", "back", "left", "right", "top", "bottom"]) {
  faces[name] = face(name);
  save(rp + "textures/blocks/placer_" + name + ".png", faces[name]);
}

// Project the three visible faces, sampling at pixel centres with no smoothing.
// `oriented` selects the upright, chirally consistent camera used by the
// Destroyer icon; the default branch keeps the original Placer icon projection.
function icon(size, backing = false, artFaces = faces, oriented = false) {
  const png = new PNG({ width: size, height: size });
  const radius = backing ? size * 0.414 : size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5 - size / 2) / radius;
    const v = (y + 0.5 - size / 2) / radius + 1;
    if (backing) pixel(png, x, y, shade(0x38393e, 1 - y / (size * 2)));
    if (Math.abs(u) >= 1 || v < Math.abs(u) / 2 || v >= 2 - Math.abs(u) / 2) continue;
    const top = v < 1 - Math.abs(u) / 2;
    const side = u < 0;
    const tx = top ? v + u / 2 : side ? (oriented ? -u : u + 1) : (oriented ? 1 - u : u);
    const ty = top
      ? (oriented ? 1 + u / 2 - v : v - u / 2)
      : v - 1 + Math.abs(u) / 2;
    const i = Math.min(15, Math.floor(tx * 16));
    const j = Math.min(15, Math.floor(ty * 16));
    const tex = top ? artFaces.top : side ? artFaces.front : artFaces.right;
    const rgb = tex.data.readUInt32BE((j * 16 + i) * 4) >>> 8;
    pixel(png, x, y, shade(rgb, top ? 1.13 : side ? 1 : 0.77));
  }
  return png;
}
save(rp + "textures/items/placer_icon.png", icon(32));
const cover = icon(128, true);
save(rp + "pack_icon.png", cover);
save("packs/Placer_BP/pack_icon.png", cover);
save("preview.png", icon(256));

// ---------------------------------------------------------------------------
// Destroyer: the companion machine that lives in the same add-on. It shares the
// copper-and-steel pixel family with the Placer, but has its own silhouette and
// files: an open steel jaw with interlocking crusher teeth on the front, a rotor
// gear on top, louvered exhaust on the back and a copper direction arrow on both
// side faces. The arrow always points toward the front (north) face.
// ---------------------------------------------------------------------------
const destroyerFaces = {};

function destroyerFace(name) {
  const png = new PNG({ width: 16, height: 16 });
  const dot = (x, y, color) => pixel(png, x, y, color);
  let seed = 911;
  function metal(palette, index) {
    seed = (seed * 16807) % 2147483647;
    return palette[index + (seed % 9 === 0 ? -1 : seed % 7 === 0 ? 1 : 0)];
  }
  function panel(x0, y0, x1, y1, palette, raised = true, mid = 4) {
    const light = raised ? 6 : 1, dark = raised ? 1 : 6;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const tone = y === y1 || x === x1 ? dark : y === y0 || x === x0 ? light : mid;
        dot(x, y, metal(palette, tone));
      }
    }
  }
  function stud(x, y) {
    dot(x, y, copper[7]); dot(x + 1, y, copper[4]);
    dot(x, y + 1, copper[3]); dot(x + 1, y + 1, copper[1]);
  }
  function row(x0, x1, y, color) {
    for (let x = x0; x <= x1; x++) dot(x, y, color);
  }

  // The same beveled copper shell as the Placer.
  panel(0, 0, 15, 15, copper);

  if (name === "top") {
    panel(1, 1, 14, 14, copper, true, 4);
    for (const x of [2, 12]) for (const y of [2, 12]) stud(x, y);
    // A recessed steel crusher rotor with eight square teeth around a dark hub.
    for (let y = 2; y <= 13; y++) for (let x = 2; x <= 13; x++) {
      const dx = x - 7.5, dy = y - 7.5;
      const radius = Math.hypot(dx, dy);
      const tooth = Math.cos(Math.atan2(dy, dx) * 8) > 0.05;
      const outer = tooth ? 5.7 : 4.2;
      if (radius <= outer && radius >= 1.55) {
        const light = dx + dy < -1.2 ? 6 : dx + dy > 1.2 ? 3 : 4;
        dot(x, y, metal(steel, light));
      } else if (radius < 1.55) {
        dot(x, y, radius < 0.95 ? 0x151218 : steel[1]);
      }
    }
    // Hub pin highlight.
    dot(7, 7, steel[5]);
    return png;
  }

  if (name === "bottom") {
    panel(1, 1, 14, 14, copper, true, 3);
    for (const x of [2, 12]) for (const y of [2, 12]) stud(x, y);
    // Steel mounting plate with a dark drive socket and four copper rivets.
    panel(4, 4, 11, 11, steel, false, 3);
    for (const x of [4, 11]) for (const y of [4, 11]) {
      dot(x, y, copper[7]); dot(x + (x === 4 ? 1 : -1), y + (y === 4 ? 1 : -1), copper[2]);
    }
    panel(6, 6, 9, 9, steel, true, 2);
    for (let y = 7; y <= 8; y++) for (let x = 7; x <= 8; x++) dot(x, y, 0x17141a);
    // Eight small teeth notches on the socket rim.
    for (const [x, y] of [[7, 5], [8, 5], [7, 10], [8, 10], [5, 7], [5, 8], [10, 7], [10, 8]]) dot(x, y, steel[0]);
    return png;
  }

  if (name === "back") {
    panel(1, 1, 14, 14, copper, true, 4);
    // Recessed steel exhaust housing with two louvered vents.
    panel(3, 3, 12, 11, steel, true, 4);
    panel(4, 4, 11, 10, steel, false, 2);
    for (const y of [5, 8]) {
      row(5, 10, y, 0x151218);
      row(5, 10, y + 1, metal(steel, 5));
    }
    row(5, 10, 10, steel[1]);
    for (const [x, y] of [[3, 3], [12, 3], [3, 11], [12, 11]]) dot(x, y, steel[7]);
    return png;
  }

  if (name === "front") {
    panel(1, 1, 14, 14, copper, true, 4);
    // Raised steel jaw housing with a dark, recessed throat.
    panel(2, 2, 13, 13, steel, true, 5);
    for (let y = 4; y <= 11; y++) for (let x = 2; x <= 13; x++) {
      dot(x, y, y <= 5 ? 0x120f15 : y >= 10 ? 0x211a20 : 0x1a161c);
    }
    // Rivets on the upper jaw bar.
    for (const x of [3, 6, 9, 12]) { dot(x, 2, steel[7]); dot(x, 3, steel[2]); }
    // Three chunky upper fangs and three interleaving lower fangs. Each fang
    // tapers 3 px -> 2 px -> 1 px -> 1 px toward its tip.
    function fang(x0, upper) {
      const rows = upper
        ? [
            [[x0, steel[5]], [x0 + 1, steel[7]], [x0 + 2, steel[4]]],
            [[x0, steel[6]], [x0 + 1, steel[5]]],
            [[x0 + 1, steel[7]]],
            [[x0 + 1, steel[6]]],
          ]
        : [
            [[x0, steel[4]], [x0 + 1, steel[6]], [x0 + 2, steel[3]]],
            [[x0, steel[5]], [x0 + 1, steel[6]]],
            [[x0 + 1, steel[7]]],
            [[x0 + 1, steel[6]]],
          ];
      for (let i = 0; i < 4; i++) {
        const y = upper ? 4 + i : 11 - i;
        for (const [x, color] of rows[i]) dot(x, y, color);
      }
    }
    for (const x0 of [3, 7, 11]) fang(x0, true);
    for (const x0 of [2, 6, 10]) fang(x0, false);
    return png;
  }

  // Left and right sides: copper shell, recessed steel band and a bold copper
  // arrow pointing toward the front (north) face. On the right (east) face north
  // is to the right of the texture; on the left (west) face it is to the left.
  const mirror = name === "left";
  panel(0, 4, 15, 11, steel, false, 3);
  for (let x = 0; x < 16; x++) {
    dot(x, 3, metal(copper, 2));
    dot(x, 12, metal(copper, 6));
  }
  const arrow = [];
  // Shaft.
  for (let x = 3; x <= 7; x++) for (const y of [7, 8]) arrow.push([x, y]);
  // Filled triangular head with its base on column 8 and tip on column 12.
  for (let y = 4; y <= 11; y++) {
    const reach = 4 - Math.floor(Math.abs(y - 7.5));
    for (let x = 8; x <= 8 + reach; x++) arrow.push([x, y]);
  }
  const at = (x, y, color) => dot(mirror ? 15 - x : x, y, color);
  // Drop shadow down and toward the back of the block.
  for (const [x, y] of arrow) {
    const sy = y + 1;
    if (sy >= 4 && sy <= 11) at(x, sy, steel[1]);
  }
  // Beveled copper pixels: light upper edge, shaded lower edge.
  for (const [x, y] of arrow) {
    const level = y <= 5 ? (x === 12 ? 7 : 6) : y <= 8 ? (y === 7 ? 7 : 5) : 4;
    at(x, y, copper[level]);
  }
  // A single back rivet behind the arrow tail.
  at(1, 7, copper[7]); at(1, 8, copper[3]);
  return png;
}

for (const name of ["front", "back", "left", "right", "top", "bottom"]) {
  destroyerFaces[name] = destroyerFace(name);
  save(rp + "textures/blocks/destroyer_" + name + ".png", destroyerFaces[name]);
}
save(rp + "textures/items/destroyer_icon.png", icon(32, false, destroyerFaces, true));
