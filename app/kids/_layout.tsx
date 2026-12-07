import { Stack } from 'expo-router';

export default function KidsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="enroll" />
      <Stack.Screen name="payment-info" />
    </Stack>
  );
}
