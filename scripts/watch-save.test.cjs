const { test } = require("node:test");
const assert = require("node:assert/strict");
require("tsx/cjs");

test("Watch Firestore adapter retries after a lost commit reply without a second debit", async t => {
  const entries = new Map([
    ["households/h/members/u", { joinedAt: { seconds: 100, nanoseconds: 345000 } }],
    ["households/h/accounts/default", { name: "現金", balance: 10000 }],
    ["households/h/categories/food", { name: "食費", type: "expense" }],
    ["households/h/breakdowns/bd1", { name: "外食", categoryId: "food" }],
    ["households/h/stores/st1", { name: "ローソン", categoryId: "food" }],
  ]);
  const ref = (parent, ...parts) => ({
    path: [parent.path, ...parts].filter(Boolean).join("/"), id: parts.at(-1),
  });
  const read = async r => ({ metadata: {}, id: r.id, data: () => entries.get(r.path) });
  let uid = "u", attempts = 0, writes = 0;
  const fake = {
    getFirestore: () => ({}), collection: ref,
    doc: (parent, ...parts) => ref(parent, ...(parts.length ? parts : ["token"])),
    query: q => q, where: () => null,
    getDocFromServer: read, getDocsFromServer: async q => {
      const prefix = q.path + "/";
      const docs = [];
      for (const path of entries.keys()) {
        if (path.startsWith(prefix)) {
          const id = path.slice(prefix.length);
          if (!id.includes("/")) docs.push(await read(ref(q, id)));
        }
      }
      return { metadata: {}, docs };
    },
    increment: n => n, serverTimestamp: () => 123,
    runTransaction: async (_, fn) => {
      attempts++;
      const staged = new Map();
      await fn({
        get: read, set: (r, data) => staged.set(r.path, data),
        update: (r, data) => {
          const old = entries.get(r.path);
          staged.set(r.path, typeof data.balance === "number"
            ? { ...old, balance: old.balance + data.balance }
            : { ...old, ...data });
        },
      });
      if (attempts === 1) throw new Error("failed before commit");
      for (const [path, data] of staged) entries.set(path, data);
      writes += staged.size;
      if (attempts === 2) throw new Error("lost acknowledgement");
    },
  };
  for (const [name, replacement] of [
    ["@react-native-firebase/firestore", fake],
    ["../lib/auth", { getCurrentUser: () => ({ uid }) }],
    ["../lib/household", {}],
  ]) {
    const id = require.resolve(name);
    const original = require.cache[id];
    require.cache[id] = { id, loaded: true, exports: replacement };
    t.after(() => { if (original) require.cache[id] = original; else delete require.cache[id]; });
  }
  const api = require("../lib/firestore");
  api.setCachedHouseholdId("h");
  const send = api.watchExpenseSession("u", "h", () => true, async key => key);
  const catalog = await send({});
  assert.deepEqual(catalog.breakdowns, [{ id: "bd1", categoryId: "food", name: "外食" }]);
  assert.deepEqual(catalog.stores, [{ id: "st1", name: "ローソン", categoryId: "food" }]);
  const token = "watch-47AB0011-55AA-4333-A111-EEEEEEEEEEEE";
  const save = { scope: catalog.scope, rows: [{ token, amount: 3280, date: "2026-12-12",
    account: catalog.account, category: catalog.categories[0],
    breakdown: catalog.breakdowns[0], store: catalog.stores[0] }] };
  const offline = await send(save);
  assert.deepEqual(offline.acked, []);
  assert.deepEqual(offline.review, []);
  assert.equal(entries.size, 5);
  assert.deepEqual((await send(save)).acked, []);
  assert.deepEqual((await send(save)).acked, [token]);
  assert.equal(writes, 5);
  assert.equal(entries.get("households/h/accounts/default").balance, 6720);
  assert.equal(entries.get("households/h/meta/dataVersion").updatedAt, 123);
  assert.equal(entries.get("households/h/stores/st1").lastUsedAt, 123);
  assert.equal(entries.get("households/h/storeCategoryUsage/st1_food").storeId, "st1");
  const row = entries.get("households/h/transactions/" + token);
  assert.equal(row.categoryNameSnapshot, "食費");
  assert.equal(row.breakdownId, "bd1");
  assert.equal(row.breakdownNameSnapshot, "外食");
  assert.equal(row.storeId, "st1");
  assert.equal(row.storeNameSnapshot, "ローソン");
  assert.equal(row.createdBy, "u");
  assert.equal(row.memo, "");
  assert.ok(!JSON.stringify(row).includes("スーパー"));
  row.deleted = true;
  assert.deepEqual((await send(save)).review, [token]);
  assert.equal(writes, 5);
  entries.set("households/h/members/u", { joinedAt: { seconds: 100, nanoseconds: 346000 } });
  const rejoined = await send(save);
  assert.deepEqual(rejoined.acked, []);
  assert.equal(rejoined.owner, catalog.owner);
  assert.notEqual(rejoined.scope, catalog.scope);
  uid = "other";
  await assert.rejects(send(save));
  uid = "u";
  api.clearHouseholdCache();
  await assert.rejects(send(save));
  assert.equal(attempts, 4);
});

