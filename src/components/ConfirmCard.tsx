import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ParseResponse } from "../api/schemas";
import { Card, TypeBadge } from "./ui";

export function ConfirmCard({
  parse,
  customerName,
  amount,
}: {
  parse: ParseResponse;
  customerName: string;
  amount: number | null;
}) {
  const type = parse.intent === "jama" ? "jama" : "udhaar";
  return (
    <Card testID="confirm-card">
      <View style={styles.row}>
        <Text style={styles.name}>{customerName}</Text>
        <TypeBadge type={type} />
      </View>
      {parse.items.map((it, i) => (
        <Text key={i} style={styles.line}>
          {it.name} — {it.qty} {it.unit}
        </Text>
      ))}
      <Text style={styles.amount}>
        {amount != null ? `₹${amount}` : "रकम तय नहीं"}
      </Text>
      {parse.warnings.map((w, i) => (
        <View key={i} testID="warning" style={styles.warning}>
          <Text style={styles.warningText}>⚠ {w.message}</Text>
        </View>
      ))}
      {parse.requiresApproval && (
        <View testID="approval-badge" style={styles.approval}>
          <Text style={styles.approvalText}>Owner approval pending हो सकता है</Text>
        </View>
      )}
    </Card>
  );
}

export function Disambiguation({
  name,
  matches,
  onPick,
}: {
  name: string;
  matches: { id: string; name: string; hint?: string | null }[];
  onPick: (id: string) => void;
}) {
  return (
    <Card testID="disambiguation">
      <Text style={styles.name}>Kaun sa {name}?</Text>
      {matches.map((m) => (
        <View key={m.id} style={styles.optRow}>
          <Text
            testID={`option-${m.id}`}
            style={styles.opt}
            onPress={() => onPick(m.id)}
          >
            {m.name} — {m.hint ?? "—"}
          </Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  name: { fontSize: 22, fontWeight: "700" },
  line: { fontSize: 18, marginTop: 6 },
  amount: { fontSize: 28, fontWeight: "800", marginTop: 10 },
  warning: {
    marginTop: 8,
    backgroundColor: "#FEF3C7",
    borderRadius: 8,
    padding: 8,
  },
  warningText: { fontSize: 18 },
  approval: { marginTop: 8, backgroundColor: "#FCE7F3", borderRadius: 8, padding: 8 },
  approvalText: { fontSize: 18, fontWeight: "600" },
  optRow: { marginTop: 10 },
  opt: { fontSize: 20, paddingVertical: 12, color: "#1D4ED8" },
});
