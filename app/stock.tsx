import { useQuery } from "@tanstack/react-query";
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fetchStock } from "../src/api/client";
import { Card, COLORS } from "../src/components/ui";
import { useAuth } from "../src/store/providers";

export default function StockScreen() {
  const { token } = useAuth();
  const query = useQuery({ queryKey: ["stock"], queryFn: fetchStock, enabled: !!token });
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.body}>
        {(query.data?.items ?? []).map((it) => (
          <Card key={it.id}>
            <Text style={styles.line}>
              {it.name} • {it.qty} {it.unit}
              {it.low ? " • ⚠ कम स्टॉक" : ""}
            </Text>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16, gap: 12 },
  line: { fontSize: 20 },
});