function fakeFirestore(t, entries, { loseFirstAck = false } = {}) {
  const ref = (parent, ...parts) => ({
    path: [parent.path, ...parts].filter(Boolean).join("/"), id: parts.at(-1),
  });
  const read = async r => ({ metadata: {}, id: r.id, exists: () => entries.has(r.path), data: () => entries.get(r.path) });
  const stats = { attempts: 0 };
  const fake = {
    getFirestore: () => ({}), collection: ref,
    doc: (parent, ...parts) => ref(parent, ...(parts.length ? parts : ["auto"])),
    query: q => q, where: () => null,
    getDocFromServer: read, getDocsFromServer: async q => {
      const prefix = q.path + "/";
      const docs = [];
      for (const path of entries.keys()) {
        if (path.startsWith(prefix) && !path.slice(prefix.length).includes("/")) {
          docs.push(await read(ref(q, path.slice(prefix.length))));
        }
      }
      return { metadata: {}, docs };
    },
    increment: n => n, serverTimestamp: () => 123,
    runTransaction: async (_, fn) => {
      stats.attempts++;
      const staged = new Map();
      await fn({
        get: read, set: (r, data, opts) => staged.set(r.path, opts?.merge ? { ...entries.get(r.path), ...data } : data),
        update: (r, data) => {
          const old = entries.get(r.path);
          if (!old) throw new Error("update of missing document");
          staged.set(r.path, typeof data.balance === "number" ? { ...old, balance: old.balance + data.balance } : { ...old, ...data });
        },
      });
      for (const [path, data] of staged) entries.set(path, data);
      if (loseFirstAck && stats.attempts === 1) throw new Error("lost acknowledgement");
    },
  };
  for (const [name, replacement] of [
    ["@react-native-firebase/firestore", fake],
    ["../lib/auth", { getCurrentUser: () => ({ uid: "u" }) }],
    ["../lib/household", {}],
  ]) {
    const id = require.resolve(name);
    const original = require.cache[id];
    require.cache[id] = { id, loaded: true, exports: replacement };
    t.after(() => { if (original) require.cache[id] = original; else delete require.cache[id]; });
  }
  const apiId = require.resolve("../lib/firestore");
  delete require.cache[apiId];
  t.after(() => { delete require.cache[apiId]; });
  const api = require("../lib/firestore");
  api.setCachedHouseholdId("h");
  return { api, stats };
}

const baseEntries = () => new Map([
  ["households/h/members/u", { joinedAt: { seconds: 100, nanoseconds: 345000 } }],
  ["households/h/accounts/default", { name: "現金", balance: 10000 }],
  ["households/h/categories/food", { name: "食費", type: "expense" }],
  ["households/h/stores/st1", { name: "Lawson", categoryId: null }],
]);
const digest = async value => "h" + [...value].map(c => c.codePointAt(0).toString(16)).join("");

