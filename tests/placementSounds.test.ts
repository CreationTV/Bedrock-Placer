import assert from "node:assert/strict";
import test from "node:test";
import { PLANT_BLOCKS } from "../src/agriculture.js";
import { BLOCK_REGISTRY } from "../src/registry.js";
import { placementSoundFor } from "../src/placementSounds.js";

test("all supported blocks have a native placement event and valid pitch interval", () => {
  const events = new Set<string>();
  for (const input of Object.keys(BLOCK_REGISTRY)) {
    const typeId = PLANT_BLOCKS[input] ?? input;
    const low = placementSoundFor(typeId, () => 0);
    const high = placementSoundFor(typeId, () => 1);
    assert.ok(low && high, typeId);
    assert.match(low.event, /^(place\.[a-z_.]+|block\.[a-z_]+\.place|random\.anvil_land)$/);
    assert.ok(low.volume > 0 && low.volume <= 1);
    assert.ok(low.pitch > 0 && high.pitch >= low.pitch && high.pitch <= 2);
    events.add(low.event);
  }
  assert.equal(events.size, 64);
  assert.equal(placementSoundFor("minecraft:air"), undefined);
});

test("place uses the block's event, volume and pitch rather than its breaking sound", () => {
  const sound = (s: string) => placementSoundFor("minecraft:" + s, () => 0.5);
  assert.deepEqual(sound("stone"), { event: "place.stone", volume: 1, pitch: 0.9 });
  assert.deepEqual(sound("oak_planks"), { event: "place.wood", volume: 1, pitch: 0.8 });
  assert.deepEqual(sound("glass"), sound("stone"));
  assert.deepEqual(sound("blue_terracotta"), sound("stone"));
  assert.deepEqual(sound("mud_bricks"), { event: "block.mud_bricks.place", volume: 0.3, pitch: 0.7 });
  assert.equal(sound("cherry_log")?.event, "place.cherry_wood");
  assert.equal(sound("copper_block")?.event, "place.copper");
  assert.equal(sound("iron_block")?.event, "place.iron");
  assert.equal(sound("white_wool")?.event, "place.cloth");
  assert.equal(sound("red_sand")?.event, "place.sand");
  assert.equal(sound("gravel")?.event, "place.gravel");
  assert.equal(sound("grass_block")?.volume, 0.8);
});
