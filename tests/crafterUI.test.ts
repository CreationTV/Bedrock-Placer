/**
 * Enhanced Crafter player UI tests.
 *
 * These tests run the compiled UI module against an in-memory fake of
 * `@minecraft/server-ui` and a stateful fake engine. They verify that the UI
 * only reads snapshots and delegates every mutation through `act`, then calls
 * `read()` again before showing anything else.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import type { Player } from "@minecraft/server";
import type { CrafterAction, CrafterView } from "../src/crafterUI.js";

interface FakeStack {
  typeId: string;
  amount: number;
  nameTag?: string;
}

interface TestView {
  locked: boolean;
  grid: (FakeStack | undefined)[];
  templates: (FakeStack | undefined)[];
  disabled: boolean[];
  result?: FakeStack;
  inventory: (FakeStack | undefined)[];
}

interface FakeButton {
  text: string;
  iconPath?: string;
}

interface FakeForm {
  titleText: string;
  bodyParts: string[];
  buttons: FakeButton[];
}

type ShowOutcome = number | undefined | Error | Promise<number | undefined>;

interface TestHost {
  forms: FakeForm[];
  queue: ShowOutcome[];
}

const FAKE_SERVER_UI_URL = "crafter-ui-test:fake-server-ui";
const FAKE_SERVER_UI = [
  "const host = () => globalThis.__crafterUiTestHost;",
  "export class ActionFormData {",
  "  constructor() { this.form = { titleText: '', bodyParts: [], buttons: [] }; }",
  "  title(text) { this.form.titleText = String(text); return this; }",
  "  body(text) { this.form.bodyParts.push(typeof text === 'string' ? text : JSON.stringify(text)); return this; }",
  "  button(text, iconPath) {",
  "    const entry = { text: String(text) };",
  "    if (iconPath !== undefined) entry.iconPath = iconPath;",
  "    this.form.buttons.push(entry);",
  "    return this;",
  "  }",
  "  show(player) {",
  "    host().forms.push(this.form);",
  "    const next = host().queue.shift();",
  "    if (next === undefined) return Promise.resolve({ canceled: true, selection: undefined });",
  "    if (next instanceof Error) return Promise.reject(next);",
  "    if (next && typeof next.then === 'function') {",
  "      return next.then((selection) => selection === undefined ? { canceled: true, selection: undefined } : { canceled: false, selection });",
  "    }",
  "    return Promise.resolve({ canceled: false, selection: next });",
  "  }",
  "}",
].join("\n");

const host: TestHost = { forms: [], queue: [] };
(globalThis as unknown as { __crafterUiTestHost: TestHost }).__crafterUiTestHost = host;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@minecraft/server-ui") {
      return { url: FAKE_SERVER_UI_URL, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === FAKE_SERVER_UI_URL) {
      return { format: "module", source: FAKE_SERVER_UI, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { showCrafterUI } = await import("../src/crafterUI.js");

function resetHost(): void {
  host.forms.length = 0;
  host.queue.length = 0;
}

function createView(): TestView {
  return {
    locked: false,
    grid: Array<FakeStack | undefined>(9).fill(undefined),
    templates: Array<FakeStack | undefined>(9).fill(undefined),
    disabled: Array<boolean>(9).fill(false),
    inventory: Array<FakeStack | undefined>(36).fill(undefined),
  };
}

function stack(typeId: string, amount: number, nameTag?: string): FakeStack {
  const created: FakeStack = { typeId, amount };
  if (nameTag !== undefined) created.nameTag = nameTag;
  return created;
}

function snapshot(view: TestView): CrafterView {
  const copyStack = (entry: FakeStack | undefined): FakeStack | undefined =>
    entry === undefined ? undefined : Object.freeze({ ...entry });
  const out = {
    locked: view.locked,
    grid: Object.freeze(view.grid.map(copyStack)),
    templates: Object.freeze(view.templates.map(copyStack)),
    disabled: Object.freeze([...view.disabled]),
    result: copyStack(view.result),
    inventory: Object.freeze(view.inventory.map(copyStack)),
  };
  return Object.freeze(out) as unknown as CrafterView;
}

async function flush(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}

function formAt(index: number): FakeForm {
  const form = host.forms[index];
  assert.ok(form, `缺少第 ${index + 1} 个表单`);
  return form;
}

function bodyOf(form: FakeForm): string {
  return form.bodyParts.join("\n");
}

function textsOf(form: FakeForm): string[] {
  return form.buttons.map((button) => button.text);
}

const ICON = {
  lock: "textures/ui/crafter_lock",
  unlock: "textures/ui/crafter_unlock",
  empty: "textures/ui/crafter_slot_empty",
  filled: "textures/ui/crafter_slot_filled",
  disabled: "textures/ui/crafter_slot_disabled",
  inventory: "textures/ui/crafter_inventory",
  close: "textures/ui/crafter_close",
  take: "textures/ui/crafter_take",
  putOne: "textures/ui/crafter_put_one",
  putStack: "textures/ui/crafter_put_stack",
} as const;

const ICON_PATH = /^textures\/ui\/(?:crafter_|mfb_crafter_)[a-z0-9_]+$/;
const PNG_SIGNATURE = "89504e470d0a1a0a";

/** Read PNG signature and IHDR dimensions using only Node's Buffer. */
function pngDimensions(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  assert.ok(bytes.length >= 24, `PNG 过短：${file}`);
  assert.equal(bytes.subarray(0, 8).toString("hex"), PNG_SIGNATURE, `不是 PNG：${file}`);
  assert.equal(bytes.subarray(12, 16).toString("ascii"), "IHDR", `缺少 IHDR：${file}`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function assertButtonIconsResolve(form: FakeForm): void {
  for (const button of form.buttons) {
    if (button.iconPath === undefined) continue;
    if (!button.iconPath.startsWith("textures/ui/")) {
      // Item previews may reference only the checked-in vanilla allowlist;
      // unknown IDs fall back to the addon's own generic icon.
      assert.match(
        button.iconPath,
        /^textures\/(?:items|blocks)\/[a-z0-9_/]+$/,
        `按钮“${button.text}”的原版权重贴图路径必须来自白名单`,
      );
      const uiSource = readFileSync(resolve(process.cwd(), "src", "crafterUI.ts"), "utf8");
      assert.ok(
        uiSource.includes(`"${button.iconPath}"`),
        `按钮“${button.text}”引用了白名单之外的贴图：${button.iconPath}`,
      );
      continue;
    }
    assert.match(button.iconPath, ICON_PATH, `按钮“${button.text}”只应引用本插件自绘 UI 图标`);
    const file = resolve(process.cwd(), "packs", "Placer_RP", `${button.iconPath}.png`);
    assert.ok(existsSync(file), `按钮“${button.text}”引用的图标未落盘：${button.iconPath}`);
    const png = pngDimensions(file);
    assert.equal(png.width, 16, `${button.iconPath} 宽度应为 16`);
    assert.equal(png.height, 16, `${button.iconPath} 高度应为 16`);
  }
}

function iconsOf(form: FakeForm): (string | undefined)[] {
  return form.buttons.map((button) => button.iconPath);
}

const HOME_ICONS: (string | undefined)[] = [
  ICON.lock,
  "textures/items/iron_ingot",
  "textures/items/gold_ingot",
  ICON.empty,
  ICON.disabled,
  "textures/blocks/cobblestone",
  ICON.empty,
  ICON.empty,
  ICON.empty,
  ICON.empty,
  ICON.inventory,
  "textures/items/iron_pickaxe",
  undefined,
  ICON.close,
];

const LOCKED_ICONS: (string | undefined)[] = [
  ICON.unlock,
  "textures/items/iron_ingot",
  "textures/blocks/planks_oak",
  ICON.disabled,
  ICON.empty,
  "textures/items/gold_ingot",
  ICON.empty,
  ICON.empty,
  ICON.empty,
  ICON.empty,
  ICON.inventory,
  "textures/items/gold_ingot",
  undefined,
  ICON.close,
];

function cr(p: string): string {
  return resolve(process.cwd(), "packs", "Placer_RP", p);
}

function readRpJson<T>(relative: string): T {
  return JSON.parse(readFileSync(cr(relative), "utf8")) as T;
}

function assertPngSize(texturePath: string, width: number, height: number): void {
  const file = resolve(process.cwd(), "packs", "Placer_RP", `${texturePath}.png`);
  assert.ok(existsSync(file), `纹理未落盘：${texturePath}`);
  const png = pngDimensions(file);
  assert.equal(png.width, width, `${texturePath} 宽度`);
  assert.equal(png.height, height, `${texturePath} 高度`);
}

function walkControls(
  node: unknown,
  visit: (key: string, value: Record<string, unknown>) => void,
): void {
  if (Array.isArray(node)) {
    for (const item of node) walkControls(item, visit);
    return;
  }
  if (node === null || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      visit(key, value as Record<string, unknown>);
    }
    walkControls(value, visit);
  }
}

function asPlayer(): Player {
  return {} as Player;
}

test("locked view shows all nine templates, zero stock, disabled slots, result and inventory read-only", async () => {
  resetHost();
  const state = createView();
  state.locked = true;
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.templates[1] = stack("minecraft:oak_planks", 1);
  state.grid[1] = stack("minecraft:oak_planks", 12);
  state.disabled[2] = true;
  state.templates[4] = stack("minecraft:gold_ingot", 1);
  state.grid[4] = stack("minecraft:gold_ingot", 3);
  state.result = stack("minecraft:gold_ingot", 2);
  state.inventory[0] = stack("minecraft:iron_ingot", 5);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      return undefined;
    },
  );
  await flush();

  assert.equal(reads, 1);
  assert.equal(actions.length, 0);
  assert.equal(host.forms.length, 1);
  const form = formAt(0);
  const body = bodyOf(form);
  assert.equal(form.titleText, "增强型合成器 · 已锁定");
  assert.match(body, /状态：已锁定（仅可查看与解锁）/);
  assert.match(body, /\[1\] 铁锭｜库存 0/);
  assert.match(body, /\[2\] 橡木木板｜库存 12/);
  assert.match(body, /\[3\] 空位｜已停用/);
  assert.match(body, /\[4\] 空位｜已启用/);
  assert.match(body, /\[5\] 金锭｜库存 3/);
  assert.match(body, /合成结果：金锭 ×2/);
  assert.match(body, /背包：已用 1\/36 格，共 5 件物品/);
  assert.deepEqual(textsOf(form), [
    "解锁并编辑",
    "铁锭×0",
    "橡木木板×12",
    "空位·停",
    "空位",
    "金锭×3",
    "空位",
    "空位",
    "空位",
    "空位",
    "背包一览",
    "合成结果：金锭 ×2",
    "背包 1/36格：铁锭×5",
    "关闭",
  ]);
  assert.deepEqual(iconsOf(form), LOCKED_ICONS);
  assertButtonIconsResolve(form);
});

