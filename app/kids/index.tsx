import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  SafeAreaView, ActivityIndicator, RefreshControl,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

const BG = '#F7F7F5';
const CARD = '#FFFFFF';
const TERRA = '#C0755A';
const TEXT = '#20242C';
const MUTED = '#667085';
const DIVIDER = '#E8EBEF';
const PEACH = '#F4E5DC';

const DOW_KR = ['일', '월', '화', '수', '목', '금', '토'];

interface KidsClass {
  id: string;
  name: string;
  schedule_days: number[] | null;
  start_time: string | null;
  duration_minutes: number;
  location: string | null;
  instructor_name: string | null;
  max_members: number | null;
  monthly_fee: number | null;
}

function formatSchedule(days: number[] | null, time: string | null, duration: number): string {
  if (!days || days.length === 0) return '일정 미정';
  const dayStr = days.map(d => DOW_KR[d] + '요일').join(', ');
  if (!time) return `매주 ${dayStr}`;
  const [h, m] = time.split(':').map(Number);
  const ap = h < 12 ? '오전' : '오후';
  const hh = h > 12 ? h - 12 : h === 0 ? 12 : h;
  const timeStr = `${ap} ${hh}:${String(m).padStart(2, '0')}`;
  return `매주 ${dayStr} ${timeStr} (${duration}분)`;
}

export default function KidsClassListScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { source } = useLocalSearchParams<{ source?: string }>();
  const [classes, setClasses] = useState<KidsClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadClasses() {
    const { data, error } = await supabase
      .from('kids_classes')
      .select('id, name, schedule_days, start_time, duration_minutes, location, instructor_name, max_members, monthly_fee')
      .eq('is_active', true)
      .order('start_time');
    if (!error && data) setClasses(data);
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { loadClasses(); }, []);

  function handleEnroll(classId: string) {
    router.push({ pathname: '/kids/enroll', params: { classId, source: source ?? 'direct' } });
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingCenter}>
          <ActivityIndicator color={TERRA} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadClasses(); }} tintColor={TERRA} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="chevron-back" size={24} color={TEXT} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>KERRI 키즈 수업</Text>
          <View style={{ width: 24 }} />
        </View>

        {/* Hero */}
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>목동 어린이 테니스 🎾</Text>
          <Text style={styles.heroSub}>
            소수정예 8명 · 셔틀 운영 · 주 2회{'\n'}실내 테니스장 그룹 레슨
          </Text>
        </View>

        {/* Class list */}
        <Text style={styles.sectionTitle}>신청 가능한 반</Text>

        {classes.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="calendar-outline" size={32} color={MUTED} />
            <Text style={styles.emptyText}>현재 모집 중인 반이 없어요</Text>
            <Text style={styles.emptySub}>곧 새 반이 열릴 예정이에요!</Text>
          </View>
        ) : (
          classes.map(c => (
            <View key={c.id} style={styles.classCard}>
              <View style={styles.classCardTop}>
                <View style={styles.classNameRow}>
                  <Text style={styles.className}>{c.name}</Text>
                  <View style={styles.openBadge}>
                    <Text style={styles.openBadgeText}>모집 중</Text>
                  </View>
                </View>
                <View style={styles.classInfoRow}>
                  <Ionicons name="time-outline" size={14} color={MUTED} />
                  <Text style={styles.classInfoText}>
                    {formatSchedule(c.schedule_days, c.start_time, c.duration_minutes)}
                  </Text>
                </View>
                {c.location && (
                  <View style={styles.classInfoRow}>
                    <Ionicons name="location-outline" size={14} color={MUTED} />
                    <Text style={styles.classInfoText}>{c.location}</Text>
                  </View>
                )}
                {c.instructor_name && (
                  <View style={styles.classInfoRow}>
                    <Ionicons name="person-outline" size={14} color={MUTED} />
                    <Text style={styles.classInfoText}>{c.instructor_name} 강사</Text>
                  </View>
                )}
              </View>

              <View style={styles.classCardBottom}>
                <View>
                  <Text style={styles.feeLabel}>월 수강료</Text>
                  <Text style={styles.feeValue}>
                    {(c.monthly_fee ?? 170000).toLocaleString()}원
                  </Text>
                  {c.max_members && (
                    <Text style={styles.maxText}>정원 {c.max_members}명</Text>
                  )}
                </View>
                <TouchableOpacity
                  style={styles.enrollBtn}
                  onPress={() => handleEnroll(c.id)}
                  activeOpacity={0.85}
                >
                  <Text style={styles.enrollBtnText}>신청하기</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}

        {/* Info section */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>수업 안내</Text>
          {[
            '목동 JD·KBS 실내테니스장 운영',
            '초등학생 대상 / 반별 최대 8명 소수정예',
            '아파트 셔틀 운행 (신청자 주소 기반)',
            '모든 문의는 앱 내 메시지로',
          ].map((txt, i) => (
            <View key={i} style={styles.infoRow}>
              <Text style={styles.infoBullet}>·</Text>
              <Text style={styles.infoText}>{txt}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  loadingCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 16 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 12, paddingBottom: 8,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: TEXT },
  hero: {
    backgroundColor: PEACH, borderRadius: 20, padding: 24,
    marginBottom: 24, marginTop: 8,
  },
  heroTitle: { fontSize: 22, fontWeight: '900', color: TEXT, marginBottom: 8 },
  heroSub: { fontSize: 14, color: MUTED, lineHeight: 22 },
  sectionTitle: {
    fontSize: 15, fontWeight: '800', color: TEXT,
    marginBottom: 12, paddingHorizontal: 2,
  },
  emptyCard: {
    backgroundColor: CARD, borderRadius: 16, padding: 32,
    alignItems: 'center', gap: 8, marginBottom: 16,
    borderWidth: 1, borderColor: DIVIDER,
  },
  emptyText: { fontSize: 15, fontWeight: '600', color: MUTED },
  emptySub: { fontSize: 13, color: MUTED },
  classCard: {
    backgroundColor: CARD, borderRadius: 16, marginBottom: 12,
    borderWidth: 1, borderColor: DIVIDER, overflow: 'hidden',
  },
  classCardTop: { padding: 16, gap: 6 },
  classNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  className: { fontSize: 17, fontWeight: '800', color: TEXT },
  openBadge: {
    backgroundColor: '#D1FAE5', borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  openBadgeText: { fontSize: 11, fontWeight: '700', color: '#065F46' },
  classInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  classInfoText: { fontSize: 13, color: MUTED, flex: 1 },
  classCardBottom: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderTopWidth: 1, borderTopColor: DIVIDER,
    backgroundColor: '#FDFAF8',
  },
  feeLabel: { fontSize: 11, fontWeight: '600', color: MUTED, marginBottom: 2 },
  feeValue: { fontSize: 20, fontWeight: '900', color: TERRA },
  maxText: { fontSize: 11, color: MUTED, marginTop: 2 },
  enrollBtn: {
    backgroundColor: TERRA, borderRadius: 12,
    paddingHorizontal: 24, paddingVertical: 12,
  },
  enrollBtnText: { fontSize: 15, fontWeight: '800', color: '#fff' },
  infoCard: {
    backgroundColor: CARD, borderRadius: 16, padding: 20,
    marginTop: 8, marginBottom: 8,
    borderWidth: 1, borderColor: DIVIDER,
  },
  infoTitle: { fontSize: 14, fontWeight: '800', color: TEXT, marginBottom: 12 },
  infoRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  infoBullet: { fontSize: 13, color: TERRA, marginTop: 1 },
  infoText: { fontSize: 13, color: MUTED, flex: 1, lineHeight: 20 },
});
