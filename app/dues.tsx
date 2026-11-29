import { useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fetchDues } from "../src/api/client";
import { Card, COLORS } from "../src/components/ui";
import { useAuth } from "../src/store/providers";

export default function DuesScreen() {
  const { token } = useAuth();
  const query = useQuery({ queryKey: ["dues"], queryFn: fetchDues, enabled: !!token });
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.body}>
        {(query.data?.dues ?? []).map((d) => (
          <Link key={d.customerId} href={{ pathname: "/ledger", params: { id: d.customerId } }} asChild>
            <Card>
              <Text style={styles.line}>
                {d.name} • ₹{d.balance}
                {d.promiseDate ? ` • वादा: ${d.promiseDate}` : ""}
              </Text>
            </Card>
          </Link>
        ))}
        {!query.data?.dues?.length && <Text style={styles.line}>Koi baki nahi 🎉</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16, gap: 12 },
  line: { fontSize: 20 },
});