test("lock and unlock call act once each and every response comes from a fresh read", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(0, 0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      if (action.kind === "lock") state.locked = true;
      if (action.kind === "unlock") state.locked = false;
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 3);
  assert.equal(reads, 3);
  assert.deepEqual(actions, [{ kind: "lock" }, { kind: "unlock" }]);
  assert.equal(formAt(0).titleText, "增强型合成器 · 未锁定");
  assert.equal(textsOf(formAt(0))[0], "锁定配方");
  assert.equal(iconsOf(formAt(0))[0], ICON.lock);
  assert.equal(textsOf(formAt(0)).length, 14);
  assert.equal(formAt(1).titleText, "增强型合成器 · 已锁定");
  assert.equal(textsOf(formAt(1)).length, 14);
  assert.equal(textsOf(formAt(1))[0], "已完成：已锁定配方，现在仅可查看与解锁。");
  assert.equal(iconsOf(formAt(1))[0], ICON.unlock);
  assert.match(bodyOf(formAt(1)), /【已完成】已锁定配方，现在仅可查看与解锁。/);
  assert.equal(formAt(2).titleText, "增强型合成器 · 未锁定");
  assert.equal(textsOf(formAt(2))[0], "已完成：已解锁配方，现在可以放取物品并编辑空格。");
  assert.equal(iconsOf(formAt(2))[0], ICON.lock);
  assert.equal(textsOf(formAt(2)).length, 14);
  assert.match(bodyOf(formAt(2)), /【已完成】已解锁配方，现在可以放取物品并编辑空格。/);
  assertButtonIconsResolve(formAt(1));
  assertButtonIconsResolve(formAt(2));
});

test("unlocked overview lays out lock, nine slots and inventory with clear stock-zero labels", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.grid[0] = stack("minecraft:iron_ingot", 12);
  state.templates[1] = stack("minecraft:gold_ingot", 1);
  state.disabled[3] = true;
  state.templates[4] = stack("minecraft:cobblestone", 1);
  state.grid[4] = stack("minecraft:cobblestone", 5);
  state.result = stack("minecraft:iron_pickaxe", 1);
  state.inventory[0] = stack("minecraft:iron_ingot", 10);
  state.inventory[10] = stack("minecraft:coal", 20);

  host.queue.push(undefined);
  showCrafterUI(asPlayer(), () => snapshot(state), () => undefined);
  await flush();

  const form = formAt(0);
  const texts = textsOf(form);
  assert.equal(form.titleText, "增强型合成器 · 未锁定");
  assert.deepEqual(texts, [
    "锁定配方",
    "铁锭×12",
    "金锭×0",
    "空位",
    "空位·停",
    "圆石×5",
    "空位",
    "空位",
    "空位",
    "空位",
    "背包一览",
    "合成结果：铁镐 ×1",
    "背包 2/36格：铁锭×10、煤炭×20",
    "关闭",
  ]);
  assert.deepEqual(iconsOf(form), HOME_ICONS);
  assertButtonIconsResolve(form);
  const body = bodyOf(form);
  assert.match(body, /状态：未锁定（可放取物品并编辑空格）/);
  assert.match(body, /\[1\] 铁锭｜库存 12/);
  assert.match(body, /\[2\] 金锭｜库存 0/);
  assert.match(body, /\[3\] 空位｜已启用/);
  assert.match(body, /\[4\] 空位｜已停用/);
  assert.match(body, /\[5\] 圆石｜库存 5/);
  assert.match(body, /合成结果：铁镐 ×1/);
  assert.match(body, /背包：已用 2\/36 格，共 30 件物品/);
});

