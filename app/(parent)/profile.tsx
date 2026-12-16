import {
  View, Text, StyleSheet, SafeAreaView, TouchableOpacity, Alert, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { Colors, Shadow } from '../../lib/theme';
import { PARENT_TAB_BAR_SPACE } from '../../components/ParentTabBar';

const TERRA = Colors.primary;
const DARK = Colors.foreground;
const GRAY = Colors.mutedFg;
const BG = Colors.background;
const CARD = Colors.card;
const BORDER = Colors.border;
const LIGHT = Colors.primaryLight;

function MenuItem({
  icon, label, destructive, onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.menuItem} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.menuIcon, destructive && styles.menuIconDestructive]}>
        <Ionicons name={icon} size={18} color={destructive ? Colors.destructive : TERRA} />
      </View>
      <Text style={[styles.menuLabel, destructive && styles.menuLabelDestructive]}>{label}</Text>
      {!destructive && <Ionicons name="chevron-forward" size={16} color={GRAY} />}
    </TouchableOpacity>
  );
}

export default function ParentProfile() {
  async function handleSignOut() {
    Alert.alert('로그아웃', '학부모 계정에서 로그아웃할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '로그아웃', style: 'destructive',
        onPress: () => supabase.auth.signOut(),
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>마이</Text>
      </View>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: PARENT_TAB_BAR_SPACE + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* 학부모 모드 안내 */}
        <View style={styles.infoCard}>
          <View style={styles.infoIconWrap}>
            <Ionicons name="people-outline" size={24} color={TERRA} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>학부모 모드로 로그인 중</Text>
            <Text style={styles.infoDesc}>자녀의 레슨 현황을 확인하고 있어요</Text>
          </View>
        </View>

        {/* 메뉴 */}
        <Text style={styles.sectionLabel}>설정</Text>
        <View style={styles.card}>
          <MenuItem
            icon="notifications-outline"
            label="알림 설정"
            onPress={() => {}}
          />
          <View style={styles.divider} />
          <MenuItem
            icon="shield-checkmark-outline"
            label="개인정보 처리방침"
            onPress={() => {}}
          />
          <View style={styles.divider} />
          <MenuItem
            icon="document-text-outline"
            label="이용약관"
            onPress={() => {}}
          />
        </View>

        <Text style={styles.sectionLabel}>계정</Text>
        <View style={styles.card}>
          <MenuItem
            icon="log-out-outline"
            label="로그아웃"
            destructive
            onPress={handleSignOut}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: {
    paddingHorizontal: 20, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: DARK },
  scroll: { paddingHorizontal: 16, paddingTop: 20 },
  sectionLabel: {
    fontSize: 12, fontWeight: '700', color: GRAY,
    letterSpacing: 0.6, marginBottom: 10, marginTop: 20, marginLeft: 2,
  },

  infoCard: {
    backgroundColor: LIGHT, borderRadius: 16, padding: 16,
    flexDirection: 'row', alignItems: 'center', gap: 14,
  },
  infoIconWrap: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    ...Shadow.sm,
  },
  infoTitle: { fontSize: 15, fontWeight: '700', color: DARK, marginBottom: 2 },
  infoDesc: { fontSize: 13, color: GRAY },

  card: {
    backgroundColor: CARD, borderRadius: 16, overflow: 'hidden',
    ...Shadow.sm,
  },
  menuItem: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14, paddingHorizontal: 16,
  },
  menuIcon: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center',
  },
  menuIconDestructive: { backgroundColor: Colors.destructiveLight },
  menuLabel: { flex: 1, fontSize: 15, fontWeight: '500', color: DARK },
  menuLabelDestructive: { color: Colors.destructive },
  divider: { height: 1, backgroundColor: BORDER, marginLeft: 60 },
});
