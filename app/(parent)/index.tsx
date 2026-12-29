import { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  ScrollView, ActivityIndicator, Image, Modal, TextInput, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { Colors, Shadow } from '../../lib/theme';
import { PARENT_TAB_BAR_SPACE } from '../../components/ParentTabBar';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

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
  total_credits: number;
  lesson_count: number;
  last_attended_at: string | null;
  join_date: string | null;
  photo_url: string | null;
  coach_id: string | null;
}

interface CoachInfo {
  display_name: string | null;
  avatar_url: string | null;
  center_name: string | null;
}

interface LessonRow {
  id: string;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  location: string | null;
}

interface LessonReport {
  id: string;
  lesson_date: string;
  summary: string | null;
  achievements: string[] | null;
  improvement_points: string[] | null;
}

interface StrokeLevel {
  stroke: string;
  level: number;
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
  return `${mm}/${dd}(${day})`;
}

function formatDateShort(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return { md: `${d.getMonth() + 1}/${d.getDate()}`, day: days[d.getDay()] };
}

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getWeekEndStr() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function levelLabel(level: string | null) {
  if (!level) return '-';
  const map: Record<string, string> = {
    beginner: '초급', intermediate: '중급', advanced: '고급',
    '초급': '초급', '중급': '중급', '고급': '고급', '입문': '입문', '선수': '선수',
  };
  return map[level] ?? level;
}

function strokeLabel(stroke: string) {
  const map: Record<string, string> = {
    forehand: '포핸드', backhand: '백핸드', serve: '서브',
    volley: '발리', smash: '스매시', return: '리턴',
  };
  return map[stroke] ?? stroke;
}

function creditRatio(remaining: number, total: number) {
  if (!total || total <= 0) return 0;
  return Math.min(remaining / total, 1);
}