test("item labels favor custom name tags, localize common items, and fall back for unknown IDs", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:light_blue_wool", 1);
  state.templates[1] = stack("minecraft:dark_oak_planks", 1);
  state.templates[2] = stack("minecraft:stripped_spruce_log", 1);
  state.templates[3] = stack("minecraft:iron_pickaxe", 1);
  state.templates[4] = stack("minecraft:diamond_sword", 1);
  state.templates[5] = stack("minecraft:netherite_chestplate", 1);
  state.templates[6] = stack("minecraft:mystery_widget", 1);
  state.templates[7] = stack("mod:star", 1, "  星星魔杖  ");
  state.templates[8] = stack("minecraft:emerald", 1, "   ");

  host.queue.push(undefined);
  showCrafterUI(asPlayer(), () => snapshot(state), () => undefined);
  await flush();

  const body = bodyOf(formAt(0));
  assert.match(body, /\[1\] 淡蓝色羊毛｜库存 0/);
  assert.match(body, /\[2\] 深色橡木木板｜库存 0/);
  assert.match(body, /\[3\] 去皮云杉原木｜库存 0/);
  assert.match(body, /\[4\] 铁镐｜库存 0/);
  assert.match(body, /\[5\] 钻石剑｜库存 0/);
  assert.match(body, /\[6\] 下界合金胸甲｜库存 0/);
  assert.match(body, /\[7\] mystery widget｜库存 0/);
  assert.match(body, /\[8\] 星星魔杖｜库存 0/);
  assert.match(body, /\[9\] 绿宝石｜库存 0/);
  // Compact grid captions keep a stable one-/two-line footprint on the slot
  // tile; the full untruncated names remain readable in the vanilla body.
  assert.deepEqual(textsOf(formAt(0)).slice(1, 10), [
    "淡蓝色羊毛×0",
    "深色橡木木板×0",
    "去皮云杉原木×0",
    "铁镐×0",
    "钻石剑×0",
    "下界合金胸甲×0",
    "myster…×0",
    "星星魔杖×0",
    "绿宝石×0",
  ]);
});

test("empty slot can be disabled and re-enabled; no inventory means no put buttons", async () => {
  resetHost();
  const state = createView();
  state.disabled[1] = true;
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(2, 0, 0, 1, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      if (action.kind === "toggle") {
        state.disabled[action.slot] = !state.disabled[action.slot];
      }
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 5);
  assert.equal(reads, 5);
  assert.deepEqual(actions, [
    { kind: "toggle", slot: 1 },
    { kind: "toggle", slot: 1 },
  ]);
  const firstSlot = formAt(1);
  assert.equal(firstSlot.titleText, "增强型合成器 · 第2格");
  assert.match(bodyOf(firstSlot), /状态：已停用（不参与自动合成）/);
  assert.match(bodyOf(firstSlot), /背包里没有可放入的物品。/);
  assert.deepEqual(textsOf(firstSlot), ["启用此空格", "返回合成器总览", "关闭"]);
  assertButtonIconsResolve(firstSlot);

  const enabledSlot = formAt(2);
  assert.match(bodyOf(enabledSlot), /【已完成】已启用第2格。/);
  assert.match(bodyOf(enabledSlot), /状态：已启用/);
  assert.deepEqual(textsOf(enabledSlot), ["停用此空格", "返回合成器总览", "关闭"]);

  const disabledAgain = formAt(3);
  assert.match(bodyOf(disabledAgain), /【已完成】已停用第2格。/);
  assert.match(bodyOf(disabledAgain), /状态：已停用（不参与自动合成）/);

  const backHome = formAt(4);
  assert.equal(backHome.titleText, "增强型合成器 · 未锁定");
  assert.match(bodyOf(backHome), /\[2\] 空位｜已停用/);
  assert.equal(bodyOf(backHome).includes("【已完成】"), false);
});

test("taking a whole grid stack calls take and refreshes the slot with zero stock", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.grid[0] = stack("minecraft:iron_ingot", 3);
  state.inventory[10] = stack("minecraft:coal", 20);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(1, 0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      if (action.kind === "take") state.grid[action.slot] = undefined;
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 3);
  assert.equal(reads, 3);
  assert.deepEqual(actions, [{ kind: "take", slot: 0 }]);
  const before = formAt(1);
  assert.equal(before.titleText, "增强型合成器 · 第1格");
  assert.match(bodyOf(before), /第 1 格（第1行，第1列）/);
  assert.match(bodyOf(before), /模板：铁锭/);
  assert.match(bodyOf(before), /库存：铁锭 ×3/);
  assert.deepEqual(textsOf(before), [
    "取回整格：铁锭 ×3",
    "放入 1 个物品…",
    "放入整叠物品…",
    "返回合成器总览",
    "关闭",
  ]);
  const after = formAt(2);
  assert.match(bodyOf(after), /【已完成】已取回整格：铁锭 ×3。/);
  assert.match(bodyOf(after), /库存：0/);
  assert.match(bodyOf(after), /状态：已启用/);
  assert.deepEqual(textsOf(after), [
    "放入 1 个物品…",
    "放入整叠物品…",
    "返回合成器总览",
    "关闭",
  ]);
  assertButtonIconsResolve(before);
  assertButtonIconsResolve(after);
});

test("putting one item maps hotbar/inventory source indices to inventory[0..35]", async () => {
  resetHost();
  const state = createView();
  state.inventory[0] = stack("minecraft:wheat", 5);
  state.inventory[10] = stack("minecraft:coal", 20);
  state.inventory[35] = stack("minecraft:diamond_pickaxe", 1);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(2, 1, 1, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      if (action.kind === "put") {
        const source = state.inventory[action.source];
        assert.ok(source);
        if (action.all) {
          state.templates[action.slot] = stack(source.typeId, 1);
          state.grid[action.slot] = stack(source.typeId, source.amount);
          state.inventory[action.source] = undefined;
        } else {
          state.templates[action.slot] = stack(source.typeId, 1);
          state.grid[action.slot] = stack(source.typeId, 1);
          source.amount -= 1;
          if (source.amount <= 0) state.inventory[action.source] = undefined;
        }
      }
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 4);
  assert.equal(reads, 4);
  assert.deepEqual(actions, [{ kind: "put", slot: 1, source: 10, all: false }]);
  const sourceForm = formAt(2);
  assert.equal(sourceForm.titleText, "增强型合成器 · 选择放入物品");
  const sourceBody = bodyOf(sourceForm);
  assert.match(sourceBody, /放入目标：第 2 格（第1行，第2列）/);
  assert.match(sourceBody, /放入方式：1 个/);
  assert.match(sourceBody, /当前模板：未设置/);
  assert.match(sourceBody, /当前库存：0/);
  assert.match(sourceBody, /请选择一件来源物品：/);
  assert.deepEqual(textsOf(sourceForm), [
    "快捷栏 1｜小麦 ×5",
    "背包 2｜煤炭 ×20",
    "背包 27｜钻石镐 ×1",
    "返回第2格",
    "关闭",
  ]);
  assertButtonIconsResolve(sourceForm);

  const resultForm = formAt(3);
  assert.equal(resultForm.titleText, "增强型合成器 · 第2格");
  assert.match(bodyOf(resultForm), /【已完成】已放入 1 个煤炭。/);
  assert.match(bodyOf(resultForm), /模板：煤炭/);
  assert.match(bodyOf(resultForm), /库存：煤炭 ×1/);
  assert.equal(textsOf(resultForm)[0], "取回整格：煤炭 ×1");
  assert.equal(state.inventory[10]?.amount, 19);
});

