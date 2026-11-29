"use client";
import Link from "next/link";

export default function LoginPage() {
  return (
    <main className="max-w-md mx-auto p-6">
      <h1 className="text-3xl font-bold text-amber-800">🗣️ Aawaz Khata — Login</h1>
      <p className="mt-3">
        Demo mode is on: you are signed in as the seeded demo shop owner (Aawaz Khata Kirana),
        so the home screen opens immediately with no password and no secret keys.
      </p>
      <p className="mt-2">Real authentication is not part of this hackathon build and no feature was removed — this page stays reachable for when auth is added.</p>
      <Link className="inline-block mt-4 bg-amber-700 text-white px-5 py-2 rounded-full" href="/">
        Continue as demo owner →
      </Link>
    </main>
  );
}
