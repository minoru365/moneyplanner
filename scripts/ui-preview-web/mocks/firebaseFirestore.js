function getScenario() {
  if (typeof window === "undefined") return "home";
  const params = new URLSearchParams(window.location.search);
  return params.get("scenario") ?? "home";
}

let retryingCallCount = 0;

const SAMPLE_ACCOUNTS = [
  {
    id: "default",
    data: {
      name: "家計",
      balance: 248500,
      initialBalance: 200000,
      isDefault: true,
    },
  },
];

const SAMPLE_CATEGORIES = [
  {
    id: "cat-food",
    data: {
      name: "食費",
      type: "expense",
      color: "#E06D53",
      isDefault: true,
      displayOrder: 0,
    },
  },
  {
    id: "cat-daily",
    data: {
      name: "日用品",
      type: "expense",
      color: "#4E89AE",
      isDefault: true,
      displayOrder: 1,
    },
  },
  {
    id: "cat-salary",
    data: {
      name: "給与所得",
      type: "income",
      color: "#1565C0",
      isDefault: true,
      displayOrder: 0,
    },
  },
];

const SAMPLE_BREAKDOWNS = [
  {
    id: "bd-grocery",
    data: {
      categoryId: "cat-food",
      name: "食料品",
      isDefault: true,
      displayOrder: 0,
    },
  },
  {
    id: "bd-dining",
    data: {
      categoryId: "cat-food",
      name: "外食",
      isDefault: true,
      displayOrder: 1,
    },
  },
];

function makeDocSnap(id, data, fromCache = true) {
  return {
    id,
    exists: () => data !== null,
    data: () => data,
    metadata: { fromCache, hasPendingWrites: false },
  };
}

function makeQuerySnap(items, fromCache = true) {
  const docs = items.map((item) => ({
    id: item.id,
    data: () => item.data,
    ref: { id: item.id },
  }));
  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    metadata: { fromCache, hasPendingWrites: false },
  };
}

export class Timestamp {
  constructor(seconds, nanoseconds) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }
  toDate() {
    return new Date(this.seconds * 1000);
  }
  toMillis() {
    return this.seconds * 1000;
  }
  static fromDate(date) {
    return new Timestamp(Math.floor(date.getTime() / 1000), 0);
  }
}

export function getFirestore() {
  return { __mock: true };
}

export function doc(parent, ...segments) {
  const basePath = parent && parent.path ? parent.path : "";
  const fullPath = [basePath, ...segments].filter(Boolean).join("/");
  const parts = fullPath.split("/");
  return { type: "doc", path: fullPath, id: parts[parts.length - 1] ?? "" };
}

export function collection(parent, ...segments) {
  const basePath = parent && parent.path ? parent.path : "";
  const fullPath = [basePath, ...segments].filter(Boolean).join("/");
  return { type: "collection", path: fullPath };
}

export function query(ref, ...constraints) {
  return { type: "query", path: ref?.path ?? "", constraints };
}

export function where(field, op, value) {
  return { type: "where", field, op, value };
}

export function orderBy(field, dir = "asc") {
  return { type: "orderBy", field, dir };
}

export function limit(n) {
  return { type: "limit", n };
}

export function startAfter(docSnap) {
  return { type: "startAfter", docSnap };
}

export function serverTimestamp() {
  return Timestamp.fromDate(new Date());
}

export function deleteField() {
  return { __deleteField: true };
}

export function increment(n) {
  return { __increment: n };
}

function itemsForCollectionPath(colPath, constraints = []) {
  if (colPath.endsWith("/accounts")) return SAMPLE_ACCOUNTS;
  if (colPath.endsWith("/categories")) {
    const typeFilter = constraints.find(
      (c) => c?.type === "where" && c.field === "type",
    );
    if (typeFilter) {
      return SAMPLE_CATEGORIES.filter((c) => c.data.type === typeFilter.value);
    }
    return SAMPLE_CATEGORIES;
  }
  if (colPath.endsWith("/breakdowns")) return SAMPLE_BREAKDOWNS;
  return [];
}

function docDataForPath(docPath) {
  if (docPath === "users/preview-user-1") {
    return { householdId: "preview-household-1", displayName: "プレビュー" };
  }
  if (docPath === "households/preview-household-1/members/preview-user-1") {
    return { displayName: "プレビュー" };
  }
  return null;
}

export async function getDocFromCache(ref) {
  const scenario = getScenario();
  if (scenario !== "home") {
    throw new Error("preview: cache miss");
  }
  const data = docDataForPath(ref.path);
  return makeDocSnap(ref.id, data, true);
}

export async function getDoc(ref) {
  const scenario = getScenario();
  if (scenario === "loading_server") {
    return new Promise(() => {});
  }
  if (scenario === "retrying") {
    retryingCallCount += 1;
    if (retryingCallCount === 1) {
      throw new Error("preview: temporary network error");
    }
    return new Promise(() => {});
  }
  if (scenario === "error") {
    throw new Error("preview: offline");
  }
  return makeDocSnap(ref.id, docDataForPath(ref.path), false);
}

export async function getDocFromServer(ref) {
  return getDoc(ref);
}

export async function getDocsFromCache(q) {
  const items = itemsForCollectionPath(q.path ?? "", q.constraints ?? []);
  return makeQuerySnap(items, true);
}

export async function getDocs(q) {
  const items = itemsForCollectionPath(q.path ?? "", q.constraints ?? []);
  return makeQuerySnap(items, false);
}

export async function getDocsFromServer(q) {
  return getDocs(q);
}

export function onSnapshot(refOrQuery, optionsOrNext, maybeNext) {
  const onNext =
    typeof optionsOrNext === "function" ? optionsOrNext : maybeNext;
  queueMicrotask(() => {
    if (!onNext) return;
    if (refOrQuery?.type === "doc") {
      onNext(makeDocSnap(refOrQuery.id, docDataForPath(refOrQuery.path), true));
    } else {
      const items = itemsForCollectionPath(
        refOrQuery?.path ?? "",
        refOrQuery?.constraints ?? [],
      );
      onNext(makeQuerySnap(items, true));
    }
  });
  return () => {};
}

export async function addDoc() {
  return { id: "mock-doc-id" };
}
export async function setDoc() {}
export async function updateDoc() {}
export async function deleteDoc() {}

export function writeBatch() {
  return {
    set() {},
    update() {},
    delete() {},
    commit: async () => {},
  };
}

export async function runTransaction(_db, updateFn) {
  return updateFn({
    get: async (ref) => makeDocSnap(ref.id, docDataForPath(ref.path), false),
    set() {},
    update() {},
    delete() {},
  });
}