test("putting a whole stack sends all=true and reports the moved stack", async () => {
  resetHost();
  const state = createView();
  state.inventory[0] = stack("minecraft:apple", 3);
  state.inventory[35] = stack("minecraft:diamond", 64);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(3, 2, 1, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      if (action.kind === "put") {
        const source = state.inventory[action.source];
        assert.ok(source);
        state.templates[action.slot] = stack(source.typeId, 1);
        state.grid[action.slot] = stack(source.typeId, source.amount);
        state.inventory[action.source] = undefined;
      }
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 4);
  assert.equal(reads, 4);
  assert.deepEqual(actions, [{ kind: "put", slot: 2, source: 35, all: true }]);
  assert.equal(formAt(1).titleText, "增强型合成器 · 第3格");
  assert.equal(formAt(2).titleText, "增强型合成器 · 选择放入物品");
  assert.match(bodyOf(formAt(2)), /放入方式：整叠/);
  assert.deepEqual(textsOf(formAt(2)), [
    "快捷栏 1｜苹果 ×3",
    "背包 27｜钻石 ×64",
    "返回第3格",
    "关闭",
  ]);
  const resultForm = formAt(3);
  assert.match(bodyOf(resultForm), /【已完成】已把整叠放入第3格：钻石 ×64。/);
  assert.match(bodyOf(resultForm), /模板：钻石/);
  assert.match(bodyOf(resultForm), /库存：钻石 ×64/);
  assert.equal(textsOf(resultForm)[0], "取回整格：钻石 ×64");
});

test("an act error keeps the flow on the same page and a fresh read removes stale sources", async () => {
  resetHost();
  const state = createView();
  state.inventory[0] = stack("minecraft:iron_ingot", 10);
  state.inventory[1] = stack("minecraft:gold_ingot", 4);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(1, 1, 0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      state.inventory[0] = undefined;
      state.inventory[1] = stack("minecraft:gold_ingot", 2);
      return "物品已变化，请重新选择。";
    },
  );
  await flush();

  assert.equal(host.forms.length, 4);
  assert.equal(reads, 4);
  assert.deepEqual(actions, [{ kind: "put", slot: 0, source: 0, all: false }]);
  const refreshed = formAt(3);
  assert.equal(refreshed.titleText, "增强型合成器 · 选择放入物品");
  assert.match(bodyOf(refreshed), /【操作未完成】物品已变化，请重新选择。/);
  assert.deepEqual(textsOf(refreshed), ["快捷栏 2｜金锭 ×2", "返回第1格", "关闭"]);
});

test("a thrown act is reported as a generic error and the overview still refreshes", async () => {
  resetHost();
  const state = createView();
  let reads = 0;

  host.queue.push(0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    () => {
      throw new Error("engine failure");
    },
  );
  await flush();

  assert.equal(host.forms.length, 2);
  assert.equal(reads, 2);
  assert.equal(formAt(1).titleText, "增强型合成器 · 未锁定");
  assert.match(bodyOf(formAt(1)), /【操作未完成】操作失败，请重试。/);
  assert.equal(textsOf(formAt(1))[0], "未完成：操作失败，请重试。");
  assert.equal(iconsOf(formAt(1))[0], ICON.lock);
});

test("inventory overview is read-only, uses custom names, and returns to the overview", async () => {
  resetHost();
  const state = createView();
  state.inventory[0] = stack("minecraft:iron_ingot", 64);
  state.inventory[9] = stack("minecraft:golden_apple", 2, "  营养午餐  ");
  state.inventory[35] = stack("minecraft:mystery_widget", 1);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(10, 0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 3);
  assert.equal(reads, 3);
  assert.equal(actions.length, 0);
  const overview = formAt(1);
  assert.equal(overview.titleText, "增强型合成器 · 背包一览");
  const body = bodyOf(overview);
  assert.match(body, /玩家背包（只读）/);
  assert.match(body, /快捷栏 1｜铁锭 ×64/);
  assert.match(body, /快捷栏 2｜空/);
  assert.match(body, /快捷栏 9｜空/);
  assert.match(body, /背包 1｜营养午餐 ×2/);
  assert.match(body, /背包 26｜空/);
  assert.match(body, /背包 27｜mystery widget ×1/);
  assert.deepEqual(textsOf(overview), ["返回合成器总览", "关闭"]);
  assertButtonIconsResolve(overview);
  assert.equal(formAt(2).titleText, "增强型合成器 · 未锁定");
  assert.equal(textsOf(formAt(2)).length, 14);
});

test("missing/throwing reads show the retry form and a rejected show releases the player lock", async () => {
  resetHost();
  const state = createView();
  let reads = 0;
  const actions: CrafterAction[] = [];

  host.queue.push(0, 0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      if (reads === 1) return undefined;
      if (reads === 2) throw new Error("snapshot failed");
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 3);
  assert.equal(reads, 3);
  assert.equal(actions.length, 0);
  for (const index of [0, 1]) {
    const form = formAt(index);
    assert.equal(form.titleText, "增强型合成器");
    assert.match(bodyOf(form), /无法读取增强型合成器的状态。/);
    assert.deepEqual(textsOf(form), ["重试", "关闭"]);
  }
  assert.equal(formAt(2).titleText, "增强型合成器 · 未锁定");

  resetHost();
  const player = asPlayer();
  let rejectedReads = 0;
  host.queue.push(new Error("show failed"));
  showCrafterUI(
    player,
    () => {
      rejectedReads += 1;
      return snapshot(state);
    },
    () => undefined,
  );
  await flush();
  assert.equal(host.forms.length, 1);
  assert.equal(rejectedReads, 1);

  host.queue.push(undefined);
  showCrafterUI(
    player,
    () => {
      rejectedReads += 1;
      return snapshot(state);
    },
    () => undefined,
  );
  await flush();
  assert.equal(host.forms.length, 2);
  assert.equal(rejectedReads, 2);
});

test("the same player cannot open overlapping sessions, while another player and later retries can", async () => {
  resetHost();
  const playerA = asPlayer();
  const playerB = asPlayer();
  const stateA = createView();
  stateA.locked = true;
  const stateB = createView();
  let readsA = 0;
  let readsB = 0;

  let resolveFirst!: (value: number | undefined) => void;
  const pending = new Promise<number | undefined>((resolve) => {
    resolveFirst = resolve;
  });
  host.queue.push(pending);
  showCrafterUI(
    playerA,
    () => {
      readsA += 1;
      return snapshot(stateA);
    },
    () => undefined,
  );
  await flush();
  assert.equal(host.forms.length, 1);
  assert.equal(readsA, 1);

  let ignoredReads = 0;
  host.queue.push(0);
  showCrafterUI(
    playerA,
    () => {
      ignoredReads += 1;
      return snapshot(stateA);
    },
    () => undefined,
  );
  await flush();
  assert.equal(host.forms.length, 1);
  assert.equal(ignoredReads, 0);
  assert.equal(host.queue.length, 1);
  host.queue.length = 0;

  host.queue.push(undefined);
  showCrafterUI(
    playerB,
    () => {
      readsB += 1;
      return snapshot(stateB);
    },
    () => undefined,
  );
  await flush();
  assert.equal(host.forms.length, 2);
  assert.equal(readsB, 1);
  assert.equal(formAt(1).titleText, "增强型合成器 · 未锁定");

  resolveFirst(undefined);
  await flush();
  assert.equal(host.forms.length, 2);

  host.queue.push(undefined);
  showCrafterUI(
    playerA,
    () => {
      readsA += 1;
      return snapshot(stateA);
    },
    () => undefined,
  );
  await flush();
  assert.equal(host.forms.length, 3);
  assert.equal(readsA, 2);
  assert.equal(formAt(2).titleText, "增强型合成器 · 已锁定");
});

