import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { checkHealth, defaultBaseUrl, getBaseUrl, logout, setBaseUrl } from "../src/api/client";
import { BigButton, Card, COLORS } from "../src/components/ui";
import { useAuth, usePrefs } from "../src/store/providers";

export default function SettingsScreen() {
  const router = useRouter();
  const { user, logout: clearAuth } = useAuth();
  const { lang, setLang } = usePrefs();
  const [serverUrl, setServerUrlState] = useState("");
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    getBaseUrl().then(setServerUrlState).catch(() => setServerUrlState(defaultBaseUrl()));
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <Text style={styles.title}>सेटिंग</Text>
        <Card>
          <Text style={styles.label}>Server URL</Text>
          <TextInput
            testID="server-url"
            value={serverUrl}
            onChangeText={setServerUrlState}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={{ height: 8 }} />
          <BigButton
            testID="save-server-url"
            title="Save"
            onPress={() => setBaseUrl(serverUrl).then(() => setTestResult("Saved."))}
          />
          <View style={{ height: 8 }} />
          <BigButton
            testID="test-connection"
            title="Test connection"
            color={COLORS.green}
            onPress={async () => {
              try {
                const h = await checkHealth(serverUrl);
                setTestResult(`OK • version ${h.version}`);
              } catch (e) {
                setTestResult(e instanceof Error ? e.message : "Failed");
              }
            }}
          />
          {testResult && <Text testID="test-result" style={styles.line}>{testResult}</Text>}
          <Text style={styles.hint}>
            Emulator: http://10.0.2.2:3000 • Phone on Wi-Fi: http://{"<laptop-LAN-IP>"}:3000 • Prod: https://…
          </Text>
        </Card>
        <Card>
          <Text style={styles.label}>भाषा / Language</Text>
          <View style={styles.row}>
            <BigButton title="हिंदी" color={lang === "hi" ? COLORS.primary : COLORS.muted} onPress={() => setLang("hi")} />
            <BigButton title="English" color={lang === "en" ? COLORS.primary : COLORS.muted} onPress={() => setLang("en")} />
          </View>
          <Text style={styles.line}>User: {user?.name} ({user?.role})</Text>
          <View style={{ height: 8 }} />
          <BigButton
            title="Logout"
            color={COLORS.red}
            onPress={async () => {
              await logout();
              clearAuth();
              router.replace("/login");
            }}
          />
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: "800" },
  label: { fontSize: 18, fontWeight: "700" },
  line: { fontSize: 18, marginTop: 8 },
  hint: { fontSize: 16, color: COLORS.muted, marginTop: 8 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, fontSize: 18, padding: 12, backgroundColor: "#fff", marginTop: 4 },
  row: { flexDirection: "row", gap: 12, marginVertical: 8 },
});
