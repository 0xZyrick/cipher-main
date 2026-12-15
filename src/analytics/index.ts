import {
  getAnalytics,
  isSupported,
  logEvent,
  setAnalyticsCollectionEnabled,
  type Analytics,
} from "firebase/analytics";
import { initializeApp } from "firebase/app";
import {
  inject as injectVercelAnalytics,
  track as trackVercelEvent,
  type BeforeSendEvent,
} from "@vercel/analytics";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

type AnalyticsEventName =
  | "login_complete"
  | "campaign_open"
  | "campaign_complete"
  | "campaign_abandon"
  | "battle_start"
  | "battle_end"
  | "onchain_match_start"
  | "onchain_match_end";

const PREFERENCE_KEY = "cfc_analytics_enabled";

function readAnalyticsPreference(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(PREFERENCE_KEY) === "false"
      ? false
      : true;
  } catch (error: unknown) {
    console.warn("Analytics preference could not be read; analytics is disabled.", error);
    return false;
  }
}

let analytics: Analytics | null = null;
let initialization: Promise<void> | null = null;
let analyticsEnabled = readAnalyticsPreference();

function filterVercelEvent(event: BeforeSendEvent): BeforeSendEvent | null {
  return analyticsEnabled ? event : null;
}

export function isAnalyticsEnabled(): boolean {
  return analyticsEnabled;
}

export function initializeVercelAnalytics(): void {
  if (analyticsEnabled) injectVercelAnalytics({ beforeSend: filterVercelEvent });
}

export function setAnalyticsEnabled(enabled: boolean): boolean {
  try {
    window.localStorage.setItem(PREFERENCE_KEY, String(enabled));
  } catch (error: unknown) {
    console.warn("Analytics preference could not be saved.", error);
    if (enabled) return analyticsEnabled;
  }

  analyticsEnabled = enabled;
  if (analytics) {
    try {
      setAnalyticsCollectionEnabled(analytics, enabled);
    } catch (error: unknown) {
      console.warn("Firebase Analytics collection preference could not be applied.", error);
    }
  }
  if (enabled) {
    initializeVercelAnalytics();
    void initializeFirebaseAnalytics();
  }
  return analyticsEnabled;
}

export function initializeFirebaseAnalytics(): Promise<void> {
  if (!analyticsEnabled || !config.apiKey || !config.appId || !config.measurementId) {
    return Promise.resolve();
  }
  if (initialization) return initialization;

  initialization = isSupported()
    .then((supported) => {
      if (!supported || !analyticsEnabled) {
        initialization = null;
        return;
      }
      analytics = getAnalytics(initializeApp(config));
    })
    .catch((error: unknown) => {
      console.warn("Firebase Analytics could not be initialized.", error);
      initialization = null;
    });

  return initialization;
}

function dispatchEvent(
  name: string,
  parameters?: Record<string, string | number | boolean>,
  firebaseParameters = parameters,
): void {
  if (!analyticsEnabled) return;
  try {
    trackVercelEvent(name, parameters);
  } catch (error: unknown) {
    console.warn("Vercel Analytics event could not be logged.", error);
  }
  void initializeFirebaseAnalytics().then(() => {
    if (!analyticsEnabled || !analytics) return;
    try {
      logEvent(analytics, name, firebaseParameters);
    } catch (error: unknown) {
      console.warn("Firebase Analytics event could not be logged.", error);
    }
  });
}

export function trackEvent(
  name: AnalyticsEventName,
  parameters?: Record<string, string | number | boolean>,
): void {
  dispatchEvent(name, parameters);
}

export function trackScreenView(screen: string): void {
  dispatchEvent(
    "screen_view",
    { screen_name: screen },
    { firebase_screen: screen, firebase_screen_class: "App" },
  );
}
