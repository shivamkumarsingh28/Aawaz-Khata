import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";
import { useEffect, useState } from "react";

export type ConnectionState = "online" | "degraded" | "offline";

const LANG_KEY = "aawazkhata.lang";

export function useConnection(): {
  state: ConnectionState;
  isConnected: boolean | null;
} {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [reachable, setReachable] = useState<boolean | null>(null);

  useEffect(() => {
    onlineManager.setEventListener((setOnline) => {
      const unsub = NetInfo.addEventListener((s) => {
        setConnected(s.isConnected ?? null);
        setReachable(s.isInternetReachable ?? null);
        setOnline(!!s.isConnected && s.isInternetReachable !== false);
      });
      return unsub;
    });
    NetInfo.fetch()
      .then((s) => {
        setConnected(s.isConnected ?? null);
        setReachable(s.isInternetReachable ?? null);
      })
      .catch(() => setConnected(false));
  }, []);

  const state: ConnectionState =
    connected === false || reachable === false
      ? "offline"
      : connected == null
        ? "degraded"
        : "online";
  return { state, isConnected: connected };
}

export type Lang = "hi" | "en";

export function useLang(): { lang: Lang; setLang: (l: Lang) => void } {
  const [lang, setLangState] = useState<Lang>("hi");
  useEffect(() => {
    AsyncStorage.getItem(LANG_KEY)
      .then((v) => {
        if (v === "hi" || v === "en") setLangState(v);
      })
      .catch(() => {});
  }, []);
  const setLang = (l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem(LANG_KEY, l).catch(() => {});
  };
  return { lang, setLang };
}

const STRINGS: Record<string, Record<Lang, string>> = {
  appName: { hi: "आवाज़ खाता", en: "Aawaz Khata" },
  listening: { hi: "सुन रहा हूँ…", en: "Listening…" },
  serverUnreachable: {
    hi: "सर्वर से जुड़ नहीं पा रहे",
    en: "Cannot reach the server",
  },
  staleData: { hi: "पुराना डेटा", en: "Stale data" },
  syncPending: { hi: "sync pending", en: "sync pending" },
  cancel: { hi: "रद्द करें", en: "Cancel" },
  retry: { hi: "फिर से", en: "Retry" },
  save: { hi: "सेव करें", en: "Save" },
  confirm: { hi: "पक्का करें", en: "Confirm" },
  yes: { hi: "हाँ, सही है", en: "Yes, correct" },
  no: { hi: "नहीं, दोबारा", en: "No, retry" },
  undo: { hi: "वापस लें (Undo)", en: "Undo" },
  micDenied: {
    hi: "माइक की अनुमति नहीं मिली। सेटिंग में जाकर माइक चालू करें, या नीचे कीपैड से entry करें।",
    en: "Microphone permission denied. Enable it in settings, or use the keypad below.",
  },
  openSettings: { hi: "सेटिंग खोलें", en: "Open settings" },
  writeHere: { hi: "बोला हुआ यहाँ लिखें", en: "Type what was spoken" },
  offlineVoice: {
    hi: "इंटरनेट आने पर बोलकर entry होगी",
    en: "Voice entry will work once internet returns",
  },
};

export function t(key: keyof typeof STRINGS, lang: Lang): string {
  return STRINGS[key]?.[lang] ?? key;
}
