import { Store } from "@tauri-apps/plugin-store";
import {
  DEFAULT_ACTIVE_END_HOUR,
  DEFAULT_ACTIVE_START_HOUR,
  normalizeActiveHours,
} from "@/lib/active-hours";
import type { AppSettings } from "@/lib/types";

const STORE_FILE = "settings.json";
const KEY_AUTOSTART = "autostart_enabled";
const KEY_AUTOTRACK = "auto_track_enabled";
const KEY_ACTIVE_START_HOUR = "active_start_hour";
const KEY_ACTIVE_END_HOUR = "active_end_hour";

let storePromise: Promise<Store> | null = null;

async function getStore(): Promise<Store> {
  if (!storePromise) {
    storePromise = Store.load(STORE_FILE);
  }

  return storePromise;
}

export async function loadSettings(): Promise<AppSettings> {
  const store = await getStore();

  const [
    autoStartEnabled,
    autoTrackEnabled,
    storedActiveStartHour,
    storedActiveEndHour,
  ] = await Promise.all([
    store.get<boolean>(KEY_AUTOSTART),
    store.get<boolean>(KEY_AUTOTRACK),
    store.get<number>(KEY_ACTIVE_START_HOUR),
    store.get<number>(KEY_ACTIVE_END_HOUR),
  ]);
  const activeHours = normalizeActiveHours(
    storedActiveStartHour ?? DEFAULT_ACTIVE_START_HOUR,
    storedActiveEndHour ?? DEFAULT_ACTIVE_END_HOUR,
  );

  return {
    autoStartEnabled: autoStartEnabled ?? false,
    autoTrackEnabled: autoTrackEnabled ?? false,
    activeStartHour: activeHours.activeStartHour,
    activeEndHour: activeHours.activeEndHour,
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

export async function setActiveHours(
  activeStartHour: number,
  activeEndHour: number,
): Promise<void> {
  const store = await getStore();
  const normalized = normalizeActiveHours(activeStartHour, activeEndHour);
  await store.set(KEY_ACTIVE_START_HOUR, normalized.activeStartHour);
  await store.set(KEY_ACTIVE_END_HOUR, normalized.activeEndHour);
  await store.save();
}
