import { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  ScrollView, ActivityIndicator, LayoutAnimation,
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

interface LessonReport {
  id: string;
  lesson_date: string;
  summary: string | null;
  achievements: string[] | null;
  improvement_points: string[] | null;
  practice_plan: { next_goals?: string[] } | null;
  level_before: string | null;
  level_after: string | null;
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const day = days[d.getDay()];
  return `${d.getFullYear()}.${String(mm).padStart(2, '0')}.${String(dd).padStart(2, '0')} (${day})`;
}

function levelLabel(level: string | null) {
  if (!level) return '-';
  const map: Record<string, string> = {
    beginner: '초급', intermediate: '중급', advanced: '고급',
    '초급': '초급', '중급': '중급', '고급': '고급', '입문': '입문', '선수': '선수',
  };
  return map[level] ?? level;
}

function ReportCard({ report }: { report: LessonReport }) {
  const [expanded, setExpanded] = useState(false);

  function toggle() {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(e => !e);
  }

  const hasLevelChange = report.level_before && report.level_after && report.level_before !== report.level_after;
  const nextGoals = report.practice_plan?.next_goals ?? [];

  return (
    <TouchableOpacity style={styles.card} onPress={toggle} activeOpacity={0.85}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardDate}>{formatDate(report.lesson_date)}</Text>
          {report.summary ? (
            <Text
              style={styles.cardSummary}
              numberOfLines={expanded ? undefined : 2}
            >
              {report.summary}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={GRAY}
          style={{ marginLeft: 8, marginTop: 2 }}
        />
      </View>

      {hasLevelChange && (
        <View style={styles.levelChangeRow}>
          <Ionicons name="trending-up" size={14} color={TERRA} />
          <Text style={styles.levelChangeText}>
            레벨 변화: {levelLabel(report.level_before)} → {levelLabel(report.level_after)}
          </Text>
        </View>
      )}

      {expanded && (
        <View style={styles.expandedBody}>
          {(report.achievements ?? []).length > 0 && (
            <Section
              icon="checkmark-circle-outline"
              title="잘한 점"
              items={report.achievements!}
              color={Colors.success ?? '#4CAF50'}
            />
          )}
          {(report.improvement_points ?? []).length > 0 && (
            <Section
              icon="fitness-outline"
              title="연습할 점"
              items={report.improvement_points!}
              color="#E0A030"
            />
          )}
          {nextGoals.length > 0 && (
            <Section
              icon="flag-outline"
              title="다음 레슨 목표"
              items={nextGoals}
              color={TERRA}
            />
          )}
        </View>
      )}
    </TouchableOpacity>
  );
}

function Section({
  icon, title, items, color,
}: {
  icon: string;
  title: string;
  items: string[];
  color: string;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon as any} size={14} color={color} />
        <Text style={[styles.sectionTitle, { color }]}>{title}</Text>
      </View>
      {items.map((item, i) => (
        <View key={i} style={styles.sectionItem}>
          <Text style={styles.sectionBullet}>·</Text>
          <Text style={styles.sectionItemText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ParentGrowth() {
  const [reports, setReports] = useState<LessonReport[]>([]);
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

      const { data } = await supabase
        .from('member_lesson_reports')
        .select('id, lesson_date, summary, achievements, improvement_points, practice_plan, level_before, level_after')
        .eq('member_id', profile.member_id)
        .eq('sent_to_member', true)
        .order('lesson_date', { ascending: false })
        .limit(50);

      setReports((data ?? []) as LessonReport[]);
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
        <Text style={styles.headerTitle}>성장 기록</Text>
      </View>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: PARENT_TAB_BAR_SPACE + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.center}><ActivityIndicator color={TERRA} /></View>
        ) : reports.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="document-text-outline" size={36} color={Colors.placeholder} />
            <Text style={styles.emptyTitle}>아직 공유된 레슨 기록이 없어요</Text>
            <Text style={styles.emptyDesc}>코치님이 레슨 기록을 공유하면 여기서 확인할 수 있어요.</Text>
          </View>
        ) : (
          reports.map(r => <ReportCard key={r.id} report={r} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: {
    paddingHorizontal: 20, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: DARK },

  scroll: { paddingHorizontal: 16, paddingTop: 16 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
  emptyCard: {
    alignItems: 'center', gap: 10, paddingVertical: 60, paddingHorizontal: 24,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: DARK, textAlign: 'center' },
  emptyDesc: { fontSize: 13, color: GRAY, textAlign: 'center', lineHeight: 20 },

  card: {
    backgroundColor: CARD, borderRadius: 16, padding: 16,
    marginBottom: 10, ...Shadow.sm,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  cardDate: { fontSize: 12, fontWeight: '700', color: TERRA, marginBottom: 6 },
  cardSummary: { fontSize: 14, color: DARK, lineHeight: 20 },

  levelChangeRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: LIGHT, borderRadius: 8, padding: 8, marginTop: 10,
  },
  levelChangeText: { fontSize: 12, fontWeight: '600', color: TERRA },

  expandedBody: { marginTop: 14, gap: 2, borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 14 },

  section: { marginBottom: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  sectionItem: { flexDirection: 'row', gap: 6, paddingLeft: 4, marginBottom: 4 },
  sectionBullet: { fontSize: 14, color: GRAY, lineHeight: 20 },
  sectionItemText: { fontSize: 13, color: DARK, lineHeight: 20, flex: 1 },
});
