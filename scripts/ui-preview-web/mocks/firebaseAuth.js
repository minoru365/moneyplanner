function getScenario() {
  if (typeof window === "undefined") return "home";
  const params = new URLSearchParams(window.location.search);
  return params.get("scenario") ?? "home";
}

const MOCK_USER = {
  uid: "preview-user-1",
  email: "preview@example.com",
  displayName: "さくら",
};

const listeners = new Set();
let signedIn = getScenario() !== "auth";

const authInstance = {
  get currentUser() {
    return signedIn ? MOCK_USER : null;
  },
  revokeToken: async () => {},
};

function notifyListeners() {
  const user = authInstance.currentUser;
  for (const listener of listeners) {
    listener(user);
  }
}

export function getAuth() {
  return authInstance;
}

export function onAuthStateChanged(_auth, listener) {
  listeners.add(listener);
  queueMicrotask(() => {
    if (listeners.has(listener)) {
      listener(authInstance.currentUser);
    }
  });
  return () => {
    listeners.delete(listener);
  };
}

export const AppleAuthProvider = {
  credential: () => ({}),
};

export async function signInWithCredential() {
  signedIn = true;
  notifyListeners();
  return { user: MOCK_USER };
}

export async function reauthenticateWithCredential() {}
export async function revokeToken() {}
export async function deleteUser() {
  signedIn = false;
  notifyListeners();
}
export async function signOut() {
  signedIn = false;
  notifyListeners();
}
