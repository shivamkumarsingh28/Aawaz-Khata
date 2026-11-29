import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { checkHealth, getBaseUrl, login } from "../src/api/client";
import { ApiError } from "../src/api/errors";
import { BigButton, Card, COLORS } from "../src/components/ui";
import { useAuth } from "../src/store/providers";

export default function LoginScreen() {
  const router = useRouter();
  const { login: setAuth } = useAuth();
  const [shopCode, setShopCode] = useState("demo");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onLogin() {
    setBusy(true);
    setError(null);
    try {
      const base = await getBaseUrl();
      await checkHealth(base);
      const res = await login(shopCode.trim(), pin.trim());
      setAuth(res.token, res.user);
      router.replace("/");
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : "Login fail",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <Text style={styles.title}>आवाज़ खाता</Text>
        <Text style={styles.sub}>Shop code + PIN se login karein</Text>
        <Card>
          <Text style={styles.label}>Shop code</Text>
          <TextInput
            testID="shop-code"
            value={shopCode}
            onChangeText={setShopCode}
            style={styles.input}
            autoCapitalize="none"
          />
          <Text style={styles.label}>PIN</Text>
          <TextInput
            testID="pin"
            value={pin}
            onChangeText={setPin}
            style={styles.input}
            secureTextEntry
            keyboardType="number-pad"
          />
          {error && (
            <Text testID="login-error" style={styles.error}>
              {error}
            </Text>
          )}
          <BigButton
            testID="login-button"
            title={busy ? "रुकें…" : "Login"}
            onPress={onLogin}
          />
          <Text style={styles.hint}>Demo: shop `demo`, owner PIN `1234`, helper PIN `0000`</Text>
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 20, gap: 12 },
  title: { fontSize: 32, fontWeight: "800" },
  sub: { fontSize: 18, color: COLORS.muted },
  label: { fontSize: 18, fontWeight: "600", marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    fontSize: 22,
    padding: 12,
    backgroundColor: "#fff",
    marginTop: 4,
  },
  error: { fontSize: 18, color: COLORS.red, marginVertical: 8 },
  hint: { fontSize: 16, color: COLORS.muted, marginTop: 8 },
});
