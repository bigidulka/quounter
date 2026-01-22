import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { useSettingsStore } from "./settingsStore";

export type NotificationType = "quotaLow" | "cooling" | "proxyCrash" | "info";

interface NotificationOptions {
  title: string;
  body: string;
  type: NotificationType;
}

let permissionChecked = false;
let hasPermission = false;

async function ensurePermission(): Promise<boolean> {
  if (permissionChecked) return hasPermission;

  try {
    hasPermission = await isPermissionGranted();
    if (!hasPermission) {
      const permission = await requestPermission();
      hasPermission = permission === "granted";
    }
    permissionChecked = true;
  } catch (e) {
    console.error("Failed to check notification permission:", e);
    hasPermission = false;
    permissionChecked = true;
  }

  return hasPermission;
}

function shouldSendNotification(type: NotificationType): boolean {
  const settings = useSettingsStore.getState();

  if (!settings.notificationsEnabled) return false;

  switch (type) {
    case "quotaLow":
      return settings.notifyOnQuotaLow;
    case "cooling":
      return settings.notifyOnCooling;
    case "proxyCrash":
      return settings.notifyOnProxyCrash;
    case "info":
      return true;
    default:
      return false;
  }
}

export async function notify(options: NotificationOptions): Promise<void> {
  if (!shouldSendNotification(options.type)) return;

  const permitted = await ensurePermission();
  if (!permitted) return;

  try {
    sendNotification({
      title: options.title,
      body: options.body,
    });
  } catch (e) {
    console.error("Failed to send notification:", e);
  }
}

export async function notifyQuotaLow(
  provider: string,
  account: string,
  percentage: number
): Promise<void> {
  const settings = useSettingsStore.getState();
  if (percentage > settings.quotaAlertThreshold) return;

  await notify({
    title: "Low Quota Alert",
    body: `${provider} account ${account} is at ${Math.round(percentage)}% quota`,
    type: "quotaLow",
  });
}

export async function notifyCooling(
  provider: string,
  account: string
): Promise<void> {
  await notify({
    title: "Cooling Period",
    body: `${provider} account ${account} has entered cooling period`,
    type: "cooling",
  });
}

export async function notifyProxyCrash(error?: string): Promise<void> {
  await notify({
    title: "Proxy Crashed",
    body: error || "The proxy server has stopped unexpectedly",
    type: "proxyCrash",
  });
}

export async function notifyInfo(title: string, body: string): Promise<void> {
  await notify({
    title,
    body,
    type: "info",
  });
}
