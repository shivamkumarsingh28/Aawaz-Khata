import AsyncStorage from "@react-native-async-storage/async-storage";

import type { User } from "../api/schemas";

const USER_KEY = "aawazkhata.user";

export async function loadUser(): Promise<User | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export async function saveUser(user: User | null): Promise<void> {
  try {
    if (user == null) await AsyncStorage.removeItem(USER_KEY);
    else await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // best effort
  }
}
