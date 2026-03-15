import { Store } from "@tauri-apps/plugin-store";
import type { AppSettings } from "@/lib/types";

const STORE_FILE = "settings.json";
const KEY_AUTOSTART = "autostart_enabled";
const KEY_AUTOTRACK = "auto_track_enabled";

let storePromise: Promise<Store> | null = null;

async function getStore(): Promise<Store> {
  if (!storePromise) {
    storePromise = Store.load(STORE_FILE);
  }

  return storePromise;
}

export async function loadSettings(): Promise<AppSettings> {
  const store = await getStore();

  const autoStartEnabled = (await store.get<boolean>(KEY_AUTOSTART)) ?? false;
  const autoTrackEnabled = (await store.get<boolean>(KEY_AUTOTRACK)) ?? false;

  return {
    autoStartEnabled,
    autoTrackEnabled,
  };
}

export async function setAutoStartEnabled(value: boolean): Promise<void> {
  const store = await getStore();
  await store.set(KEY_AUTOSTART, value);
  await store.save();
}

export async function setAutoTrackEnabled(value: boolean): Promise<void> {
  const store = await getStore();
  await store.set(KEY_AUTOTRACK, value);
  await store.save();
}