export default function ParentHome() {
  const router = useRouter();
  const [child, setChild] = useState<ChildInfo | null>(null);
  const [coach, setCoach] = useState<CoachInfo | null>(null);
  const [todayLesson, setTodayLesson] = useState<LessonRow | null>(null);
  const [weekLessons, setWeekLessons] = useState<LessonRow[]>([]);
  const [recentReport, setRecentReport] = useState<LessonReport | null>(null);
  const [strokeLevels, setStrokeLevels] = useState<StrokeLevel[]>([]);
  const [loading, setLoading] = useState(true);
  const [noChild, setNoChild] = useState(false);

  // Invite code modal state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setNoChild(false);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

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

      const { data: memberRow } = await supabase
        .from('members')
        .select('name, level, remaining_credits, total_credits, lesson_count, last_attended_at, join_date, photo_url, coach_id')
        .eq('id', memberId)
        .maybeSingle();

      if (!memberRow) { setNoChild(true); setLoading(false); return; }
      setChild(memberRow as ChildInfo);

      if (memberRow.coach_id) {
        const { data: coachRow } = await supabase
          .from('coach_profiles')
          .select('display_name, avatar_url, center_name')
          .eq('coach_id', memberRow.coach_id)
          .maybeSingle();
        setCoach(coachRow ?? null);
      }

      const today = getTodayStr();
      const weekEnd = getWeekEndStr();

      const { data: weekData } = await supabase
        .from('lessons')
        .select('id, title, date, start_time, end_time, location, lesson_members!inner(member_id)')
        .gte('date', today)
        .lte('date', weekEnd)
        .eq('lesson_members.member_id', memberId)
        .order('date')
        .order('start_time')
        .limit(10);

      const weekRows = (weekData ?? []).map(({ lesson_members: _, ...l }) => l as LessonRow);
      setWeekLessons(weekRows);
      setTodayLesson(weekRows.find(l => l.date === today) ?? null);

      const { data: reportData } = await supabase
        .from('member_lesson_reports')
        .select('id, lesson_date, summary, achievements, improvement_points')
        .eq('member_id', memberId)
        .eq('sent_to_member', true)
        .order('lesson_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      setRecentReport(reportData ?? null);

      const { data: strokeData } = await supabase
        .from('member_stroke_levels')
        .select('stroke, level')
        .eq('member_id', memberId);
      setStrokeLevels((strokeData ?? []) as StrokeLevel[]);

    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function handleInviteSubmit() {
    const code = inviteCode.trim().toUpperCase();
    if (code.length < 4) {
      Alert.alert('오류', '초대 코드를 정확히 입력해주세요.');
      return;
    }
    setInviteLoading(true);
    try {
      const res = await fetch(
        `${SUPABASE_URL}/functions/v1/verify-parent-code`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ invite_code: code }),
        }
      );
      const data = await res.json();

      if (!res.ok) {
        const msg = data?.message ??
          (data?.error === 'invalid_code'
            ? '초대 코드가 올바르지 않습니다.'
            : '연결 중 오류가 발생했습니다. 다시 시도해주세요.');
        Alert.alert('연결 실패', msg);
        return;
      }

      if (data.session) {
        await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }

      setShowInviteModal(false);
      setInviteCode('');
      load();
    } catch {
      Alert.alert('오류', '네트워크 오류가 발생했습니다. 다시 시도해주세요.');
    } finally {
      setInviteLoading(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.root}>
        <Header />
        <View style={styles.center}><ActivityIndicator color={TERRA} /></View>
      </SafeAreaView>
    );
  }

  if (noChild) {
    return (
      <SafeAreaView style={styles.root}>
        <Header />
        <View style={styles.center}>
          <View style={styles.emptyIconWrap}>
            <Ionicons name="person-add-outline" size={36} color={TERRA} />
          </View>
          <Text style={styles.emptyTitle}>자녀를 연결해 주세요</Text>
          <Text style={styles.emptyDesc}>
            코치님께 받은 초대 코드를 입력하면{'\n'}자녀의 수업 일정과 성장 기록을 확인할 수 있어요.
          </Text>
          <TouchableOpacity
            style={styles.inviteBtn}
            onPress={() => setShowInviteModal(true)}
            activeOpacity={0.85}
          >
            <Ionicons name="key-outline" size={16} color="#fff" />
            <Text style={styles.inviteBtnText}>초대 코드 입력하기</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={showInviteModal} transparent animationType="fade">
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.modalOverlay}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowInviteModal(false)}
            />
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>초대 코드 입력</Text>
              <Text style={styles.modalDesc}>코치님께 받은 8자리 코드를 입력해주세요.</Text>
              <TextInput
                style={styles.modalInput}
                value={inviteCode}
                onChangeText={v => setInviteCode(v.toUpperCase())}
                placeholder="예: JL8KP4EI"
                placeholderTextColor={Colors.placeholder}
                autoCapitalize="characters"
                maxLength={8}
                returnKeyType="done"
                onSubmitEditing={handleInviteSubmit}
              />
              <TouchableOpacity
                style={[styles.modalBtn, inviteLoading && { opacity: 0.6 }]}
                onPress={handleInviteSubmit}
                disabled={inviteLoading}
                activeOpacity={0.85}
              >
                {inviteLoading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.modalBtnText}>연결하기</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setShowInviteModal(false)}>
                <Text style={styles.modalCancelText}>취소</Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <Header onNotification={() => router.push('/notifications')} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: PARENT_TAB_BAR_SPACE + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <ChildProfileCard child={child!} coach={coach} />

        <SectionLabel title="오늘의 수업" />
        <TodayLessonCard lesson={todayLesson} />

        <SectionLabel title="이번 주 일정" />
        <WeekScheduleCard lessons={weekLessons} today={getTodayStr()} />

        <SectionLabel title="최근 레슨 리포트" />
        <RecentReportCard
          report={recentReport}
          onPress={() => router.push('/(parent)/growth')}
        />

        {strokeLevels.length > 0 && (
          <>
            <SectionLabel title="스트로크 성장 기록" />
            <GrowthCard strokes={strokeLevels} />
          </>
        )}

        <SectionLabel title="수강 현황" />
        <EnrollmentCard child={child!} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ onNotification }: { onNotification?: () => void }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Text style={styles.wordmark}>KERRI</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>학부모</Text>
        </View>
      </View>
      {onNotification ? (
        <TouchableOpacity onPress={onNotification} style={styles.iconBtn}>
          <Ionicons name="notifications-outline" size={22} color={GRAY} />
        </TouchableOpacity>
      ) : (
        <View style={styles.iconBtn} />
      )}
    </View>
  );
}

function SectionLabel({ title }: { title: string }) {
  return <Text style={styles.sectionLabel}>{title}</Text>;
}

