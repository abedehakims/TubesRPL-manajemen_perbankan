import { Stack } from "expo-router"
import { StatusBar } from "expo-status-bar"

export default function TabLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#eef2f8" } }} />
    </>
  )
}