test("locked home rows and preview are display-only; only explicit unlock and lock reach act", async () => {
  resetHost();
  const state = createView();
  state.locked = true;
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.disabled[1] = true;
  state.result = stack("minecraft:iron_ingot", 1);
  state.inventory[0] = stack("minecraft:iron_ingot", 4);
  const actions: CrafterAction[] = [];
  let reads = 0;

  // Locked cell, result preview, bag button, bag back, unlock, lock.
  host.queue.push(2, 11, 10, 0, 0, 0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      if (action.kind === "lock") state.locked = true;
      if (action.kind === "unlock") state.locked = false;
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 7);
  assert.equal(reads, 7);
  assert.deepEqual(actions, [{ kind: "unlock" }, { kind: "lock" }]);
  assert.equal(formAt(0).titleText, "增强型合成器 · 已锁定");

  const lockedCellNotice = formAt(1);
  assert.equal(lockedCellNotice.titleText, "增强型合成器 · 已锁定");
  assert.match(bodyOf(lockedCellNotice), /【提示】配方已锁定：第2格仅展示，解锁后才能编辑。/);
  assert.equal(textsOf(lockedCellNotice)[0], "提示：配方已锁定：第2格仅展示，解锁后才能编辑。");
  assert.equal(iconsOf(lockedCellNotice)[0], ICON.unlock);
  assert.equal(textsOf(lockedCellNotice)[2], "空位·停");

  const previewNotice = formAt(2);
  assert.match(bodyOf(previewNotice), /【提示】合成结果仅作预览，不会直接放入背包。/);
  assert.equal(textsOf(previewNotice)[0], "提示：合成结果仅作预览，不会直接放入背包。");

  const readOnlyBag = formAt(3);
  assert.equal(readOnlyBag.titleText, "增强型合成器 · 背包一览");
  assert.match(bodyOf(readOnlyBag), /快捷栏 1｜铁锭 ×4/);
  assert.deepEqual(textsOf(readOnlyBag), ["返回合成器总览", "关闭"]);

  const backLocked = formAt(4);
  assert.equal(backLocked.titleText, "增强型合成器 · 已锁定");
  assert.equal(textsOf(backLocked)[0], "解锁并编辑");
  assert.equal(bodyOf(backLocked).includes("【提示】"), false);

  const unlocked = formAt(5);
  assert.equal(unlocked.titleText, "增强型合成器 · 未锁定");
  assert.equal(textsOf(unlocked)[0], "已完成：已解锁配方，现在可以放取物品并编辑空格。");
  assert.equal(formAt(6).titleText, "增强型合成器 · 已锁定");
});

test("inventory digest channel opens read-only bag and long inventories stay within the footer budget", async () => {
  resetHost();
  const state = createView();
  for (let index = 0; index < 36; index += 1) {
    state.inventory[index] = stack("minecraft:iron_ingot", 64, "很长很长的自定义物品名称");
  }
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(12, 0, undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 3);
  assert.equal(reads, 3);
  assert.equal(actions.length, 0);
  const home = formAt(0);
  const digest = textsOf(home)[12];
  assert.ok(digest !== undefined, "缺少页脚摘要通道");
  assert.ok(Array.from(digest).length <= 46, `页脚摘要过长：${digest}`);
  assert.match(digest, /^背包 36\/36格：/);
  assert.ok(digest.endsWith("…"), "放不下的物品必须用省略号明示");
  assert.match(digest, /很长很长的自定…×64/);
  assert.equal(formatOfTitle(formAt(1)), "增强型合成器 · 背包一览");
  assert.match(bodyOf(formAt(1)), /背包 27｜很长很长的自定义物品名称 ×64/);
  assert.equal(actions.length, 0);
  assert.equal(formAt(2).titleText, "增强型合成器 · 未锁定");
});

function formatOfTitle(form: FakeForm): string {
  return form.titleText;
}

