// A limited read-only UI test on DEV, without the app's AUTOMATIC writes: EXPO_PUBLIC_READ_ONLY_UI_TEST=1 in a
// developer's environment, honoured only in a development build (__DEV__). A release build ignores it, so it can't
// ship on. Only the exact value "1" turns it on ("true", "0", "" don't).
//
// It skips what the app writes on its own at startup, session restore, foreground resume and screen open:
//   - the first time-zone registration (set_my_time_zone)          features/time-zone/auto-register.ts
//   - spending streak freezes (use_streak_freezes)                 features/learning/streak-freezes.ts
//   - storing this device's push token (register_push_token)       features/notifications/push.ts (automatic only)
//   - settling my stale duels (duels_list, duel_state → duel_settle) features/duels/duels-api.ts
//   - bringing today's new words into review (introduce_new_words) features/review/review-api.ts
// Each returns the honest "didn't happen" value (null / failure / the device permission), never a fake success.
//
// It is NOT a read-only app and NOT a security boundary: anything the learner does (answer a review, confirm a time
// zone, send a friend request, play a duel...) still writes, and the database's rules apply as always. Supabase Auth
// is untouched: an expired stored session is still refreshed on launch (lib/supabase.ts, autoRefreshToken).
export function readOnlyUiTest(dev: boolean, value: string | undefined): boolean {
  return dev && value === "1";
}
declare const __DEV__: boolean | undefined;
const isDev = typeof __DEV__ !== "undefined" && __DEV__ === true;
// Read once when the module loads (Expo inlines EXPO_PUBLIC_* at bundle time), before any effect can run.
export const READ_ONLY_UI_TEST = readOnlyUiTest(isDev, process.env.EXPO_PUBLIC_READ_ONLY_UI_TEST);

// The one gate every automatic write goes through: in isolation it returns `skipped` without calling `write`.
export function unlessReadOnly<T>(isolated: boolean, skipped: T, write: () => Promise<T>): Promise<T> {
  return isolated ? Promise.resolve(skipped) : write();
}
