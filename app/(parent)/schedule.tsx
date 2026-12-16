import { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ScrollView, ActivityIndicator,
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

function formatFullDate(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const day = days[d.getDay()];
  return `${mm}월 ${dd}일 (${day})`;
}

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function ParentSchedule() {
  const [upcoming, setUpcoming] = useState<LessonRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const { data: profile } = await supabase
        .from('parent_profiles')
        .select('member_id')
        .eq('user_id', session.user.id)
        .maybeSingle();

      if (!profile?.member_id) { setLoading(false); return; }

      const today = getTodayStr();
      const { data } = await supabase
        .from('lessons')
        .select('id, title, date, start_time, end_time, location, lesson_members!inner(member_id)')
        .gte('date', today)
        .eq('lesson_members.member_id', profile.member_id)
        .order('date')
        .order('start_time')
        .limit(30);

      setUpcoming((data ?? []).map(({ lesson_members: _, ...l }) => l as LessonRow));
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>일정</Text>
      </View>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={TERRA} /></View>
      ) : upcoming.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="calendar-outline" size={48} color={Colors.placeholder} style={{ marginBottom: 16 }} />
          <Text style={styles.emptyText}>예정된 수업이 없어요</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: PARENT_TAB_BAR_SPACE + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {upcoming.map((lesson, idx) => {
            const isFirst = idx === 0;
            return (
              <View
                key={lesson.id}
                style={[styles.card, isFirst && styles.cardFirst]}
              >
                <View style={styles.dateBadge}>
                  <Text style={styles.dateText}>{formatFullDate(lesson.date)}</Text>
                  {isFirst && (
                    <View style={styles.nextBadge}>
                      <Text style={styles.nextBadgeText}>다음 수업</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.lessonTitle}>{lesson.title || '레슨'}</Text>
                <View style={styles.metaRow}>
                  <Ionicons name="time-outline" size={13} color={isFirst ? TERRA : GRAY} />
                  <Text style={[styles.metaText, isFirst && styles.metaTextFirst]}>
                    {formatTime(lesson.start_time)} – {formatTime(lesson.end_time)}
                  </Text>
                </View>
                {lesson.location ? (
                  <View style={styles.metaRow}>
                    <Ionicons name="location-outline" size={13} color={isFirst ? TERRA : GRAY} />
                    <Text style={[styles.metaText, isFirst && styles.metaTextFirst]}>{lesson.location}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}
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
  scroll: { paddingHorizontal: 16, paddingTop: 20, gap: 10 },

  card: {
    backgroundColor: CARD, borderRadius: 16, padding: 16,
    ...Shadow.sm,
  },
  cardFirst: {
    backgroundColor: '#FBF0EB', borderWidth: 1.5, borderColor: TERRA,
  },
  dateBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  dateText: { fontSize: 12, fontWeight: '700', color: TERRA },
  nextBadge: {
    backgroundColor: TERRA, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2,
  },
  nextBadgeText: { fontSize: 10, fontWeight: '700', color: '#fff' },
  lessonTitle: { fontSize: 16, fontWeight: '700', color: DARK, marginBottom: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  metaText: { fontSize: 13, color: GRAY },
  metaTextFirst: { color: '#7A4A35' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15, color: GRAY },
});
