import { useQuery } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fetchLedger, fetchReminder, patchCustomer } from "../src/api/client";
import { BigButton, Card, COLORS } from "../src/components/ui";
import { useAuth } from "../src/store/providers";

export default function LedgerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const [reminder, setReminder] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["ledger", id],
    queryFn: () => fetchLedger(String(id)),
    enabled: !!token && !!id,
  });

  const c = query.data?.customer;
  const limit = c?.creditLimit ?? 0;
  const bal = query.data?.balance ?? 0;
  const ratio = limit > 0 ? Math.min(1, bal / limit) : 0;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>
          {c?.name}
          {c?.hint ? ` (${c.hint})` : ""} • ₹{bal}
        </Text>
        {limit > 0 && (
          <Card>
            <Text style={styles.line}>Credit limit ₹{limit}</Text>
            <View style={styles.bar}>
              <View style={[styles.fill, { flex: ratio }]} />
              <View style={{ flex: Math.max(0, 1 - ratio) }} />
            </View>
          </Card>
        )}
        {(query.data?.entries ?? []).map((e) => (
          <Card key={e.id}>
            <Text style={styles.line}>
              {e.type === "udhaar" ? "उधार" : "जमा"} ₹{e.amount} • {e.status}
            </Text>
            <Text style={styles.sub}>{new Date(e.createdAt).toLocaleString()}</Text>
          </Card>
        ))}
        <BigButton
          title="रिमाइंडर + UPI लिंक भेजो"
          onPress={async () => {
            if (!id) return;
            const r = await fetchReminder(String(id));
            setReminder(r.text);
            await Linking.openURL(r.whatsappUrl);
          }}
        />
        {reminder && <Card><Text style={styles.line}>{reminder}</Text></Card>}
        <BigButton
          title="Promise date: kal"
          color={COLORS.muted}
          onPress={() => {
            if (!id) return;
            const d = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
            patchCustomer(String(id), { promiseDate: d }).then(() => query.refetch());
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: "800" },
  line: { fontSize: 20 },
  sub: { fontSize: 16, color: COLORS.muted },
  bar: { flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: "#eee", marginTop: 8 },
  fill: { backgroundColor: COLORS.amber },
});