test("custom home JSON UI routes only our own titles, exposes live channels and uses only original assets", () => {
  const defs = readRpJson<{ ui_defs: string[] }>("ui/_ui_defs.json");
  assert.ok(defs.ui_defs.includes("ui/mfb_crafter_ui.json"));
  const ui = readRpJson<Record<string, any>>("ui/mfb_crafter_ui.json");
  assert.equal(ui.namespace, "server_form");
  // Never replace the vanilla form definitions or the modal custom_form.
  assert.equal(ui.long_form, undefined);
  assert.equal(ui.custom_form, undefined);
  assert.equal(ui.short_form, undefined);
  assert.equal(ui.dialog, undefined);
  const factory = ui.main_screen_content.controls.find((entry: any) => entry.server_form_factory).server_form_factory;
  assert.deepEqual(factory.control_ids, {
    long_form: "@server_form.mfb_crafter_routed_long_form",
    custom_form: "@server_form.custom_form",
  });

  const routed = ui.mfb_crafter_routed_long_form;
  assert.deepEqual(routed.size, [225, 200]);
  const routedEntries = Object.fromEntries(routed.controls.map((entry: any) => Object.entries(entry)[0] as [string, any]));
  const vanillaControl = routedEntries["vanilla_long_form@server_form.long_form"];
  const homeControl = routedEntries["crafter_home@server_form.mfb_crafter_home_root"];
  assert.ok(vanillaControl, "原版 long_form 必须保留在路由面板内");
  assert.ok(homeControl, "专属总览必须挂到服务端 long_form 工厂上");
  for (const entry of [vanillaControl, homeControl]) {
    assert.ok(entry.bindings.some((binding: any) => binding.binding_name === "#title_text"));
    const view = entry.bindings.find((binding: any) => binding.binding_type === "view");
    assert.ok(view && view.target_property_name === "#visible");
    assert.match(view.source_property_name, /#title_text = '增强型合成器 · 未锁定'/);
    assert.match(view.source_property_name, /#title_text = '增强型合成器 · 已锁定'/);
  }
  assert.match(vanillaControl.bindings.find((binding: any) => binding.binding_type === "view").source_property_name, /^\(not /);

  const home = ui.mfb_crafter_home_root;
  assert.deepEqual(home.size, [225, 200]);
  assert.ok(home.bindings.some((binding: any) => binding.binding_name === "#title_text"));
  const homeEntries = Object.fromEntries(
    home.controls.map((entry: any) => Object.entries(entry)[0] as [string, any]),
  );
  assert.equal(homeEntries.panel_bg.texture, "textures/ui/mfb_crafter_panel");
  assert.equal(homeEntries.home_title.text, "#title_text");
  assert.equal(homeEntries.home_title.text_alignment, "center");
  assert.equal(homeEntries.cell_grid_channel.collection_name, "form_buttons");
  assert.equal(homeEntries.cell_grid_channel.controls.length, 9);
  assert.deepEqual(homeEntries.cell_grid_channel.size, [114, 114]);
  const slotButton = ui["mfb_slot_button@common.button"];
  assert.ok(slotButton, "缺少九宫格按钮定义");
  assert.deepEqual(slotButton.size, [36, 36]);
  assert.equal(slotButton.anchor_from, "top_left", "九宫格按钮必须从左上角锚定");
  assert.equal(slotButton.anchor_to, "top_left", "九宫格按钮必须锚定到左上角");
  const [cellWidth, cellHeight] = slotButton.size as [number, number];
  const [gridWidth, gridHeight] = homeEntries.cell_grid_channel.size as [number, number];
  for (let slot = 0; slot < 9; slot += 1) {
    const entry = Object.entries(homeEntries.cell_grid_channel.controls[slot])[0] as [string, any];
    assert.equal(entry[0], `cell_${slot}@server_form.mfb_slot_button`);
    assert.equal(entry[1].collection_index, slot + 1, `第${slot + 1}格必须读 channel ${slot + 1}`);
    assert.deepEqual(entry[1].offset, [(slot % 3) * 39, Math.floor(slot / 3) * 39]);
    const [offsetX, offsetY] = entry[1].offset as [number, number];
    assert.ok(offsetX >= 0 && offsetY >= 0, `第${slot + 1}格 offset 不能为负`);
    assert.ok(offsetX + cellWidth <= gridWidth, `第${slot + 1}格横向越出 114x114 网格`);
    assert.ok(offsetY + cellHeight <= gridHeight, `第${slot + 1}格纵向越出 114x114 网格`);
  }
  const collectionLabel = (channelName: string): any => {
    const channel = homeEntries[channelName];
    assert.equal(channel.collection_name, "form_buttons", `${channelName} 必须绑定 form_buttons 集合`);
    const child = Object.values(channel.controls[0])[0] as any;
    assert.equal(child.text, "#form_button_text");
    assert.ok(
      child.bindings.some(
        (binding: any) =>
          binding.binding_type === "collection" &&
          binding.binding_collection_name === "form_buttons" &&
          binding.binding_name === "#form_button_text",
      ),
    );
    return child;
  };
  assert.equal(collectionLabel("notice_channel").collection_index, 0);
  const lock = Object.values(homeEntries.lock_channel.controls[0])[0] as any;
  assert.equal(lock.collection_index, 0);
  assert.ok(
    Object.keys(homeEntries.lock_channel.controls[0])[0]?.startsWith("lock_button@server_form.mfb_lock_button"),
  );
  const bag = Object.values(homeEntries.bag_channel.controls[0])[0] as any;
  assert.equal(bag.collection_index, 10);
  assert.ok(
    Object.keys(homeEntries.bag_channel.controls[0])[0]?.startsWith("bag_button@server_form.mfb_bag_button"),
  );
  assert.equal(collectionLabel("result_channel").collection_index, 11);
  assert.equal(collectionLabel("digest_channel").collection_index, 12);
  const resultIcon = homeEntries.result_icon;
  assert.equal(resultIcon.type, "image");
  assert.equal(resultIcon.collection_name, "form_buttons", "结果图标必须读取与 result_channel 相同的第 12 个通道");
  assert.equal(resultIcon.collection_index, 11);
  assert.equal(resultIcon.texture, "#form_button_texture");
  const resultIconBindings = resultIcon.bindings as any[];
  assert.ok(
    resultIconBindings.some(
      (binding) =>
        binding.binding_type === "collection" &&
        binding.binding_collection_name === "form_buttons" &&
        binding.binding_name === "#form_button_texture",
    ),
    "结果图标必须绑定集合里的物品贴图名",
  );
  assert.ok(
    resultIconBindings.some(
      (binding) =>
        binding.binding_type === "view" &&
        binding.target_property_name === "#visible" &&
        binding.source_property_name === "(not (#form_button_texture = ''))",
    ),
    "无结果时不能保留上一件物品的图标",
  );
  const [resultIconX, resultIconY] = resultIcon.offset as [number, number];
  const [resultSlotX, resultSlotY] = homeEntries.result_slot.offset as [number, number];
  const [resultSlotW, resultSlotH] = homeEntries.result_slot.size as [number, number];
  assert.ok(resultIconX >= resultSlotX && resultIconX + resultIcon.size[0] <= resultSlotX + resultSlotW);
  assert.ok(resultIconY >= resultSlotY && resultIconY + resultIcon.size[1] <= resultSlotY + resultSlotH);
  assert.ok(resultIcon.size[0] <= resultSlotW && resultIcon.size[1] <= resultSlotH);
  const closeChannel = homeEntries.close_channel;
  assert.equal(closeChannel.collection_name, "form_buttons", "关闭按钮必须使用独立于数据通道的交互按钮集合");
  assert.deepEqual(closeChannel.size, [20, 20]);
  assert.equal(closeChannel.controls.length, 1);
  const [closeControlName, closeControl] = Object.entries(closeChannel.controls[0])[0] as [string, any];
  assert.equal(closeControlName, "close_button@server_form.mfb_close_button");
  assert.equal(closeControl.collection_index, 13, "关闭按钮发送 selection 13，不占用数据通道");
  assert.equal(closeControl.collection_name, undefined);
  assert.equal(homeEntries.result_arrow.size[0], 16);
  assert.equal(homeEntries.result_arrow.size[1], 16);
  assert.equal(homeEntries.result_slot.texture, "textures/ui/mfb_crafter_result");
  assert.match(homeEntries.hint_unlocked.text, /点九宫格编辑/);
  assert.match(homeEntries.hint_locked.text, /已锁定/);
  // The lock control sits immediately to the right of the 3x3 cells.
  assert.equal(homeEntries.cell_grid_channel.offset[0], 10);
  assert.equal(homeEntries.cell_grid_channel.offset[1], 44);
  assert.equal(homeEntries.cell_grid_channel.size[0], 114);
  assert.equal(homeEntries.lock_channel.offset[0], 128);
  assert.ok(homeEntries.lock_channel.offset[0] > homeEntries.cell_grid_channel.offset[0] + homeEntries.cell_grid_channel.size[0]);

  for (const [name, width, height] of [
    ["mfb_slot_button@common.button", 36, 36],
    ["mfb_lock_button@common.button", 38, 46],
    ["mfb_bag_button@common.button", 36, 18],
    ["mfb_close_button@common.button", 20, 20],
  ] as const) {
    const button = ui[name];
    assert.ok(button, `缺少按钮定义 ${name}`);
    assert.deepEqual(button.size, [width, height]);
    assert.equal(button.$pressed_button_name, "button.form_button_click");
    assert.deepEqual(button.bindings, [
      { binding_type: "collection_details", binding_collection_name: "form_buttons" },
    ]);
    const statePanels = button.controls.map((entry: any) => String(Object.keys(entry)[0]).split("@")[0]);
    assert.deepEqual(statePanels, ["default", "hover", "pressed"]);
  }
  const slotContent = ui.mfb_slot_content.controls;
  const icon = slotContent.find((entry: any) => entry.slot_state_icon).slot_state_icon;
  assert.equal(icon.texture, "#form_button_texture");
  assert.ok(icon.bindings.some((binding: any) => binding.binding_name === "#form_button_texture"));
  assert.ok(icon.bindings.some((binding: any) => binding.target_property_name === "#visible"));
  const slotLabel = slotContent.find((entry: any) => entry.slot_label).slot_label;
  assert.equal(slotLabel.text, "#form_button_text");
  assert.ok(slotLabel.bindings.some((binding: any) => binding.binding_name === "#form_button_text"));
  const lockCaptions = ui.mfb_lock_content.controls.map((entry: any) => Object.values(entry)[0]).filter((value: any) => value.type === "label");
  assert.deepEqual(lockCaptions.map((label: any) => label.text), ["锁定", "解锁"]);

  // Every static texture in the home layout is an original asset under
  // textures/ui with the expected pixel dimensions.
  const textures = new Set<string>();
  walkControls(ui, (_key, value) => {
    if (typeof value.texture === "string" && value.texture.startsWith("textures/")) textures.add(value.texture);
  });
  const expected = [
    "textures/ui/mfb_crafter_panel",
    "textures/ui/mfb_crafter_slot",
    "textures/ui/mfb_crafter_slot_hover",
    "textures/ui/mfb_crafter_slot_pressed",
    "textures/ui/mfb_crafter_lock",
    "textures/ui/mfb_crafter_lock_hover",
    "textures/ui/mfb_crafter_lock_pressed",
    "textures/ui/mfb_crafter_bag",
    "textures/ui/mfb_crafter_bag_hover",
    "textures/ui/mfb_crafter_bag_pressed",
    "textures/ui/mfb_crafter_close",
    "textures/ui/mfb_crafter_close_hover",
    "textures/ui/mfb_crafter_close_pressed",
    "textures/ui/mfb_crafter_result",
    "textures/ui/mfb_crafter_arrow",
  ];
  assert.deepEqual([...textures].sort(), [...expected].sort());
  for (const texture of textures) {
    assert.match(texture, /^textures\/ui\/mfb_crafter_[a-z_]+$/);
  }
  assertPngSize("textures/ui/mfb_crafter_panel", 225, 200);
  assertPngSize("textures/ui/mfb_crafter_slot", 36, 36);
  assertPngSize("textures/ui/mfb_crafter_lock", 38, 46);
  assertPngSize("textures/ui/mfb_crafter_bag", 36, 18);
  assertPngSize("textures/ui/mfb_crafter_close", 20, 20);
  assertPngSize("textures/ui/mfb_crafter_close_hover", 20, 20);
  assertPngSize("textures/ui/mfb_crafter_close_pressed", 20, 20);
  assertPngSize("textures/ui/mfb_crafter_result", 34, 34);
  assertPngSize("textures/ui/mfb_crafter_arrow", 16, 16);
  for (const iconPath of Object.values(ICON)) assertPngSize(iconPath, 16, 16);
});

test("home close button exits without acting and releases the same-player session", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.grid[0] = stack("minecraft:iron_ingot", 2);
  const actions: CrafterAction[] = [];
  let reads = 0;

  host.queue.push(13);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      return undefined;
    },
  );
  await flush();

  assert.equal(host.forms.length, 1);
  assert.equal(reads, 1);
  assert.equal(actions.length, 0, "关闭按钮只退出界面，不能调用引擎动作");
  const home = formAt(0);
  assert.equal(home.titleText, "增强型合成器 · 未锁定");
  assert.equal(textsOf(home).length, 14);
  assert.equal(textsOf(home)[13], "关闭");
  assert.equal(iconsOf(home)[13], ICON.close);
  assertButtonIconsResolve(home);

  // The same player object may open again immediately after the close.
  host.queue.push(undefined);
  showCrafterUI(
    asPlayer(),
    () => {
      reads += 1;
      return snapshot(state);
    },
    (action) => {
      actions.push(action);
      return undefined;
    },
  );
  await flush();
  assert.equal(host.forms.length, 2, "关闭后应能立刻再次打开总览，证明会话已释放");
  assert.equal(reads, 2, "重开时才读取第二次");
  assert.equal(actions.length, 0);
  assert.equal(formAt(1).titleText, "增强型合成器 · 未锁定");
});