function ChildProfileCard({ child, coach }: { child: ChildInfo; coach: CoachInfo | null }) {
  return (
    <View style={[styles.card, styles.profileCard]}>
      <View style={styles.profileLeft}>
        {child.photo_url ? (
          <Image source={{ uri: child.photo_url }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Ionicons name="person" size={28} color={TERRA} />
          </View>
        )}
        <View style={styles.levelBadge}>
          <Text style={styles.levelBadgeText}>{levelLabel(child.level)}</Text>
        </View>
      </View>
      <View style={styles.profileRight}>
        <Text style={styles.childName}>{child.name}</Text>
        <View style={styles.coachRow}>
          {coach?.avatar_url ? (
            <Image source={{ uri: coach.avatar_url }} style={styles.coachAvatar} />
          ) : (
            <View style={styles.coachAvatarPlaceholder}>
              <Ionicons name="person" size={10} color={GRAY} />
            </View>
          )}
          <Text style={styles.coachName}>
            {coach?.display_name ? `${coach.display_name} 코치` : '담당 코치'}
            {coach?.center_name ? ` · ${coach.center_name}` : ''}
          </Text>
        </View>
        <View style={styles.joinRow}>
          <Ionicons name="calendar-outline" size={12} color={GRAY} />
          <Text style={styles.joinText}>
            {child.join_date ? `${formatDate(child.join_date)} 등록` : '수강 중'}
          </Text>
        </View>
      </View>
    </View>
  );
}

function TodayLessonCard({ lesson }: { lesson: LessonRow | null }) {
  if (!lesson) {
    return (
      <View style={[styles.card, styles.emptyInnerCard]}>
        <Ionicons name="calendar-outline" size={28} color={Colors.placeholder} />
        <Text style={styles.emptyInnerText}>오늘 예정된 수업이 없어요</Text>
      </View>
    );
  }
  return (
    <TouchableOpacity
      style={[styles.card, styles.todayCard]}
      activeOpacity={0.85}
      onPress={() => Alert.alert(
        lesson.title || '레슨',
        `${formatTime(lesson.start_time)} – ${formatTime(lesson.end_time)}${lesson.location ? `\n${lesson.location}` : ''}`,
      )}
    >
      <View style={styles.todayBadge}>
        <Text style={styles.todayBadgeText}>TODAY</Text>
      </View>
      <Text style={styles.todayTitle}>{lesson.title || '레슨'}</Text>
      <View style={styles.todayMeta}>
        <Ionicons name="time-outline" size={14} color={TERRA} />
        <Text style={styles.todayMetaText}>
          {formatTime(lesson.start_time)} – {formatTime(lesson.end_time)}
        </Text>
      </View>
      {lesson.location ? (
        <View style={styles.todayMeta}>
          <Ionicons name="location-outline" size={14} color={TERRA} />
          <Text style={styles.todayMetaText}>{lesson.location}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

function WeekScheduleCard({ lessons, today }: { lessons: LessonRow[]; today: string }) {
  if (lessons.length === 0) {
    return (
      <View style={[styles.card, styles.emptyInnerCard]}>
        <Text style={styles.emptyInnerText}>이번 주 예정된 수업이 없어요</Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      {lessons.map((l, idx) => {
        const isToday = l.date === today;
        const { md, day } = formatDateShort(l.date);
        return (
          <View
            key={l.id}
            style={[
              styles.weekRow,
              idx < lessons.length - 1 && styles.weekRowBorder,
              isToday && styles.weekRowToday,
            ]}
          >
            <View style={[styles.weekDateBox, isToday && styles.weekDateBoxActive]}>
              <Text style={[styles.weekMd, isToday && styles.weekMdActive]}>{md}</Text>
              <Text style={[styles.weekDay, isToday && styles.weekDayActive]}>{day}</Text>
            </View>
            <View style={styles.weekDivider} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.weekLessonTitle, isToday && styles.weekLessonTitleActive]} numberOfLines={1}>
                {l.title || '레슨'}
              </Text>
              <Text style={styles.weekTime}>{formatTime(l.start_time)}</Text>
            </View>
            {isToday && (
              <View style={styles.todayDot}>
                <Text style={styles.todayDotText}>오늘</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function RecentReportCard({ report, onPress }: { report: LessonReport | null; onPress: () => void }) {
  if (!report) {
    return (
      <View style={[styles.card, styles.emptyInnerCard]}>
        <Ionicons name="document-text-outline" size={28} color={Colors.placeholder} />
        <Text style={styles.emptyInnerText}>아직 공유된 레슨 기록이 없어요</Text>
      </View>
    );
  }
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={onPress}>
      <View style={styles.reportHeader}>
        <Ionicons name="document-text-outline" size={16} color={TERRA} />
        <Text style={styles.reportDate}>{formatDate(report.lesson_date)} 리포트</Text>
        <Ionicons name="chevron-forward" size={14} color={GRAY} style={{ marginLeft: 'auto' }} />
      </View>
      {report.summary ? (
        <Text style={styles.reportSummary} numberOfLines={3}>{report.summary}</Text>
      ) : null}
      {(report.achievements ?? []).length > 0 && (
        <View style={styles.reportSection}>
          <Text style={styles.reportSectionTitle}>✓ 잘한 점</Text>
          {(report.achievements ?? []).slice(0, 2).map((a, i) => (
            <Text key={i} style={styles.reportItem} numberOfLines={2}>· {a}</Text>
          ))}
        </View>
      )}
      {(report.improvement_points ?? []).length > 0 && (
        <View style={styles.reportSection}>
          <Text style={styles.reportSectionTitle}>↑ 개선 포인트</Text>
          {(report.improvement_points ?? []).slice(0, 2).map((p, i) => (
            <Text key={i} style={styles.reportItem} numberOfLines={2}>· {p}</Text>
          ))}
        </View>
      )}
    </TouchableOpacity>
  );
}

function GrowthCard({ strokes }: { strokes: StrokeLevel[] }) {
  const max = 10;
  return (
    <View style={styles.card}>
      {strokes.map((s) => (
        <View key={s.stroke} style={styles.strokeRow}>
          <Text style={styles.strokeLabel}>{strokeLabel(s.stroke)}</Text>
          <View style={styles.strokeBarTrack}>
            <View style={[styles.strokeBarFill, { width: `${(s.level / max) * 100}%` }]} />
          </View>
          <Text style={styles.strokeValue}>{s.level}</Text>
        </View>
      ))}
    </View>
  );
}

function EnrollmentCard({ child }: { child: ChildInfo }) {
  const remaining = child.remaining_credits ?? 0;
  const total = child.total_credits ?? 0;
  const ratio = creditRatio(remaining, total);
  const pct = Math.round(ratio * 100);

  return (
    <View style={styles.card}>
      <View style={styles.enrollRow}>
        <View style={styles.enrollStat}>
          <Text style={styles.enrollStatValue}>{remaining}</Text>
          <Text style={styles.enrollStatLabel}>잔여 크레딧</Text>
        </View>
        <View style={styles.enrollStatDivider} />
        <View style={styles.enrollStat}>
          <Text style={styles.enrollStatValue}>{total}</Text>
          <Text style={styles.enrollStatLabel}>총 크레딧</Text>
        </View>
        <View style={styles.enrollStatDivider} />
        <View style={styles.enrollStat}>
          <Text style={styles.enrollStatValue}>{child.lesson_count ?? 0}</Text>
          <Text style={styles.enrollStatLabel}>누적 레슨</Text>
        </View>
      </View>
      {total > 0 && (
        <View style={styles.creditBarWrap}>
          <View style={styles.creditBarTrack}>
            <View style={[styles.creditBarFill, { width: `${pct}%` }]} />
          </View>
          <Text style={styles.creditBarLabel}>남은 크레딧 {pct}%</Text>
        </View>
      )}
      {remaining <= 3 && remaining > 0 && (
        <View style={styles.lowCreditAlert}>
          <Ionicons name="alert-circle-outline" size={14} color="#E06B2B" />
          <Text style={styles.lowCreditText}>크레딧이 얼마 남지 않았어요. 코치에게 문의해 보세요.</Text>
        </View>
      )}
    </View>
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
  iconBtn: { padding: 8 },

  scroll: { paddingHorizontal: 16, paddingTop: 20 },

  sectionLabel: {
    fontSize: 12, fontWeight: '700', color: GRAY,
    letterSpacing: 0.6, marginBottom: 10, marginTop: 24, marginLeft: 2,
  },

  card: {
    backgroundColor: CARD, borderRadius: 16, padding: 16, marginBottom: 4,
    ...Shadow.md,
  },

  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  profileLeft: { alignItems: 'center', gap: 6 },
  avatar: { width: 68, height: 68, borderRadius: 34 },
  avatarPlaceholder: {
    width: 68, height: 68, borderRadius: 34,
    backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center',
  },
  levelBadge: {
    backgroundColor: TERRA, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2,
  },
  levelBadgeText: { fontSize: 11, fontWeight: '700', color: '#fff' },
  profileRight: { flex: 1, gap: 6 },
  childName: { fontSize: 22, fontWeight: '800', color: DARK },
  coachRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coachAvatar: { width: 20, height: 20, borderRadius: 10 },
  coachAvatarPlaceholder: {
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: Colors.mutedBg, alignItems: 'center', justifyContent: 'center',
  },
  coachName: { fontSize: 13, color: GRAY, fontWeight: '500' },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  joinText: { fontSize: 12, color: GRAY },

  todayCard: { backgroundColor: '#FBF0EB', borderWidth: 1, borderColor: '#F0D5C8' },
  todayBadge: {
    alignSelf: 'flex-start', backgroundColor: TERRA,
    borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 10,
  },
  todayBadgeText: { fontSize: 10, fontWeight: '800', color: '#fff', letterSpacing: 1 },
  todayTitle: { fontSize: 18, fontWeight: '700', color: DARK, marginBottom: 10 },
  todayMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  todayMetaText: { fontSize: 14, color: '#7A4A35', fontWeight: '500' },

  emptyInnerCard: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 28 },
  emptyInnerText: { fontSize: 14, color: Colors.placeholder },

  weekRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
  },
  weekRowBorder: { borderBottomWidth: 1, borderBottomColor: BORDER },
  weekRowToday: { backgroundColor: '#FBF0EB', marginHorizontal: -16, paddingHorizontal: 16, borderRadius: 10 },
  weekDateBox: { width: 44, alignItems: 'center' },
  weekDateBoxActive: {},
  weekMd: { fontSize: 13, fontWeight: '700', color: DARK },
  weekMdActive: { color: TERRA },
  weekDay: { fontSize: 11, color: GRAY },
  weekDayActive: { color: TERRA },
  weekDivider: { width: 1, height: 32, backgroundColor: BORDER },
  weekLessonTitle: { fontSize: 14, fontWeight: '600', color: DARK },
  weekLessonTitleActive: { color: TERRA },
  weekTime: { fontSize: 12, color: GRAY, marginTop: 2 },
  todayDot: {
    backgroundColor: TERRA, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2,
  },
  todayDotText: { fontSize: 10, fontWeight: '700', color: '#fff' },

  reportHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  reportDate: { fontSize: 13, fontWeight: '700', color: TERRA },
  reportSummary: { fontSize: 14, color: DARK, lineHeight: 20, marginBottom: 10 },
  reportSection: { marginTop: 8 },
  reportSectionTitle: { fontSize: 12, fontWeight: '700', color: GRAY, marginBottom: 4 },
  reportItem: { fontSize: 13, color: DARK, lineHeight: 20 },

  strokeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  strokeLabel: { fontSize: 13, fontWeight: '600', color: DARK, width: 52 },
  strokeBarTrack: {
    flex: 1, height: 8, backgroundColor: LIGHT, borderRadius: 4, overflow: 'hidden',
  },
  strokeBarFill: { height: '100%', backgroundColor: TERRA, borderRadius: 4 },
  strokeValue: { fontSize: 12, fontWeight: '700', color: TERRA, width: 20, textAlign: 'right' },

  enrollRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  enrollStat: { flex: 1, alignItems: 'center' },
  enrollStatValue: { fontSize: 20, fontWeight: '800', color: DARK, marginBottom: 2 },
  enrollStatLabel: { fontSize: 11, color: GRAY },
  enrollStatDivider: { width: 1, height: 36, backgroundColor: BORDER },
  creditBarWrap: { gap: 6 },
  creditBarTrack: { height: 8, backgroundColor: LIGHT, borderRadius: 4, overflow: 'hidden' },
  creditBarFill: { height: '100%', backgroundColor: TERRA, borderRadius: 4 },
  creditBarLabel: { fontSize: 12, color: GRAY, textAlign: 'right' },
  lowCreditAlert: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 6,
    backgroundColor: '#FFF5EE', borderRadius: 10, padding: 10, marginTop: 10,
  },
  lowCreditText: { fontSize: 12, color: '#B05A25', flex: 1, lineHeight: 18 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  emptyIconWrap: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: LIGHT, alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: DARK, marginBottom: 10, textAlign: 'center' },
  emptyDesc: { fontSize: 14, color: GRAY, textAlign: 'center', lineHeight: 22, marginBottom: 28 },

  inviteBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: TERRA, borderRadius: 14, paddingHorizontal: 24, paddingVertical: 14,
  },
  inviteBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },

  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  modalBox: {
    backgroundColor: CARD, borderRadius: 20, padding: 24,
    width: '85%', ...Shadow.md,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: DARK, marginBottom: 6 },
  modalDesc: { fontSize: 13, color: GRAY, marginBottom: 20 },
  modalInput: {
    borderWidth: 1.5, borderColor: BORDER, borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    fontSize: 20, fontWeight: '700', color: DARK, letterSpacing: 3,
    textAlign: 'center', marginBottom: 16,
  },
  modalBtn: {
    backgroundColor: TERRA, borderRadius: 12, paddingVertical: 14,
    alignItems: 'center', marginBottom: 10,
  },
  modalBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  modalCancel: { alignItems: 'center', paddingVertical: 8 },
  modalCancelText: { fontSize: 14, color: GRAY },
});
