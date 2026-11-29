import { Stack } from "expo-router";

import { AppProviders } from "../src/store/providers";

export default function RootLayout() {
  return (
    <AppProviders>
      <Stack screenOptions={{ headerTitleStyle: { fontSize: 20 } }}>
      <Stack.Screen name="index" options={{ title: "आवाज़ खाता" }} />
      <Stack.Screen name="login" options={{ title: "Login" }} />
      <Stack.Screen name="customers" options={{ title: "ग्राहक" }} />
      <Stack.Screen name="ledger" options={{ title: "खाता" }} />
      <Stack.Screen name="dues" options={{ title: "बकाया" }} />
      <Stack.Screen name="summary" options={{ title: "आज का हिसाब" }} />
      <Stack.Screen name="stock" options={{ title: "स्टॉक" }} />
      <Stack.Screen name="settings" options={{ title: "सेटिंग" }} />
      <Stack.Screen name="about" options={{ title: "जानकारी" }} />
      </Stack>
    </AppProviders>
  );
}
