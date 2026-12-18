// Original 16 px block faces. The inventory icon uses these same texels.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pngjs from "pngjs";

const { PNG } = pngjs;
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const rp = "packs/Placer_RP/";
const save = (path, png) => writeFileSync(join(root, path), PNG.sync.write(png));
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
function icon(size, backing = false) {
  const png = new PNG({ width: size, height: size });
  const radius = backing ? size * 0.414 : size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5 - size / 2) / radius;
    const v = (y + 0.5 - size / 2) / radius + 1;
    if (backing) pixel(png, x, y, shade(0x38393e, 1 - y / (size * 2)));
    if (Math.abs(u) >= 1 || v < Math.abs(u) / 2 || v >= 2 - Math.abs(u) / 2) continue;
    const top = v < 1 - Math.abs(u) / 2;
    const side = u < 0;
    const tx = top ? v + u / 2 : side ? u + 1 : u;
    const ty = top ? v - u / 2 : v - 1 + Math.abs(u) / 2;
    const i = Math.min(15, Math.floor(tx * 16));
    const j = Math.min(15, Math.floor(ty * 16));
    const tex = top ? faces.top : side ? faces.front : faces.right;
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
