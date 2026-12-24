const MOCK_USER = {
  uid: "preview-user-1",
  email: "preview@example.com",
  displayName: "プレビュー",
};

const authInstance = {
  currentUser: MOCK_USER,
  revokeToken: async () => {},
};

export function getAuth() {
  return authInstance;
}

export function onAuthStateChanged(_auth, listener) {
  queueMicrotask(() => {
    listener(MOCK_USER);
  });
  return () => {};
}

export const AppleAuthProvider = {
  credential: () => ({}),
};

export async function signInWithCredential() {
  return { user: MOCK_USER };
}

export async function reauthenticateWithCredential() {}
export async function revokeToken() {}
export async function deleteUser() {}
export async function signOut() {}
