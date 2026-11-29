import { useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  createEntry,
  fetchDailySummary,
  fetchDemoScript,
  fetchLastEntry,
  fetchLedger,
  newIdempotencyKey,
  parseVoice,
  reverseEntry,
  transcribeAudio,
} from "../src/api/client";
import { ApiError } from "../src/api/errors";
import type { LedgerEntry, ParseResponse } from "../src/api/schemas";
import { ConfirmCard, Disambiguation } from "../src/components/ConfirmCard";
import { BigButton, Card, COLORS, ConnectionDot } from "../src/components/ui";
import {
  enqueueEntry,
  loadOutbox,
  type OutboxItem,
} from "../src/offline/outbox";
import { t, useConnection } from "../src/store/appStore";
import { useAuth, usePrefs } from "../src/store/providers";
import { BUNDLED_DEMO_SCRIPT } from "../src/voice/demoScript";
import {
  initialVoiceContext,
  isLowQualityTranscript,
  voiceReducer,
} from "../src/voice/machine";
import { interpretYesNo, speakHindi, stopSpeaking } from "../src/voice/speak";
import { useVoiceListener } from "../src/voice/useVoiceListener";

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function HomeScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const { lang } = usePrefs();
  const { state: conn } = useConnection();
  const voice = useVoiceListener();

  const [ctx, dispatch] = useReducer(voiceReducer, initialVoiceContext);
  const [micDenied, setMicDenied] = useState(false);
  const [manualText, setManualText] = useState("");
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [undoVisible, setUndoVisible] = useState(false);
  const [demoRunning, setDemoRunning] = useState(false);
  const stateRef = useRef(ctx.state);
  stateRef.current = ctx.state;

  useEffect(() => {
    if (!token) router.replace("/login");
  }, [token, router]);

  useEffect(() => {
    loadOutbox().then(setOutbox).catch(() => {});
  }, []);

  const summaryQuery = useQuery({
    queryKey: ["summary", todayISO()],
    queryFn: () => fetchDailySummary(todayISO()),
    enabled: !!token,
  });

  const stale = summaryQuery.isStale || conn === "offline";

  const statusText = useMemo(() => {
    switch (ctx.state) {
      case "listening":
        return ctx.notice ?? t("listening", lang);
      case "parsing":
      case "transcribing":
        return "समझ रहे हैं…";
      case "confirming":
        return ctx.parse?.spokenReadback ?? "";
      case "saving":
        return "सेव हो रहा है…";
      case "speaking":
        return ctx.lastSaved?.spokenReply ?? ctx.infoMessage ?? "";
      case "error":
        return ctx.error === "keypad"
          ? t("offlineVoice", lang)
          : (ctx.error ?? "दिक्कत हुई");
      default:
        return "";
    }
  }, [ctx, lang]);

  async function speak(text: string | null | undefined) {
    if (!text) return;
    try {
      await speakHindi(text);
    } catch {
      // TTS is best-effort
    }
  }

  async function runParse(transcript: string, confidence: number) {
    dispatch({ type: "FINAL", transcript, confidence });
    dispatch({ type: "PARSE_STARTED" });
    try {
      const parse = await parseVoice({ transcript });
      dispatch({ type: "PARSE_DONE", parse });
      await handleParse(parse, transcript, confidence);
    } catch (e) {
      if (e instanceof ApiError && (e.code === "NETWORK" || e.code === "TIMEOUT")) {
        dispatch({ type: "INFO", message: t("serverUnreachable", lang) });
        dispatch({ type: "NEED_KEYPAD" });
        await speak(t("offlineVoice", lang));
      } else {
        dispatch({
          type: "PARSE_FAILED",
          error: e instanceof Error ? e.message : "parse failed",
        });
      }
    }
  }

  async function handleParse(parse: ParseResponse, transcript: string, confidence: number) {
    for (const w of parse.warnings) await speak(w.spoken);
    switch (parse.intent) {
      case "daily_summary": {
        try {
          const s = await fetchDailySummary(todayISO());
          dispatch({ type: "QUERY_RESULT", message: s.spokenSummary });
          await speak(s.spokenSummary);
        } catch {
          dispatch({ type: "ERROR", error: t("serverUnreachable", lang) });
        }
        return;
      }
      case "balance_query": {
        const m = parse.customerMatches[0];
        if (!m) {
          dispatch({ type: "NEED_KEYPAD" });
          return;
        }
        try {
          const ledger = await fetchLedger(m.id);
          const msg = `${ledger.customer.name} ka balance ${ledger.balance} rupaye.`;
          dispatch({ type: "QUERY_RESULT", message: msg });
          await speak(msg);
        } catch {
          dispatch({ type: "ERROR", error: t("serverUnreachable", lang) });
        }
        return;
      }
      case "undo": {
        try {
          const last = await fetchLastEntry();
          if (!last.entry) {
            dispatch({ type: "QUERY_RESULT", message: "Koi entry nahi mili." });
            return;
          }
          const r = await reverseEntry(last.entry.id);
          dispatch({ type: "QUERY_RESULT", message: r.spokenReply });
          await speak(r.spokenReply);
        } catch {
          dispatch({ type: "ERROR", error: t("serverUnreachable", lang) });
        }
        return;
      }
      case "stock_in": {
        dispatch({ type: "QUERY_RESULT", message: parse.spokenReadback });
        await speak(parse.spokenReadback);
        return;
      }
      case "unknown": {
        dispatch({ type: "LOW_CONFIDENCE" });
        await speak("आवाज़ साफ़ नहीं आई, फिर से बोलिए");
        return;
      }
      default: break;
    }

    if (parse.missing.length > 0) {
      await speak(parse.missing.includes("customer") ? "Kiska khata?" : "Kitne rupaye?");
      return;
    }
    if (parse.customerMatches.length > 1) {
      const names = parse.customerMatches
        .map((m) => `${m.name} ${m.hint ?? ""}`.trim())
        .join(" ya ");
      await speak(`Kaun sa ${names}?`);
      return;
    }
    // confirming
    await speak(parse.spokenReadback);
    if (parse.autoSaveEligible && parse.warnings.length === 0) {
      const cid = parse.customerMatches[0]?.id;
      const amt = parse.amount;
      if (cid && amt != null) {
        await saveEntry(cid, "udhaar" === parse.intent ? "udhaar" : "jama", amt, parse, transcript, confidence);
      }
    }
  }

  async function saveEntry(
    customerId: string,
    type: "udhaar" | "jama",
    amount: number,
    parse: ParseResponse,
    transcript: string,
    confidence: number,
  ) {
    dispatch({ type: "SAVE_STARTED" });
    const payload = {
      idempotencyKey: newIdempotencyKey(),
      customerId,
      type,
      amount,
      items: parse.items,
      transcript,
      confidence,
      clientCreatedAt: new Date().toISOString(),
    };
    try {
      const res = await createEntry(payload);
      try {
        await Haptics.notificationAsync(
          (await import("expo-haptics")).NotificationFeedbackType.Success,
        );
      } catch {
        // ignore
      }
      dispatch({ type: "SAVE_DONE", entryId: res.entry.id, balance: res.balance, spokenReply: res.spokenReply });
      setUndoVisible(true);
      setTimeout(() => {
        setUndoVisible(false);
        dispatch({ type: "UNDO_ELAPSED" });
      }, 5000);
      await speak(res.spokenReply);
    } catch (e) {
      if (e instanceof ApiError && (e.code === "NETWORK" || e.code === "TIMEOUT")) {
        const next = await enqueueEntry(payload);
        setOutbox(next);
        dispatch({ type: "INFO", message: "Offline queue me dala (sync pending)." });
        await speak("Internet nahi hai. Entry queue me dal di, judte hi save hogi.");
      } else {
        dispatch({ type: "SAVE_FAILED", error: e instanceof Error ? e.message : "save failed" });
      }
    }
  }

  async function onMicPress() {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      // ignore
    }
    setMicDenied(false);
    dispatch({ type: "START_LISTENING" });
    try {
      const { transcript, confidence } = await voice.listen({ locale: "hi-IN" });
      if (stateRef.current === "confirming" || stateRef.current === "disambiguating") {
        const yn = interpretYesNo(transcript);
        if (yn === "yes") {
          dispatch({ type: "CONFIRM" });
          const cid = ctx.selectedCustomerId ?? ctx.parse?.customerMatches[0]?.id;
          const amt = ctx.selectedAmount ?? ctx.parse?.amount;
          if (cid && amt != null && ctx.parse) {
            await saveEntry(cid, ctx.parse.intent === "jama" ? "jama" : "udhaar", amt, ctx.parse, transcript, confidence);
          }
          return;
        }
        if (yn === "no") {
          dispatch({ type: "ANSWER_NO" });
          await speak("Dobara bolein");
          return;
        }
      }
      if (isLowQualityTranscript(transcript, confidence, null) && transcript.trim().split(/\s+/).length < 2) {
        dispatch({ type: "FINAL", transcript, confidence });
        dispatch({ type: "LOW_CONFIDENCE" });
        await speak("आवाज़ साफ़ नहीं आई, फिर से बोलिए");
        return;
      }
      await runParse(transcript, confidence);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("mic-denied") || msg.includes("not-allowed")) {
        setMicDenied(true);
        dispatch({ type: "NEED_KEYPAD" });
      } else if (msg.includes("stt-unavailable") || msg.includes("service-not-allowed")) {
        await fallbackRecord();
      } else if (msg.includes("speech-timeout") || msg.includes("no-speech")) {
        dispatch({ type: "LOW_CONFIDENCE" });
        await speak("आवाज़ साफ़ नहीं आई, फिर से बोलिए");
      } else {
        dispatch({ type: "ERROR", error: msg || "Mic error" });
      }
    }
  }

  async function fallbackRecord() {
    dispatch({ type: "STT_UNAVAILABLE" });
    try {
      const { AudioRecorder, RecordingPresets } = await import("expo-audio");
      const rec = new AudioRecorder(RecordingPresets.HIGH_QUALITY);
      await rec.prepareToRecordAsync();
      rec.record();
      await new Promise((r) => setTimeout(r, 3000));
      await rec.stop();
      const uri = rec.uri;
      if (!uri) throw new Error("record failed");
      const tr = await transcribeAudio(uri);
      await runParse(tr.transcript, tr.confidence);
    } catch {
      dispatch({ type: "NEED_KEYPAD" });
    }
  }

  async function onUndo() {
    const id = ctx.lastSaved?.entryId;
    if (!id) return;
    try {
      const r = await reverseEntry(id);
      setUndoVisible(false);
      dispatch({ type: "UNDO_ELAPSED" });
      dispatch({ type: "QUERY_RESULT", message: r.spokenReply });
      await speak(r.spokenReply);
    } catch (e) {
      dispatch({ type: "ERROR", error: e instanceof Error ? e.message : "undo failed" });
    }
  }

  async function runDemo() {
    setDemoRunning(true);
    let utterances = BUNDLED_DEMO_SCRIPT;
    try {
      const remote = await fetchDemoScript();
      if (remote.utterances.length) utterances = remote.utterances;
    } catch {
      // bundled fallback
    }
    for (const u of utterances) {
      await runParse(u.transcript, 0.9);
      if (ctx.parse?.intent === "udhaar" || ctx.parse?.intent === "jama") {
        const cid = ctx.parse.customerMatches[0]?.id;
        let amt = ctx.parse.amount;
        if (ctx.parse.amountOptions && amt == null) {
          amt = ctx.parse.amountOptions[0] ?? null;
          if (amt != null) dispatch({ type: "SELECT_AMOUNT", amount: amt });
        }
        if (cid && amt != null) {
          await saveEntry(cid, ctx.parse.intent, amt, ctx.parse, u.transcript, 0.9);
        }
        if (u.note.toLowerCase().includes("undo") && ctx.lastSaved) {
          await onUndo();
        }
      }
      await new Promise((r) => setTimeout(r, 800));
    }
    setDemoRunning(false);
  }

  if (!token) return null;

  const showKeypad = ctx.needsKeypad || ctx.state === "error";

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.topRow}>
          <ConnectionDot state={conn} />
          <Text style={styles.title}>{user?.role === "helper" ? "Helper" : "मालिक"} • {user?.name}</Text>
          {stale && <Text style={styles.stale}>{t("staleData", lang)}</Text>}
        </View>
        {conn === "offline" && (
          <Card testID="offline-banner">
            <Text style={styles.banner}>{t("serverUnreachable", lang)}</Text>
          </Card>
        )}
        <Card>
          <Text style={styles.section}>आज का हिसाब</Text>
          {summaryQuery.isLoading ? (
            <ActivityIndicator />
          ) : (
            <Text style={styles.nums}>
              उधार ₹{summaryQuery.data?.totalUdhaar ?? 0} • जमा ₹{summaryQuery.data?.totalJama ?? 0}
            </Text>
          )}
          {outbox.length > 0 && (
            <Text testID="outbox-badge" style={styles.outbox}>
              {outbox.length} {t("syncPending", lang)}
            </Text>
          )}
        </Card>

        <View style={styles.chips}>
          {(["Suresh ka baki?", "Aaj ka hisaab", "Pichli entry hatao"] as const).map((c) => (
            <Pressable
              key={c}
              style={styles.chip}
              onPress={() => runParse(c, 0.9)}
              accessibilityRole="button"
            >
              <Text style={styles.chipText}>{c}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          testID="mic-button"
          onPress={onMicPress}
          accessibilityRole="button"
          accessibilityLabel="Mic dabakar bolein"
          style={styles.mic}
        >
          <Text style={styles.micText}>🎤</Text>
        </Pressable>
        {!!statusText && (
          <Text testID="status-text" style={styles.status}>
            {statusText}
          </Text>
        )}
        {voice.interim ? <Text style={styles.interim}>{voice.interim}</Text> : null}

        {micDenied && (
          <Card testID="mic-denied">
            <Text style={styles.banner}>{t("micDenied", lang)}</Text>
            <BigButton title={t("openSettings", lang)} onPress={() => router.push("/settings")} />
          </Card>
        )}

        {ctx.state === "disambiguating" && ctx.parse && (
          <Disambiguation
            name={ctx.parse.customerMatches[0]?.name ?? ""}
            matches={ctx.parse.customerMatches}
            onPick={(id) => dispatch({ type: "SELECT_CUSTOMER", customerId: id })}
          />
        )}

        {ctx.state === "confirming" && ctx.parse && (
          <View>
            <ConfirmCard
              parse={ctx.parse}
              customerName={
                ctx.parse.customerMatches.find((m) => m.id === ctx.selectedCustomerId)?.name ??
                ctx.parse.customerMatches[0]?.name ??
                ctx.parse.newCustomerName ??
                "?"
              }
              amount={ctx.selectedAmount ?? ctx.parse.amount}
            />
            {ctx.parse.amountOptions && (ctx.selectedAmount ?? ctx.parse.amount) == null && (
              <View style={styles.row}>
                {ctx.parse.amountOptions.map((a) => (
                  <BigButton key={a} title={String(a)} onPress={() => dispatch({ type: "SELECT_AMOUNT", amount: a })} />
                ))}
              </View>
            )}
            <View style={styles.row}>
              <BigButton testID="confirm-yes" title={t("yes", lang)} onPress={() => dispatch({ type: "CONFIRM" })} color={COLORS.green} />
              <BigButton testID="confirm-no" title={t("no", lang)} onPress={() => dispatch({ type: "ANSWER_NO" })} color={COLORS.red} />
            </View>
          </View>
        )}

        {showKeypad && (
          <Card testID="keypad">
            <Text style={styles.section}>{t("writeHere", lang)}</Text>
            <TextInput
              testID="manual-input"
              value={manualText}
              onChangeText={setManualText}
              placeholder={t("writeHere", lang)}
              style={styles.input}
              multiline
            />
            <BigButton title={t("save", lang)} onPress={() => manualText.trim() && runParse(manualText.trim(), 1)} />
            <View style={{ height: 8 }} />
            <BigButton title={t("cancel", lang)} color={COLORS.muted} onPress={() => { stopSpeaking(); dispatch({ type: "CANCEL" }); }} />
          </Card>
        )}

        {undoVisible && (
          <BigButton testID="undo-bar" title={`${t("undo", lang)} (5s)`} onPress={onUndo} color={COLORS.amber} />
        )}

        <View style={styles.nav}>
          <Link href="/customers">ग्राहक</Link>
          <Link href="/dues">बकाया</Link>
          <Link href="/summary">हिसाब</Link>
          <Link href="/stock">स्टॉक</Link>
          <Link href="/settings">सेटिंग</Link>
          <Link href="/about">जानकारी</Link>
        </View>

        <BigButton
          testID="demo-button"
          title={demoRunning ? "Demo chal raha…" : "▶ Demo"}
          onPress={runDemo}
          color={COLORS.primaryDark}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16, gap: 12 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 18, fontWeight: "600" },
  stale: { fontSize: 16, color: COLORS.amber, fontWeight: "700" },
  banner: { fontSize: 18, fontWeight: "600" },
  section: { fontSize: 20, fontWeight: "700", marginBottom: 4 },
  nums: { fontSize: 20 },
  outbox: { fontSize: 18, color: COLORS.amber, fontWeight: "700", marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: "#fff" },
  chipText: { fontSize: 18 },
  mic: { alignSelf: "center", width: 120, height: 120, borderRadius: 60, backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center", marginVertical: 8 },
  micText: { fontSize: 52 },
  status: { fontSize: 20, textAlign: "center", fontWeight: "600" },
  interim: { fontSize: 18, textAlign: "center", color: COLORS.muted },
  row: { flexDirection: "row", gap: 12, marginTop: 12 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, fontSize: 20, padding: 12, minHeight: 88, backgroundColor: "#fff", textAlignVertical: "top" },
  nav: { flexDirection: "row", flexWrap: "wrap", gap: 16, justifyContent: "center", paddingVertical: 8 },
});