test("slot, source and inventory close buttons exit without acting or leaking selections", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.grid[0] = stack("minecraft:iron_ingot", 3);
  state.inventory[0] = stack("minecraft:coal", 5);
  state.inventory[10] = stack("minecraft:wheat", 4);
  const actions: CrafterAction[] = [];
  let reads = 0;

  const start = (queue: ShowOutcome[]) => {
    host.queue.push(...queue);
    showCrafterUI(
      asPlayer(),
      () => {
        reads += 1;
        return snapshot(state);
      },
      (action) => {
        actions.push(action);
        return undefined;
      },
    );
  };

  // 总览第 2 个按钮是第 1 格；该格有库存且背包有来源，共 5 个按钮，
  // 末尾“关闭”为索引 4。取回整格在索引 0，绝不能被误触。
  host.queue.push(1, 4);
  start([]);
  await flush();
  assert.equal(host.forms.length, 2);
  assert.equal(formAt(1).titleText, "增强型合成器 · 第1格");
  assert.deepEqual(textsOf(formAt(1)), [
    "取回整格：铁锭 ×3",
    "放入 1 个物品…",
    "放入整叠物品…",
    "返回合成器总览",
    "关闭",
  ]);
  const slotIcons = iconsOf(formAt(1));
  assert.deepEqual(slotIcons, [ICON.take, ICON.putOne, ICON.putStack, undefined, ICON.close]);
  assert.equal(actions.length, 0, "格子页“关闭”不得触发取回或放入");
  assertButtonIconsResolve(formAt(1));

  // 新的会话：总览“背包一览”(索引 10) → 只读背包页末尾“关闭”(索引 1)。
  resetHost();
  start([10, 1]);
  await flush();
  assert.equal(host.forms.length, 2);
  assert.equal(formAt(1).titleText, "增强型合成器 · 背包一览");
  assert.deepEqual(textsOf(formAt(1)), ["返回合成器总览", "关闭"]);
  assert.equal(iconsOf(formAt(1))[1], ICON.close);
  assert.equal(actions.length, 0, "背包页“关闭”不得修改任何槽位");
  assertButtonIconsResolve(formAt(1));

  // 新的会话：总览第 1 格 → “放入 1 个物品…”(索引 1) → 来源页
  // 两个来源按钮之后是“返回第1格”和“关闭”(索引 3)。
  resetHost();
  start([1, 1, 3]);
  await flush();
  assert.equal(host.forms.length, 3);
  assert.equal(formAt(1).titleText, "增强型合成器 · 第1格");
  assert.equal(formAt(2).titleText, "增强型合成器 · 选择放入物品");
  const sourceTexts = textsOf(formAt(2));
  assert.equal(sourceTexts.length, 4);
  assert.equal(sourceTexts[2], "返回第1格");
  assert.equal(sourceTexts[3], "关闭");
  const sourceIcons = iconsOf(formAt(2));
  assert.deepEqual(sourceIcons, [
    "textures/items/coal",
    "textures/items/wheat",
    undefined,
    ICON.close,
  ]);
  assert.equal(actions.length, 0, "来源页“关闭”不得把物品放入格子");
  assertButtonIconsResolve(formAt(2));
});

