import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, Alert } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { supabase } from '../../lib/supabase';

function CrosshairLogo() {
  return (
    <Svg width={72} height={72} viewBox="0 0 120 120">
      <Circle cx={60} cy={60} r={60} fill="#F8EEE9" />
      <Line x1={18} y1={60} x2={102} y2={60} stroke="#C0755A" strokeWidth={2.5} />
      <Line x1={60} y1={18} x2={60} y2={102} stroke="#C0755A" strokeWidth={2.5} />
      <Circle cx={60} cy={60} r={10} fill="#C0755A" />
      <Path d="M28 40 L28 28 L40 28" stroke="#C0755A" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M80 28 L92 28 L92 40" stroke="#C0755A" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M28 80 L28 92 L40 92" stroke="#C0755A" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M80 92 L92 92 L92 80" stroke="#C0755A" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export default function ParentHome() {
  async function handleSignOut() {
    Alert.alert('로그아웃', '학부모 계정에서 로그아웃할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '로그아웃', style: 'destructive',
        onPress: async () => {
          await supabase.auth.signOut();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.appName}>KERRI</Text>
        <TouchableOpacity onPress={handleSignOut} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>로그아웃</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        <CrosshairLogo />
        <Text style={styles.title}>학부모 홈</Text>
        <Text style={styles.subtitle}>
          학부모 전용 화면을 준비하고 있어요.{'\n'}
          자녀의 레슨 현황을 곧 확인하실 수 있습니다.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F7F5' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
  },
  appName: { fontSize: 14, fontWeight: '700', color: '#C0755A', letterSpacing: 3 },
  logoutBtn: { paddingVertical: 6, paddingHorizontal: 10 },
  logoutText: { fontSize: 13, color: '#667085', fontWeight: '600' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  title: { fontSize: 22, fontWeight: '800', color: '#20242C', marginTop: 20, marginBottom: 12 },
  subtitle: { fontSize: 15, color: '#667085', textAlign: 'center', lineHeight: 22 },
});
