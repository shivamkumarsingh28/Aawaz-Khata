export function getServerConfig() {
  const aiKeySet = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const sttUrlSet = Boolean(process.env.STT_API_URL?.trim());
  const sttKeySet = Boolean(process.env.STT_API_KEY?.trim());
  return {
    aiKeySet,
    sttConfigured: sttUrlSet,
    sttKeySet,
    parserMode: aiKeySet ? ("llm" as const) : ("rule-based" as const),
    speechMode: sttUrlSet ? ("stt-api" as const) : ("browser" as const),
    shopName: process.env.NEXT_PUBLIC_SHOP_NAME || "Aawaz Khata Kirana",
    databasePath: process.env.DATABASE_URL?.trim()
      ? "DATABASE_URL (Postgres requested)"
      : process.env.DATABASE_PATH || "/app/data/aawaz.db (local dev: ./data/aawaz.db)",
  };
}
