import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

export const COLORS = {
  bg: "#FFFDF7",
  card: "#FFFFFF",
  ink: "#1F2937",
  muted: "#6B7280",
  primary: "#B45309",
  primaryDark: "#92400E",
  green: "#15803D",
  red: "#B91C1C",
  amber: "#B45309",
  border: "#F3E3C3",
};

export function ConnectionDot({ state }: { state: "online" | "degraded" | "offline" }) {
  const color = state === "online" ? COLORS.green : state === "degraded" ? COLORS.amber : COLORS.red;
  return <View style={[styles.dot, { backgroundColor: color }]} testID="connection-dot" />;
}

export function BigButton({
  title,
  onPress,
  color = COLORS.primary,
  testID,
}: {
  title: string;
  onPress: () => void;
  color?: string;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.bigButton,
        { backgroundColor: color, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Text style={styles.bigButtonText}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={styles.card}>
      {children}
    </View>
  );
}

export function TypeBadge({ type }: { type: "udhaar" | "jama" }) {
  return (
    <View
      testID="type-badge"
      style={[
        styles.badge,
        { backgroundColor: type === "udhaar" ? "#FDE68A" : "#BBF7D0" },
      ]}
    >
      <Text style={styles.badgeText}>{type === "udhaar" ? "उधार" : "जमा"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { width: 14, height: 14, borderRadius: 7 },
  bigButton: {
    minHeight: 56,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  bigButtonText: { color: "#fff", fontSize: 20, fontWeight: "700" },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  badge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 18, fontWeight: "700", color: COLORS.ink },
});
