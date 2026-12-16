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

interface StrokeLevel { stroke: string; level: number; }
interface LessonReport {
  id: string;
  lesson_date: string;
  summary: string | null;
  achievements: string[] | null;
  improvement_points: string[] | null;
}

function strokeLabel(stroke: string) {
  const map: Record<string, string> = {
    forehand: '포핸드', backhand: '백핸드', serve: '서브',
    volley: '발리', smash: '스매시', return: '리턴',
  };
  return map[stroke] ?? stroke;
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return `${d.getMonth() + 1}/${d.getDate()}(${days[d.getDay()]})`;
}

export default function ParentGrowth() {
  const [strokes, setStrokes] = useState<StrokeLevel[]>([]);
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

      const memberId = profile.member_id;

      const [{ data: strokeData }, { data: reportData }] = await Promise.all([
        supabase.from('member_stroke_levels').select('stroke, level').eq('member_id', memberId),
        supabase
          .from('member_lesson_reports')
          .select('id, lesson_date, summary, achievements, improvement_points')
          .eq('member_id', memberId)
          .order('lesson_date', { ascending: false })
          .limit(10),
      ]);

      setStrokes((strokeData ?? []) as StrokeLevel[]);
      setReports((reportData ?? []) as LessonReport[]);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const hasData = strokes.length > 0 || reports.length > 0;

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>성장 기록</Text>
      </View>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={TERRA} /></View>
      ) : !hasData ? (
        <View style={styles.center}>
          <Ionicons name="trending-up-outline" size={48} color={Colors.placeholder} style={{ marginBottom: 16 }} />
          <Text style={styles.emptyText}>아직 성장 데이터가 없어요</Text>
          <Text style={styles.emptySubText}>레슨을 진행하면 기록이 쌓여요</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: PARENT_TAB_BAR_SPACE + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {/* 스트로크 레벨 */}
          {strokes.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>스트로크 레벨</Text>
              <View style={styles.card}>
                {strokes.map((s) => (
                  <View key={s.stroke} style={styles.strokeRow}>
                    <Text style={styles.strokeLabel}>{strokeLabel(s.stroke)}</Text>
                    <View style={styles.strokeBarTrack}>
                      <View style={[styles.strokeBarFill, { width: `${(s.level / 10) * 100}%` }]} />
                    </View>
                    <Text style={styles.strokeValue}>{s.level}<Text style={styles.strokeMax}>/10</Text></Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* 레슨 리포트 목록 */}
          {reports.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>레슨 리포트</Text>
              {reports.map((r) => (
                <View key={r.id} style={styles.card}>
                  <View style={styles.reportHeader}>
                    <Ionicons name="document-text-outline" size={14} color={TERRA} />
                    <Text style={styles.reportDate}>{formatDate(r.lesson_date)}</Text>
                  </View>
                  {r.summary ? (
                    <Text style={styles.reportSummary} numberOfLines={3}>{r.summary}</Text>
                  ) : null}
                  {(r.achievements ?? []).length > 0 && (
                    <View style={styles.tagWrap}>
                      {(r.achievements ?? []).slice(0, 3).map((a, i) => (
                        <View key={i} style={[styles.tag, styles.tagGood]}>
                          <Text style={[styles.tagText, styles.tagTextGood]} numberOfLines={1}>✓ {a}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ))}
            </>
          )}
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
  scroll: { paddingHorizontal: 16, paddingTop: 20 },
  sectionLabel: {
    fontSize: 12, fontWeight: '700', color: GRAY,
    letterSpacing: 0.6, marginBottom: 10, marginTop: 20, marginLeft: 2,
  },
  card: {
    backgroundColor: CARD, borderRadius: 16, padding: 16, marginBottom: 10,
    ...Shadow.sm,
  },
  strokeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  strokeLabel: { fontSize: 13, fontWeight: '600', color: DARK, width: 52 },
  strokeBarTrack: { flex: 1, height: 8, backgroundColor: LIGHT, borderRadius: 4, overflow: 'hidden' },
  strokeBarFill: { height: '100%', backgroundColor: TERRA, borderRadius: 4 },
  strokeValue: { fontSize: 13, fontWeight: '800', color: TERRA, width: 36, textAlign: 'right' },
  strokeMax: { fontSize: 10, fontWeight: '400', color: GRAY },

  reportHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  reportDate: { fontSize: 13, fontWeight: '700', color: TERRA },
  reportSummary: { fontSize: 13, color: DARK, lineHeight: 20, marginBottom: 10 },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, maxWidth: '100%' },
  tagGood: { backgroundColor: '#ECFDF5' },
  tagText: { fontSize: 11, fontWeight: '600' },
  tagTextGood: { color: '#059669' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15, fontWeight: '600', color: GRAY, marginBottom: 6 },
  emptySubText: { fontSize: 13, color: Colors.placeholder },
});