test("empty-slot toggle buttons use distinct enable/disable icons and only act on the toggle", async () => {
  resetHost();
  const state = createView();
  state.inventory[0] = stack("minecraft:coal", 5);
  const actions: CrafterAction[] = [];

  const showSlot = async (slot: number, queue: ShowOutcome[]) => {
    host.queue.push(...queue);
    showCrafterUI(
      asPlayer(),
      () => snapshot(state),
      (action) => {
        actions.push(action);
        return undefined;
      },
    );
    await flush();
  };

  // 空格且启用：按钮为 [停用此空格, 放入1个, 放入整叠, 返回, 关闭]。
  await showSlot(1, [2, undefined]);
  const enabled = formAt(1);
  assert.equal(enabled.titleText, "增强型合成器 · 第2格");
  assert.deepEqual(textsOf(enabled), [
    "停用此空格",
    "放入 1 个物品…",
    "放入整叠物品…",
    "返回合成器总览",
    "关闭",
  ]);
  assert.deepEqual(iconsOf(enabled), [
    ICON.disabled,
    ICON.putOne,
    ICON.putStack,
    undefined,
    ICON.close,
  ]);
  assert.equal(actions.length, 0);
  assertButtonIconsResolve(enabled);

  // 空格且停用：仅首按钮改为启用，图标换回自有填充格。
  resetHost();
  state.disabled[2] = true;
  await showSlot(2, [3, undefined]);
  const disabled = formAt(1);
  assert.equal(disabled.titleText, "增强型合成器 · 第3格");
  assert.equal(textsOf(disabled)[0], "启用此空格");
  assert.equal(iconsOf(disabled)[0], ICON.filled);
  assert.deepEqual(iconsOf(disabled).slice(1), [ICON.putOne, ICON.putStack, undefined, ICON.close]);
  assert.equal(actions.length, 0);
  assertButtonIconsResolve(disabled);
});

test("home previews resolve verified vanilla icons, keep zero-stock templates, and fall back for unknown items", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.grid[0] = stack("minecraft:iron_ingot", 2);
  state.templates[1] = stack("minecraft:oak_planks", 1);
  // Stock is zero: the template icon must still be shown.
  state.templates[2] = stack("minecraft:gold_ingot", 1, "自定义金条");
  state.grid[2] = stack("minecraft:gold_ingot", 3, "自定义金条");
  state.disabled[2] = true; // Disabled always wins over the item icon.
  state.templates[3] = stack("minecraft:mystery_widget", 1);
  state.templates[4] = stack("mymod:star", 1);
  state.templates[5] = stack("minecraft:golden_apple", 1);
  state.templates[6] = stack("minecraft:fishing_rod", 1);
  state.templates[7] = stack("minecraft:iron_pickaxe", 1);
  // No template, but real stock: use the stock item's icon and name.
  state.grid[8] = stack("minecraft:baked_potato", 3, "烤土豆");
  state.inventory[0] = stack("minecraft:coal", 5);
  state.inventory[10] = stack("minecraft:wheat", 2);
  state.result = stack("minecraft:golden_apple", 2);

  host.queue.push(undefined);
  showCrafterUI(asPlayer(), () => snapshot(state), () => undefined);
  await flush();

  const home = formAt(0);
  assert.deepEqual(iconsOf(home), [
    ICON.lock,
    "textures/items/iron_ingot",
    "textures/blocks/planks_oak",
    ICON.disabled,
    ICON.filled,
    ICON.filled,
    "textures/items/apple_golden",
    "textures/items/fishing_rod_uncast",
    "textures/items/iron_pickaxe",
    "textures/items/potato_baked",
    ICON.inventory,
    "textures/items/apple_golden",
    undefined,
    ICON.close,
  ]);
  const texts = textsOf(home);
  assert.equal(texts[1], "铁锭×2");
  assert.equal(texts[2], "橡木木板×0");
  assert.equal(texts[3], "自定义金条×3停");
  assert.equal(texts[9], "烤土豆×3");
  assert.equal(texts[11], "合成结果：金苹果 ×2");
  assert.match(bodyOf(home), /\[2\] 橡木木板｜库存 0/);
  assert.match(bodyOf(home), /\[9\] 无模板｜库存 烤土豆 ×3/);
  assertButtonIconsResolve(home);
});

test("source rows use own item icons, verified vanilla icons, and generic fallback for unknown modded items", async () => {
  resetHost();
  const state = createView();
  state.templates[0] = stack("minecraft:iron_ingot", 1);
  state.grid[0] = stack("minecraft:iron_ingot", 1);
  state.inventory[0] = stack("minecraft:coal", 5);
  state.inventory[1] = stack("minecraft:wheat", 4);
  state.inventory[2] = stack("mineblyat:placer", 1);
  state.inventory[3] = stack("mineblyat:destroyer", 1);
  state.inventory[4] = stack("mineblyat:enhanced_crafter", 1);
  state.inventory[5] = stack("minecraft:mystery_widget", 3);
  state.inventory[6] = stack("mymod:star", 1);

  host.queue.push(1, 1, undefined);
  showCrafterUI(asPlayer(), () => snapshot(state), () => undefined);
  await flush();

  const sourceForm = formAt(2);
  assert.equal(sourceForm.titleText, "增强型合成器 · 选择放入物品");
  assert.deepEqual(iconsOf(sourceForm), [
    "textures/items/coal",
    "textures/items/wheat",
    "textures/items/placer_icon",
    "textures/items/destroyer_icon",
    "textures/items/enhanced_crafter_icon",
    ICON.filled,
    ICON.filled,
    undefined,
    ICON.close,
  ]);
  const sourceTexts = textsOf(sourceForm);
  assert.match(sourceTexts[2] ?? "", /^快捷栏 3｜放置器 ×?1$/);
  assert.match(sourceTexts[3] ?? "", /^快捷栏 4｜破坏器/);
  assert.match(sourceTexts[4] ?? "", /^快捷栏 5｜增强型合成器/);
  assertButtonIconsResolve(sourceForm);

  // The three addon items must be backed by the resource pack's own texture
  // mapping and PNG files, not by a guessed vanilla texture name.
  const ownItemTextures = readRpJson<{ texture_data: Record<string, { textures: string }> }>(
    "textures/item_texture.json",
  ).texture_data;
  for (const [key, iconPath] of [
    ["placer_icon", "textures/items/placer_icon"],
    ["destroyer_icon", "textures/items/destroyer_icon"],
    ["enhanced_crafter_icon", "textures/items/enhanced_crafter_icon"],
  ] as const) {
    assert.equal(ownItemTextures[key]?.textures, iconPath, `${key} 必须在 item_texture.json 中登记`);
    assert.ok(existsSync(cr(`${iconPath}.png`)), `自有物品图标未落盘：${iconPath}`);
  }
});

test("result preview has no icon when empty and a safe fallback icon for an unknown result item", async () => {
  resetHost();
  const state = createView();

  host.queue.push(undefined);
  showCrafterUI(asPlayer(), () => snapshot(state), () => undefined);
  await flush();
  const empty = formAt(0);
  assert.equal(iconsOf(empty)[11], undefined);
  assert.equal(textsOf(empty)[11], "合成结果：暂无结果");
  assert.match(bodyOf(empty), /合成结果：暂无合成结果/);

  resetHost();
  state.result = stack("minecraft:mystery_widget", 1);
  host.queue.push(undefined);
  showCrafterUI(asPlayer(), () => snapshot(state), () => undefined);
  await flush();
  const unknown = formAt(0);
  assert.equal(iconsOf(unknown)[11], ICON.filled, "未知物品必须回退到自有通用格图标，不猜原版贴图");
  assert.equal(textsOf(unknown)[11], "合成结果：mystery w… ×1");
  assert.match(bodyOf(unknown), /合成结果：mystery widget ×1/);
  assertButtonIconsResolve(unknown);
});