test("a Watch-entered store is created once, even when the reply is lost", async t => {
  const entries = baseEntries();
  const { api, stats } = fakeFirestore(t, entries, { loseFirstAck: true });
  const send = api.watchExpenseSession("u", "h", () => true, digest);
  const catalog = await send({});
  assert.equal(typeof catalog.issued, "number");
  const token = "watch-47AB0011-55AA-4333-A111-EEEEEEEEEEEE";
  const save = { scope: catalog.scope, rows: [{ token, amount: 1200, date: "2026-12-13",
    account: catalog.account, category: catalog.categories[0], newStoreName: "はなまる亭" }] };
  assert.deepEqual((await send(save)).acked, []);
  const result = await send(save);
  assert.deepEqual(result.acked, [token]);
  assert.equal(stats.attempts, 2);
  const created = [...entries].filter(([path]) => path.startsWith("households/h/stores/") && path !== "households/h/stores/st1");
  assert.equal(created.length, 1);
  const [storePath, store] = created[0];
  const storeId = storePath.split("/").at(-1);
  assert.match(storeId, /^wn-[0-9a-zA-Z]+$/);
  assert.deepEqual(store, { name: "はなまる亭", categoryId: "food", lastUsedAt: 123, updatedAt: 123 });
  assert.equal(entries.get(`households/h/storeCategoryUsage/${storeId}_food`).storeId, storeId);
  const record = entries.get("households/h/transactions/" + token);
  assert.equal(record.storeId, storeId);
  assert.equal(record.storeNameSnapshot, "はなまる亭");
  assert.equal(entries.get("households/h/accounts/default").balance, 8800);
  assert.ok(result.stores.some(s => s.id === storeId && s.name === "はなまる亭"));
});

test("a Watch-entered name that already exists reuses that store", async t => {
  const entries = baseEntries();
  const { api } = fakeFirestore(t, entries);
  const send = api.watchExpenseSession("u", "h", () => true, digest);
  const catalog = await send({});
  const token = "watch-57AB0011-55AA-4333-A111-EEEEEEEEEEEE";
  const result = await send({ scope: catalog.scope, rows: [{ token, amount: 500, date: "2026-12-13",
    account: catalog.account, category: catalog.categories[0], newStoreName: "lawson" }] });
  assert.deepEqual(result.acked, [token]);
  assert.equal([...entries.keys()].filter(p => p.startsWith("households/h/stores/")).length, 1);
  assert.equal(entries.get("households/h/transactions/" + token).storeId, "st1");
  assert.equal(entries.get("households/h/transactions/" + token).storeNameSnapshot, "Lawson");
  assert.equal(entries.get("households/h/stores/st1").categoryId, "food");
});

test("review rows carry a reason code and the revision they judged; blank masters are skipped", async t => {
  const entries = baseEntries();
  entries.set("households/h/categories/blank", { name: "  ", type: "expense" });
  entries.set("households/h/stores/empty", { name: "", categoryId: null });
  const { api } = fakeFirestore(t, entries);
  const send = api.watchExpenseSession("u", "h", () => true, digest);
  const catalog = await send({});
  assert.deepEqual(catalog.categories.map(c => c.id), ["food"]);
  assert.deepEqual(catalog.stores.map(s => s.id), ["st1"]);
  const token = "watch-67AB0011-55AA-4333-A111-EEEEEEEEEEEE";
  const result = await send({ scope: catalog.scope, rows: [{ token, amount: 500, date: "2026-12-13", rev: 2,
    account: catalog.account, category: { id: "gone", name: "旧カテゴリ", type: "expense" } }] });
  assert.deepEqual(result.review, [token]);
  assert.deepEqual(result.reasons, { [token]: "category" });
  assert.deepEqual(result.revs, { [token]: 2 });
});

test("a new store name finds an existing store even beyond the Watch list limit", async t => {
  const entries = baseEntries();
  for (let i = 0; i < 160; i++) {
    entries.set(`households/h/stores/x${i}`, { name: "店" + i, categoryId: null, lastUsedAt: 1000 + i });
  }
  const { api } = fakeFirestore(t, entries);
  const send = api.watchExpenseSession("u", "h", () => true, digest);
  const catalog = await send({});
  assert.ok(!catalog.stores.some(s => s.id === "st1"));
  const token = "watch-77AB0011-55AA-4333-A111-EEEEEEEEEEEE";
  const result = await send({ scope: catalog.scope, rows: [{ token, amount: 500, date: "2026-12-13",
    account: catalog.account, category: catalog.categories[0], newStoreName: "LAWSON" }] });
  assert.deepEqual(result.acked, [token]);
  assert.equal(entries.get("households/h/transactions/" + token).storeId, "st1");
});
