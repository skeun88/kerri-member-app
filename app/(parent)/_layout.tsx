import { Tabs } from 'expo-router';
import ParentTabBar from '../../components/ParentTabBar';

export default function ParentLayout() {
  return (
    <Tabs
      tabBar={(props) => <ParentTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="schedule" />
      <Tabs.Screen name="growth" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
