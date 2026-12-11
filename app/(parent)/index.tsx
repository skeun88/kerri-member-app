import { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  Alert, ScrollView, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { Colors } from '../../lib/theme';

const TERRA = Colors.primary;
const DARK = Colors.foreground;
const GRAY = Colors.mutedFg;
const BG = Colors.background;
const CARD = Colors.card;
const BORDER = Colors.border;
const LIGHT = Colors.primaryLight;

interface ChildInfo {
  name: string;
  level: string | null;
  remaining_credits: number;
  lesson_count: number;
  last_attended_at: string | null;
  join_date: string | null;
}

interface LessonRow {
  id: string;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  location: string | null;
}

function formatTime(t: string) {
  const [h, m] = t.split(':');
  const hour = parseInt(h, 10);
  const ampm = hour < 12 ? '오전' : '오후';
  const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${ampm} ${h12}:${m}`;
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const day = days[d.getDay()];
  return `${mm}/${dd} (${day})`;
}

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function levelLabel(level: string | null) {
  if (!level) return '-';
  const map: Record<string, string> = {
    beginner: '초급', intermediate: '중급', advanced: '고급',
    '초급': '초급', '중급': '중급', '고급': '고급',
  };
  return map[level] ?? level;
}

export default function ParentHome() {
  const [child, setChild] = useState<ChildInfo | null>(null);
  const [upcoming, setUpcoming] = useState<LessonRow[]>([]);
  const [recent, setRecent] = useState<LessonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [noChild, setNoChild] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setNoChild(false);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      // 학부모 프로필 → 자녀 member_id
      const { data: profile } = await supabase
        .from('parent_profiles')
        .select('member_id, is_active')
        .eq('user_id', session.user.id)
        .maybeSingle();

      if (!profile?.member_id) {
        setNoChild(true);
        setLoading(false);
        return;
      }

      const memberId = profile.member_id;

      // 자녀 기본 정보
      const { data: memberRow } = await supabase
        .from('members')
        .select('name, level, remaining_credits, lesson_count, last_attended_at, join_date')
        .eq('id', memberId)
        .maybeSingle();

      setChild(memberRow ?? null);
      if (!memberRow) { setNoChild(true); setLoading(false); return; }

      const today = getTodayStr();

      // 다음 레슨 (오늘 이후 최대 5개)
      const { data: upcomingData } = await supabase
        .from('lessons')
        .select(`id, title, date, start_time, end_time, location, lesson_members!inner(member_id)`)
        .gte('date', today)
        .eq('lesson_members.member_id', memberId)
        .order('date')
        .order('start_time')
        .limit(5);

      setUpcoming((upcomingData ?? []).map(({ lesson_members: _, ...l }) => l as LessonRow));

      // 최근 레슨 (오늘 이전 최대 5개)
      const { data: recentData } = await supabase
        .from('lessons')
        .select(`id, title, date, start_time, end_time, location, lesson_members!inner(member_id)`)
        .lt('date', today)
        .eq('lesson_members.member_id', memberId)
        .order('date', { ascending: false })
        .order('start_time', { ascending: false })
        .limit(5);

      setRecent((recentData ?? []).map(({ lesson_members: _, ...l }) => l as LessonRow));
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
      { text: '로그아웃', style: 'destructive', onPress: () => supabase.auth.signOut() },
    ]);
  }

  function ChildCard() {
    if (!child) return null;
    return (
      <View style={styles.childCard}>
        <View style={styles.childCardHeader}>
          <View style={styles.childAvatar}>
            <Ionicons name="person" size={28} color={TERRA} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.childName}>{child.name}</Text>
            <View style={styles.levelBadge}>
              <Text style={styles.levelText}>{levelLabel(child.level)}</Text>
            </View>
          </View>
        </View>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{child.remaining_credits ?? 0}</Text>
            <Text style={styles.statLabel}>잔여 크레딧</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>{child.lesson_count ?? 0}</Text>
            <Text style={styles.statLabel}>총 레슨</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statValue}>
              {child.last_attended_at ? formatDate(child.last_attended_at) : '-'}
            </Text>
            <Text style={styles.statLabel}>최근 출석</Text>
          </View>
        </View>
      </View>
    );
  }

  function LessonItem({ lesson, past }: { lesson: LessonRow; past?: boolean }) {
    return (
      <View style={[styles.lessonRow, past && styles.lessonRowPast]}>
        <View style={styles.lessonDateCol}>
          <Text style={[styles.lessonDate, past && styles.lessonDatePast]}>{formatDate(lesson.date)}</Text>
          <Text style={[styles.lessonTime, past && styles.lessonTimePast]}>
            {formatTime(lesson.start_time)}
          </Text>
        </View>
        <View style={styles.lessonDivider} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.lessonTitle, past && styles.lessonTitlePast]} numberOfLines={1}>
            {lesson.title || '레슨'}
          </Text>
          {lesson.location ? (
            <Text style={styles.lessonLoc} numberOfLines={1}>
              <Ionicons name="location-outline" size={11} color={GRAY} /> {lesson.location}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.wordmark}>KERRI</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>학부모</Text>
          </View>
        </View>
        <TouchableOpacity onPress={handleSignOut} style={styles.logoutBtn}>
          <Ionicons name="log-out-outline" size={22} color={GRAY} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={TERRA} /></View>
      ) : noChild ? (
        <View style={styles.center}>
          <Ionicons name="person-add-outline" size={48} color={GRAY} style={{ marginBottom: 16 }} />
          <Text style={styles.emptyTitle}>자녀 연결 준비 중</Text>
          <Text style={styles.emptyDesc}>코치님이 초대 코드를 발급하면{'\n'}자녀 정보를 볼 수 있어요.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <ChildCard />

          {/* 다음 레슨 */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>다음 레슨</Text>
            {upcoming.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyCardText}>예정된 레슨이 없어요</Text>
              </View>
            ) : (
              <View style={styles.lessonList}>
                {upcoming.map(l => <LessonItem key={l.id} lesson={l} />)}
              </View>
            )}
          </View>

          {/* 최근 레슨 */}
          {recent.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>최근 레슨</Text>
              <View style={styles.lessonList}>
                {recent.map(l => <LessonItem key={l.id} lesson={l} past />)}
              </View>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: BORDER, backgroundColor: BG,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wordmark: { fontSize: 15, fontWeight: '800', color: TERRA, letterSpacing: 2 },
  badge: { backgroundColor: LIGHT, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: '600', color: TERRA },
  logoutBtn: { padding: 8 },

  scroll: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 48 },

  childCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  childCardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 20, gap: 14 },
  childAvatar: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center',
  },
  childName: { fontSize: 20, fontWeight: '700', color: DARK, marginBottom: 6 },
  levelBadge: { backgroundColor: LIGHT, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  levelText: { fontSize: 12, fontWeight: '600', color: TERRA },
  statsRow: { flexDirection: 'row', alignItems: 'center' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 16, fontWeight: '700', color: DARK, marginBottom: 2 },
  statLabel: { fontSize: 11, color: GRAY },
  statDivider: { width: 1, height: 32, backgroundColor: BORDER },

  section: { marginBottom: 28 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: GRAY, letterSpacing: 0.5, marginBottom: 12 },

  lessonList: {
    backgroundColor: CARD, borderRadius: 14, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  lessonRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 14,
    paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: BORDER,
    gap: 12,
  },
  lessonRowPast: { opacity: 0.7 },
  lessonDateCol: { minWidth: 70, alignItems: 'flex-start' },
  lessonDate: { fontSize: 12, fontWeight: '600', color: TERRA, marginBottom: 2 },
  lessonDatePast: { color: GRAY },
  lessonTime: { fontSize: 11, color: TERRA },
  lessonTimePast: { color: GRAY },
  lessonDivider: { width: 1, height: 32, backgroundColor: BORDER },
  lessonTitle: { fontSize: 14, fontWeight: '600', color: DARK, marginBottom: 2 },
  lessonTitlePast: { color: GRAY },
  lessonLoc: { fontSize: 12, color: GRAY },

  emptyCard: {
    backgroundColor: CARD, borderRadius: 14, padding: 20,
    alignItems: 'center', borderWidth: 1, borderColor: BORDER, borderStyle: 'dashed',
  },
  emptyCardText: { fontSize: 14, color: GRAY },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingTop: 80 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: DARK, marginBottom: 8, textAlign: 'center' },
  emptyDesc: { fontSize: 14, color: GRAY, textAlign: 'center', lineHeight: 20 },
});
