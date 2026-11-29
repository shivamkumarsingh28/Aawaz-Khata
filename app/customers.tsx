import { useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fetchCustomers } from "../src/api/client";
import { Card, COLORS } from "../src/components/ui";
import { useAuth } from "../src/store/providers";

export default function CustomersScreen() {
  const { token } = useAuth();
  const [q, setQ] = useState("");
  const query = useQuery({
    queryKey: ["customers", q],
    queryFn: () => fetchCustomers(q),
    enabled: !!token,
  });

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <TextInput
          testID="customer-search"
          value={q}
          onChangeText={setQ}
          placeholder="खोजें…"
          style={styles.input}
        />
        <FlatList
          data={query.data?.customers ?? []}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => (
            <Link href={{ pathname: "/ledger", params: { id: item.id } }} asChild>
              <Card>
                <Text style={styles.name}>
                  {item.name}
                  {item.hint ? ` (${item.hint})` : ""}
                </Text>
                <Text style={styles.bal}>₹{item.balance}</Text>
              </Card>
            </Link>
          )}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16, gap: 12, flex: 1 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    fontSize: 20,
    padding: 12,
    backgroundColor: "#fff",
  },
  name: { fontSize: 20, fontWeight: "700" },
  bal: { fontSize: 20, marginTop: 4 },
});
