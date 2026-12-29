import { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, TouchableOpacity, Alert, ScrollView, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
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

interface ChildSummary {
  id: string;
  name: string;
  level: string | null;
  remaining_credits: number;
  total_credits: number;
}

function MenuItem({
  icon, label, detail, destructive, onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  detail?: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.menuItem} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.menuIcon, destructive && styles.menuIconDestructive]}>
        <Ionicons name={icon} size={18} color={destructive ? Colors.destructive : TERRA} />
      </View>
      <Text style={[styles.menuLabel, destructive && styles.menuLabelDestructive]}>{label}</Text>
      {detail ? <Text style={styles.menuDetail}>{detail}</Text> : null}
      {!destructive && <Ionicons name="chevron-forward" size={16} color={GRAY} />}
    </TouchableOpacity>
  );
}

function levelLabel(level: string | null) {
  if (!level) return '';
  const map: Record<string, string> = {
    beginner: '초급', intermediate: '중급', advanced: '고급',
    '초급': '초급', '중급': '중급', '고급': '고급', '입문': '입문', '선수': '선수',
  };
  return map[level] ?? level;
}

export default function ParentProfile() {
  const [children, setChildren] = useState<ChildSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      // Load all children linked to this parent
      const { data: profiles } = await supabase
        .from('parent_profiles')
        .select('member_id')
        .eq('user_id', session.user.id);

      const memberIds = (profiles ?? []).map(p => p.member_id).filter(Boolean) as string[];
      if (memberIds.length === 0) { setLoading(false); return; }

      const { data: memberRows } = await supabase
        .from('members')
        .select('id, name, level, remaining_credits, total_credits')
        .in('id', memberIds);

      setChildren((memberRows ?? []) as ChildSummary[]);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function handleSignOut() {
    Alert.alert('로그아웃', '학부모 계정에서 로그아웃할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '로그아웃', style: 'destructive',
        onPress: () => supabase.auth.signOut(),
      },
    ]);
  }

  function handleAddChild() {
    Alert.alert(
      '자녀 추가',
      '코치님께 추가 초대 코드를 받아서 로그인 화면에서 입력해 주세요.',
      [{ text: '확인' }]
    );
  }

  function handlePaymentHistory() {
    Alert.alert('결제 내역', '결제 내역은 담당 코치님께 문의해 주세요.', [{ text: '확인' }]);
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

        {/* 자녀 관리 */}
        <Text style={styles.sectionLabel}>자녀 관리</Text>
        <View style={styles.card}>
          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={TERRA} size="small" />
            </View>
          ) : children.length > 0 ? (
            children.map((child, idx) => (
              <View key={child.id}>
                <View style={styles.childRow}>
                  <View style={styles.childAvatarCircle}>
                    <Text style={styles.childAvatarText}>{child.name.charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.childName}>{child.name}</Text>
                    {child.level ? (
                      <Text style={styles.childLevel}>{levelLabel(child.level)}</Text>
                    ) : null}
                  </View>
                  <View style={styles.creditBadge}>
                    <Text style={styles.creditBadgeText}>{child.remaining_credits ?? 0}회</Text>
                    <Text style={styles.creditBadgeLabel}>잔여</Text>
                  </View>
                </View>
                {idx < children.length - 1 && <View style={styles.divider} />}
              </View>
            ))
          ) : null}
          {children.length > 0 && <View style={styles.divider} />}
          <MenuItem
            icon="person-add-outline"
            label="자녀 추가 및 관리"
            onPress={handleAddChild}
          />
        </View>

        {/* 수강 현황 */}
        <Text style={styles.sectionLabel}>수강 현황</Text>
        <View style={styles.card}>
          <MenuItem
            icon="card-outline"
            label="결제 내역"
            onPress={handlePaymentHistory}
          />
        </View>

        {/* 설정 */}
        <Text style={styles.sectionLabel}>설정</Text>
        <View style={styles.card}>
          <MenuItem
            icon="notifications-outline"
            label="알림 설정"
            onPress={() => Alert.alert('알림 설정', '준비 중인 기능이에요.', [{ text: '확인' }])}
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

        {/* 계정 */}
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
  menuDetail: { fontSize: 13, color: GRAY, marginRight: 4 },
  divider: { height: 1, backgroundColor: BORDER, marginLeft: 60 },

  loadingRow: { paddingVertical: 16, alignItems: 'center' },

  childRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 16,
  },
  childAvatarCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center',
  },
  childAvatarText: { fontSize: 16, fontWeight: '700', color: TERRA },
  childName: { fontSize: 15, fontWeight: '600', color: DARK },
  childLevel: { fontSize: 12, color: GRAY, marginTop: 2 },
  creditBadge: {
    alignItems: 'center', backgroundColor: LIGHT, borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 6,
  },
  creditBadgeText: { fontSize: 15, fontWeight: '800', color: TERRA },
  creditBadgeLabel: { fontSize: 10, color: TERRA },
});
