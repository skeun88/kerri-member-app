import { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  ScrollView, ActivityIndicator, Alert,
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

const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

interface LessonRow {
  id: string;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  location: string | null;
  coach_name: string | null;
  absence_reported: boolean;
}

function formatTime(t: string) {
  const [h, m] = t.split(':');
  const hour = parseInt(h, 10);
  const ampm = hour < 12 ? '오전' : '오후';
  const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${ampm} ${h12}:${m}`;
}

function toYMD(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function firstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

function todayStr() {
  const d = new Date();
  return toYMD(d.getFullYear(), d.getMonth(), d.getDate());
}

export default function ParentSchedule() {
  const today = todayStr();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [lessons, setLessons] = useState<LessonRow[]>([]);
  const [loading, setLoading] = useState(true);

  const lessonDates = new Set(lessons.map(l => l.date));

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
      setMemberId(profile.member_id);

      const firstDay = toYMD(year, month, 1);
      const lastDay = toYMD(year, month, daysInMonth(year, month));

      const { data: lessonData } = await supabase
        .from('lessons')
        .select(`
          id, title, date, start_time, end_time, location,
          coach_profiles!coach_id(display_name),
          lesson_members!inner(member_id),
          attendance!left(member_id, status, absence_reporter)
        `)
        .gte('date', firstDay)
        .lte('date', lastDay)
        .eq('lesson_members.member_id', profile.member_id)
        .order('date')
        .order('start_time');

      const rows: LessonRow[] = (lessonData ?? []).map((l: any) => {
        const att = (l.attendance ?? []).find(
          (a: any) => a.member_id === profile.member_id && a.status === 'absent'
        );
        return {
          id: l.id,
          title: l.title || '레슨',
          date: l.date,
          start_time: l.start_time,
          end_time: l.end_time,
          location: l.location,
          coach_name: l.coach_profiles?.display_name ?? null,
          absence_reported: !!att,
        };
      });

      setLessons(rows);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function prevMonth() {
    if (month === 0) { setYear(y => y - 1); setMonth(11); }
    else setMonth(m => m - 1);
    setSelectedDate('');
  }

  function nextMonth() {
    if (month === 11) { setYear(y => y + 1); setMonth(0); }
    else setMonth(m => m + 1);
    setSelectedDate('');
  }

  async function handleAbsence(lesson: LessonRow) {
    if (!memberId) return;
    if (lesson.absence_reported) {
      Alert.alert('결석 전달 완료', '이미 결석이 코치님께 전달되었어요.');
      return;
    }
    Alert.alert(
      '결석 알리기',
      `${lesson.date} ${lesson.title}\n결석을 코치님께 알릴까요?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '전달하기',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('attendance')
                .upsert(
                  {
                    lesson_id: lesson.id,
                    member_id: memberId,
                    status: 'absent',
                    absence_reporter: 'parent',
                    absence_reported_at: new Date().toISOString(),
                  },
                  { onConflict: 'lesson_id,member_id' }
                );
              if (error) {
                Alert.alert('오류', '결석 전달에 실패했습니다. 담당 코치님께 직접 연락해주세요.');
                return;
              }
              setLessons(prev =>
                prev.map(l => l.id === lesson.id ? { ...l, absence_reported: true } : l)
              );
              Alert.alert('전달 완료', '코치님께 결석이 전달되었어요.');
            } catch {
              Alert.alert('오류', '네트워크 오류가 발생했습니다.');
            }
          },
        },
      ]
    );
  }

  const selectedLessons = lessons.filter(l => l.date === selectedDate);
  const numDays = daysInMonth(year, month);
  const startDay = firstDayOfMonth(year, month);

  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < startDay; i++) calendarCells.push(null);
  for (let d = 1; d <= numDays; d++) calendarCells.push(d);
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);

  const weeks: (number | null)[][] = [];
  for (let i = 0; i < calendarCells.length; i += 7) {
    weeks.push(calendarCells.slice(i, i + 7));
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>수업 일정</Text>
      </View>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: PARENT_TAB_BAR_SPACE + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Month navigation */}
        <View style={styles.monthRow}>
          <TouchableOpacity style={styles.monthBtn} onPress={prevMonth}>
            <Ionicons name="chevron-back" size={18} color={GRAY} />
          </TouchableOpacity>
          <Text style={styles.monthLabel}>{year}년 {month + 1}월</Text>
          <TouchableOpacity style={styles.monthBtn} onPress={nextMonth}>
            <Ionicons name="chevron-forward" size={18} color={GRAY} />
          </TouchableOpacity>
        </View>

        {/* Calendar */}
        <View style={styles.calCard}>
          {/* Day headers */}
          <View style={styles.calDayHeader}>
            {DAY_LABELS.map((d, i) => (
              <Text
                key={d}
                style={[
                  styles.calDayLabel,
                  i === 0 && styles.calDayLabelSun,
                  i === 6 && styles.calDayLabelSat,
                ]}
              >
                {d}
              </Text>
            ))}
          </View>

          {/* Weeks */}
          {weeks.map((week, wi) => (
            <View key={wi} style={styles.calWeekRow}>
              {week.map((day, di) => {
                if (!day) return <View key={di} style={styles.calCell} />;
                const dateStr = toYMD(year, month, day);
                const isSelected = dateStr === selectedDate;
                const isToday = dateStr === today;
                const hasLesson = lessonDates.has(dateStr);
                const isSun = di === 0;
                const isSat = di === 6;
                return (
                  <TouchableOpacity
                    key={di}
                    style={[
                      styles.calCell,
                      isSelected && styles.calCellSelected,
                    ]}
                    onPress={() => setSelectedDate(dateStr)}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.calDayNum,
                        isSun && styles.calDaySun,
                        isSat && styles.calDaySat,
                        isToday && !isSelected && styles.calDayToday,
                        isSelected && styles.calDayNumSelected,
                      ]}
                    >
                      {day}
                    </Text>
                    {hasLesson && (
                      <View style={[styles.lessonDot, isSelected && styles.lessonDotSelected]} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        {/* Legend */}
        <View style={styles.legend}>
          <View style={styles.legendDot} />
          <Text style={styles.legendText}>수업 있는 날</Text>
        </View>

        {/* Selected date lessons */}
        {selectedDate ? (
          <>
            <Text style={styles.sectionLabel}>
              {selectedDate.replace(/-/g, '.')} 수업
            </Text>
            {loading ? (
              <ActivityIndicator color={TERRA} style={{ marginTop: 20 }} />
            ) : selectedLessons.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="calendar-outline" size={28} color={Colors.placeholder} />
                <Text style={styles.emptyText}>이 날에는 수업이 없어요</Text>
              </View>
            ) : (
              selectedLessons.map(lesson => (
                <LessonDetailCard
                  key={lesson.id}
                  lesson={lesson}
                  onAbsence={() => handleAbsence(lesson)}
                />
              ))
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function LessonDetailCard({
  lesson,
  onAbsence,
}: {
  lesson: LessonRow;
  onAbsence: () => void;
}) {
  const isPast = lesson.date < todayStr();
  return (
    <View style={styles.lessonCard}>
      <View style={styles.lessonCardTop}>
        <View style={styles.lessonTimeBadge}>
          <Ionicons name="time-outline" size={13} color={TERRA} />
          <Text style={styles.lessonTimeBadgeText}>
            {formatTime(lesson.start_time)} – {formatTime(lesson.end_time)}
          </Text>
        </View>
        {lesson.coach_name && (
          <Text style={styles.lessonCoach}>{lesson.coach_name} 코치</Text>
        )}
      </View>
      <Text style={styles.lessonTitle}>{lesson.title}</Text>
      {lesson.location ? (
        <View style={styles.lessonLocation}>
          <Ionicons name="location-outline" size={12} color={GRAY} />
          <Text style={styles.lessonLocationText}>{lesson.location}</Text>
        </View>
      ) : null}
      {!isPast && (
        <TouchableOpacity
          style={[
            styles.absenceBtn,
            lesson.absence_reported && styles.absenceBtnDone,
          ]}
          onPress={onAbsence}
          activeOpacity={0.8}
        >
          {lesson.absence_reported ? (
            <>
              <Ionicons name="checkmark-circle" size={15} color={Colors.success ?? '#4CAF50'} />
              <Text style={[styles.absenceBtnText, styles.absenceBtnTextDone]}>
                결석 전달 완료
              </Text>
            </>
          ) : (
            <>
              <Ionicons name="notifications-outline" size={15} color="#E06B2B" />
              <Text style={styles.absenceBtnText}>결석 알리기</Text>
            </>
          )}
        </TouchableOpacity>
      )}
    </View>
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

  monthRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthBtn: { padding: 10 },
  monthLabel: { fontSize: 16, fontWeight: '700', color: DARK },

  calCard: {
    backgroundColor: CARD, borderRadius: 16, padding: 12, ...Shadow.sm,
  },
  calDayHeader: { flexDirection: 'row', marginBottom: 4 },
  calDayLabel: {
    flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: GRAY,
    paddingVertical: 6,
  },
  calDayLabelSun: { color: '#E05C4B' },
  calDayLabelSat: { color: '#4B82E0' },
  calWeekRow: { flexDirection: 'row' },
  calCell: {
    flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, minHeight: 44,
  },
  calCellSelected: { backgroundColor: TERRA },
  calDayNum: { fontSize: 14, fontWeight: '500', color: DARK },
  calDaySun: { color: '#E05C4B' },
  calDaySat: { color: '#4B82E0' },
  calDayToday: { color: TERRA, fontWeight: '800' },
  calDayNumSelected: { color: '#fff', fontWeight: '800' },
  lessonDot: {
    width: 5, height: 5, borderRadius: 3,
    backgroundColor: TERRA, marginTop: 2,
  },
  lessonDotSelected: { backgroundColor: 'rgba(255,255,255,0.8)' },

  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, marginLeft: 4 },
  legendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: TERRA },
  legendText: { fontSize: 11, color: GRAY },

  sectionLabel: {
    fontSize: 13, fontWeight: '700', color: GRAY,
    marginTop: 24, marginBottom: 10, marginLeft: 2,
  },

  emptyCard: {
    backgroundColor: CARD, borderRadius: 16, padding: 28,
    alignItems: 'center', gap: 8, ...Shadow.sm,
  },
  emptyText: { fontSize: 14, color: Colors.placeholder },

  lessonCard: {
    backgroundColor: CARD, borderRadius: 16, padding: 16,
    marginBottom: 10, ...Shadow.sm,
  },
  lessonCardTop: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 8,
  },
  lessonTimeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lessonTimeBadgeText: { fontSize: 12, fontWeight: '600', color: TERRA },
  lessonCoach: { fontSize: 12, color: GRAY },
  lessonTitle: { fontSize: 16, fontWeight: '700', color: DARK, marginBottom: 6 },
  lessonLocation: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 12 },
  lessonLocationText: { fontSize: 12, color: GRAY },

  absenceBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1.5, borderColor: '#E06B2B', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 8,
    alignSelf: 'flex-start', backgroundColor: '#FFF5EE',
  },
  absenceBtnDone: {
    borderColor: Colors.success ?? '#4CAF50', backgroundColor: '#F0FFF0',
  },
  absenceBtnText: { fontSize: 13, fontWeight: '600', color: '#E06B2B' },
  absenceBtnTextDone: { color: Colors.success ?? '#4CAF50' },
});
