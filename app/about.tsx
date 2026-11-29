import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Card, COLORS } from "../src/components/ui";

export default function AboutScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.body}>
        <Card>
          <Text style={styles.title}>आवाज़ खाता क्यों?</Text>
          <Text style={styles.line}>
            छोटी दुकान पर उधार लिखना रोज़ का काम है, पर रजिस्टर संभालना मुश्किल है —
            हिसाब भूल जाता है, पैसे अटक जाते हैं। यह app बोलकर entry करता है: mic
            दबाओ, बोलो, suno, pakka karo — bas.
          </Text>
          <Text style={styles.line}>
            Impact: हर entry 10 second में, कोई लिखना नहीं, कोई भूल नहीं। बकाया
            समय पर वसूल, दुकान का पैसा सुरक्षित।
          </Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: 16 },
  title: { fontSize: 22, fontWeight: "800", marginBottom: 8 },
  line: { fontSize: 19, marginTop: 8, lineHeight: 28 },
});
