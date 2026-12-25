/**
 * SECURE LOCAL BROWSER ACCOUNT VAULT (IndexedDB + Web Crypto PBKDF2-SHA256)
 * Keeps student accounts resilient across ephemeral cloud server restarts AND enables
 * true offline login when Wi-Fi is completely disconnected.
 * Never stores plaintext passwords — only per-user salted PBKDF2-SHA256 hashes.
 */
import type { User } from '../types';

const ACCOUNTS_DB_NAME = 'edusync_local_accounts_v1';
const ACCOUNTS_STORE = 'accounts';
const PBKDF2_ITERATIONS = 100_000;

interface StoredLocalAccount {
  email: string; // primary key (lowercase)
  id: string;
  name: string;
  major: string;
  study_goal: string;
  daily_goal_minutes: number;
  theme_preference: 'dark' | 'light';
  created_at: string;
  passwordSaltHex: string;
  passwordHashHex: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePasswordHash(password: string, salt: Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

function openAccountsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(ACCOUNTS_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ACCOUNTS_STORE)) {
        db.createObjectStore(ACCOUNTS_STORE, { keyPath: 'email' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open local accounts store.'));
  });
}

async function getAccountRecord(email: string): Promise<StoredLocalAccount | undefined> {
  const db = await openAccountsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ACCOUNTS_STORE, 'readonly');
    const req = tx.objectStore(ACCOUNTS_STORE).get(email.trim().toLowerCase());
    req.onsuccess = () => resolve(req.result as StoredLocalAccount | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function putAccountRecord(record: StoredLocalAccount): Promise<void> {
  const db = await openAccountsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ACCOUNTS_STORE, 'readwrite');
    tx.objectStore(ACCOUNTS_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function toUser(record: StoredLocalAccount): User {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    major: record.major,
    study_goal: record.study_goal,
    daily_goal_minutes: record.daily_goal_minutes,
    theme_preference: record.theme_preference,
    created_at: record.created_at,
  };
}

export async function saveLocalAccount(user: User, password: string): Promise<void> {
  try {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hashHex = await derivePasswordHash(password, salt);

    const record: StoredLocalAccount = {
      email: user.email.trim().toLowerCase(),
      id: user.id,
      name: user.name,
      major: user.major || 'Computer Science',
      study_goal: user.study_goal || 'Master core concepts and achieve 90%+ on exams',
      daily_goal_minutes: user.daily_goal_minutes || 60,
      theme_preference: user.theme_preference === 'light' ? 'light' : 'dark',
      created_at: user.created_at || new Date().toISOString(),
      passwordSaltHex: bytesToHex(salt),
      passwordHashHex: hashHex,
    };
    await putAccountRecord(record);
  } catch {
    // Non-fatal if browser blocks IndexedDB (e.g., strict private mode)
  }
}

export async function verifyLocalAccount(email: string, password: string): Promise<User | null> {
  try {
    const record = await getAccountRecord(email);
    if (!record) return null;
    const salt = hexToBytes(record.passwordSaltHex);
    const candidateHash = await derivePasswordHash(password, salt);
    if (!timingSafeEqualHex(candidateHash, record.passwordHashHex)) {
      return null;
    }
    return toUser(record);
  } catch {
    return null;
  }
}

export async function hasLocalAccount(email: string): Promise<boolean> {
  try {
    const record = await getAccountRecord(email);
    return Boolean(record);
  } catch {
    return false;
  }
}

export async function updateLocalAccountProfile(user: User): Promise<void> {
  try {
    const existing = await getAccountRecord(user.email);
    if (!existing) return;
    await putAccountRecord({
      ...existing,
      name: user.name,
      major: user.major,
      study_goal: user.study_goal,
      daily_goal_minutes: user.daily_goal_minutes,
      theme_preference: user.theme_preference === 'light' ? 'light' : 'dark',
    });
  } catch {
    // non-fatal
  }
}

export async function updateLocalAccountPassword(email: string, newPassword: string): Promise<void> {
  try {
    const existing = await getAccountRecord(email);
    if (!existing) return;
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hashHex = await derivePasswordHash(newPassword, salt);
    await putAccountRecord({
      ...existing,
      passwordSaltHex: bytesToHex(salt),
      passwordHashHex: hashHex,
    });
  } catch {
    // non-fatal
  }
}
