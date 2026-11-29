import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const profile = process.env.EAS_BUILD_PROFILE ?? "development";
  return {
    ...config,
    name: "Aawaz Khata",
    slug: "aawaz-khata",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    scheme: "aawazkhata",
    userInterfaceStyle: "light",
    assetBundlePatterns: ["**/*"],
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.aawazkhata.app",
      infoPlist: {
        NSMicrophoneUsageDescription:
          "Bolee hui entry ke liye microphone chahiye. (Microphone is needed for voice entries.)",
        NSSpeechRecognitionUsageDescription:
          "Boli ko samajhne ke liye speech recognition chahiye. (Speech recognition is needed to understand voice.)",
      },
    },
    android: {
      package: "com.aawazkhata.app",
      adaptiveIcon: {
        backgroundColor: "#E6F4FE",
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      predictiveBackGestureEnabled: false,
      permissions: ["RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS"],
    },
    web: { favicon: "./assets/favicon.png" },
    plugins: [
      "expo-router",
      "expo-secure-store",
      "expo-speech-recognition",
      "expo-audio",
      [
        "expo-splash-screen",
        {
          image: "./assets/splash-icon.png",
          imageWidth: 200,
          resizeMode: "contain",
          backgroundColor: "#ffffff",
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            // Cleartext HTTP only for local dev/preview builds (mock server
            // over http://10.0.2.2:3000 or LAN IP). Production requires HTTPS.
            usesCleartextTraffic: profile !== "production",
          },
        },
      ],
    ],
    experiments: { typedRoutes: true },
  };
};
