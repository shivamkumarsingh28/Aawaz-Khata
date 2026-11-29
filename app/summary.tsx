import { useQuery } from "@tanstack/react-query";
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fetchDailySummary } from "../src/api/client";
import { Card, COLORS } from "../src/components/ui";
import { useAuth } from "../src/store/providers";

export default function SummaryScreen() {
  const { token } = useAuth();
  const date = new Date().toISOString().slice(0, 10);
  const query = useQuery({
    queryKey: ["summary", date],
    queryFn: () => fetchDailySummary(date),
    enabled: !!token,
  });
  const s = query.data;
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.body}>
        <Card>
          <Text style={styles.title}>आज का हिसाब ({date})</Text>
          <Text style={styles.line}>उधार: ₹{s?.totalUdhaar ?? 0}</Text>
          <Text style={styles.line}>जमा: ₹{s?.totalJama ?? 0}</Text>
          <Text style={styles.line}>Cash: ₹{s?.cash ?? 0} • UPI: ₹{s?.upi ?? 0}</Text>
          {!!s?.spokenSummary && <Text style={styles.line}>{s.spokenSummary}</Text>}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: "800", marginBottom: 6 },
  line: { fontSize: 20, marginTop: 4 },
});
