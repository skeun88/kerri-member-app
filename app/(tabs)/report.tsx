import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, Modal, SafeAreaView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { FLOATING_TAB_BAR_SPACE } from '../../components/MemberTabBar';
import { Ionicons } from '@expo/vector-icons';
import { supabase, getMyMemberRow } from '../../lib/supabase';
import { ReportSkeleton, FadeInView } from '../../components/Skeleton';
import { LessonComparison, toLines, formatDate } from '../../components/GrowthDashboard';
import AiConsentScreen from '../consent/ai-consent';

// ── Design tokens ──────────────────────────────────────────────
const BG = '#F7F7F5';
const CARD_WHITE = '#FFFFFF';
const TERRA = '#C0755A';
const GOAL_BG = '#F8EEE9';
const TEXT_PRIMARY = '#20242C';
const TEXT_MUTED = '#667085';
const DIVIDER = '#E8EBEF';

// ── Interfaces ─────────────────────────────────────────────────

interface CoachReport {
  plan_id: string;
  member_id: string;
  created_at: string;
  summary: string;
  achievements: string[];
  improvement_points_raw: string[] | string | null;
  next_goals_raw: string[] | string | null;
  lesson_comparison: LessonComparison[] | null;
  court_type: string | null;
  session_goals: string | null;
  ai_title: string | null;
  duration_minutes: number | null;
  report_id: string | null;
  is_read: boolean;
  credit_unlocked: boolean;
  sequence: number | null;
  coach_name: string | null;
}

const COLOR_COMPARISON = '#8066A8'; // 이전 레슨 대비 변화 — 퍼플
const COLOR_ACHIEVEMENT = '#32865C'; // 오늘 잘한 점 — 그린
const COLOR_IMPROVEMENT = '#A87513'; // 교정 포인트 — 앰버 옐로
const COLOR_GOAL        = '#4169A8'; // 다음 레슨 목표 — 블루

// ── Section header with icon ───────────────────────────────────
function SectionHead({ icon, title, color = TERRA }: { icon: string; title: string; color?: string }) {
  return (
    <View style={styles.sectionHead}>
      <Ionicons name={icon as any} size={14} color={color} />
      <Text style={[styles.sectionTitle, { color }]}>{title}</Text>
    </View>
  );
}

// ── Main screen ────────────────────────────────────────────────
export default function ReportScreen() {
  const insets = useSafeAreaInsets();
  const [reports, setReports] = useState<CoachReport[]>([]);
  const [coachName, setCoachName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedSummaries, setExpandedSummaries] = useState<Set<string>>(new Set());
  const [memberIdForRt, setMemberIdForRt] = useState<string | null>(null);
  const [hasConsent, setHasConsent] = useState<boolean | null>(null);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const consentChecked = useRef(false);

  async function loadData(skipConsentCheck = false) {
    const member = await getMyMemberRow();
    if (!member) {
      setLoading(false);
      // member row 아직 없으면 consent 체크 스킵하되 consentChecked는 건드리지 않음
      return;
    }

    let consentOk = skipConsentCheck;
    if (!skipConsentCheck) {
      // 동의 체크 — 최초 탭 접근 시 미동의면 모달 표시
      const { data: agreed } = await supabase.from('ai_consents').select('id')
        .eq('member_id', member.id).eq('consent_type', 'member').eq('consent_status', 'agreed').limit(1).maybeSingle();
      consentOk = !!agreed;
      setHasConsent(consentOk);
      if (!consentOk && !consentChecked.current) {
        setShowConsentModal(true);
      }
      consentChecked.current = true;
    }
    if (!consentOk) { setLoading(false); return; }
    setMemberIdForRt(member.id);

    const [{ data: planData }, { data: allSentReports }] = await Promise.all([
      supabase
        .from('member_lesson_plan_view')
        .select('id, member_id, created_at, summary, achievements, improvement_points, next_goals, court_type, session_goals, ai_title, duration_minutes, lesson_comparison')
        .eq('member_id', member.id)
        .order('created_at', { ascending: false })
        .limit(30),
      // Fetch ALL sent reports oldest-first to compute stable sequence numbers
      supabase
        .from('member_lesson_reports')
        .select('id, lesson_plan_id, is_read, credit_unlocked, coach_id, created_at')
        .eq('member_id', member.id)
        .eq('sent_to_member', true)
        .order('created_at', { ascending: true }),
    ]);

    if (!planData || planData.length === 0) {
      setReports([]);
      setLoading(false);
      return;
    }

    // Build report map: lesson_plan_id → {seq, coachId, ...}
    // seq counts only plan-linked reports; old-format reports (no lesson_plan_id) are excluded from the counter
    type SentInfo = { seq: number; coachId: string | null; reportId: string; isRead: boolean; creditUnlocked: boolean };
    const sentMap = new Map<string, SentInfo>();
    let planSeq = 0;
    (allSentReports ?? []).forEach((r: any) => {
      if (r.lesson_plan_id) {
        planSeq++;
        sentMap.set(r.lesson_plan_id, {
          seq: planSeq,
          coachId: r.coach_id ?? null,
          reportId: r.id,
          isRead: r.is_read ?? false,
          creditUnlocked: r.credit_unlocked ?? false,
        });
      }
    });

    // Fetch coach display names for all unique coach_ids in one query
    const coachIds = [...new Set((allSentReports ?? []).map((r: any) => r.coach_id).filter(Boolean))] as string[];
    const coachNameMap = new Map<string, string>();
    if (coachIds.length > 0) {
      const { data: coachData } = await supabase
        .from('coach_profiles')
        .select('coach_id, display_name')
        .in('coach_id', coachIds);
      (coachData ?? []).forEach((c: any) => {
        if (c.coach_id && c.display_name) coachNameMap.set(c.coach_id, c.display_name);
      });
    }
    // Keep current-coach name for fallback header display
    setCoachName(coachIds.length > 0 ? (coachNameMap.get(coachIds[coachIds.length - 1]) ?? null) : null);

    const merged: CoachReport[] = planData
      .filter((plan: any) => sentMap.has(plan.id))
      .map((plan: any) => {
        const info = sentMap.get(plan.id)!;
        return {
          plan_id: plan.id,
          member_id: plan.member_id,
          created_at: plan.created_at,
          summary: plan.summary,
          achievements: plan.achievements ?? [],
          improvement_points_raw: plan.improvement_points ?? null,
          next_goals_raw: plan.next_goals ?? null,
          court_type: plan.court_type ?? null,
          session_goals: plan.session_goals ?? null,
          ai_title: plan.ai_title ?? null,
          duration_minutes: plan.duration_minutes ?? null,
          lesson_comparison: Array.isArray(plan.lesson_comparison) ? plan.lesson_comparison : null,
          report_id: info.reportId,
          is_read: info.isRead,
          credit_unlocked: info.creditUnlocked,
          sequence: info.seq,
          coach_name: info.coachId ? (coachNameMap.get(info.coachId) ?? null) : null,
        };
      });

    setReports(merged);
    setLoading(false);
  }

  async function markRead(reportId: string) {
    await supabase.from('member_lesson_reports').update({ is_read: true }).eq('id', reportId);
    setReports(prev => prev.map(r => r.report_id === reportId ? { ...r, is_read: true } : r));
  }

  function handleOpen(report: CoachReport) {
    setExpandedId(prev => prev === report.plan_id ? null : report.plan_id);
    if (!report.is_read && report.report_id) markRead(report.report_id);
  }

  function toggleSummary(planId: string) {
    setExpandedSummaries(prev => {
      const next = new Set(prev);
      if (next.has(planId)) next.delete(planId);
      else next.add(planId);
      return next;
    });
  }

  useFocusEffect(useCallback(() => { loadData(); }, []));

  useEffect(() => {
    if (!memberIdForRt) return;
    const ch = supabase.channel('report_rt_' + memberIdForRt)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public',
        table: 'member_lesson_reports',
        filter: `member_id=eq.${memberIdForRt}`,
      }, () => loadData())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [memberIdForRt]);

  if (loading) return <ReportSkeleton />;

  return (
    <FadeInView>
    <View style={styles.container}>
      {/* AI 동의 모달 */}
      <Modal
        visible={showConsentModal}
        animationType="slide"
        onRequestClose={() => setShowConsentModal(false)}
      >
        <AiConsentScreen
          onComplete={() => {
            setShowConsentModal(false);
            setHasConsent(true);
            consentChecked.current = true;
            loadData(true); // 동의 완료 직후엔 DB 타이밍 이슈로 consent 재조회 스킵
          }}
          onDecline={() => setShowConsentModal(false)}
        />
      </Modal>

      <SafeAreaView style={styles.headerSafe}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>레슨 기록</Text>
            <Text style={styles.headerSub}>코치와 함께 쌓아가는 나의 변화</Text>
          </View>
        </View>
      </SafeAreaView>

      {hasConsent === false ? (
        <View style={styles.consentGate}>
          <Ionicons name="sparkles-outline" size={48} color={TERRA} />
          <Text style={styles.consentGateTitle}>AI 레슨 기록 동의가 필요해요</Text>
          <Text style={styles.consentGateSub}>
            동의하면 코치님이 보내주는{'\n'}AI 레슨 기록을 여기서 볼 수 있어요
          </Text>
          <TouchableOpacity
            style={styles.consentGateBtn}
            onPress={() => setShowConsentModal(true)}
            activeOpacity={0.85}
          >
            <Text style={styles.consentGateBtnText}>동의하고 레슨 기록 받기</Text>
          </TouchableOpacity>
        </View>
      ) : (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + FLOATING_TAB_BAR_SPACE + 24 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => { setRefreshing(true); await loadData(); setRefreshing(false); }}
            tintColor={TERRA}
          />
        }
      >
        {reports.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="document-text-outline" size={52} color={DIVIDER} />
            <Text style={styles.emptyTitle}>아직 공유된 레슨 기록이 없어요</Text>
            <Text style={styles.emptySub}>코치가 레슨을 분석하면{'\n'}여기에 기록이 자동으로 도착해요</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {reports.map((report) => {
              const isUnlocked = true;
              const isExpanded = expandedId === report.plan_id;
              const isSummaryExpanded = expandedSummaries.has(report.plan_id);
              const achievements = report.achievements ?? [];
              const improvements = toLines(report.improvement_points_raw);
              const nextGoals = toLines(report.next_goals_raw);
              const cardTitle = report.ai_title || report.session_goals || formatDate(report.created_at);

              return (
                <TouchableOpacity
                  key={report.plan_id}
                  style={[
                    styles.card,
                    !report.is_read && isUnlocked && styles.cardUnread,
                  ]}
                  onPress={() => handleOpen(report)}
                  activeOpacity={0.85}
                >
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      {/* Title + NEW badge */}
                      <View style={styles.metaRow}>
                        <Text style={styles.cardTitle} numberOfLines={1}>{cardTitle}</Text>
                        {!report.is_read && isUnlocked && (
                          <View style={styles.newBadge}>
                            <Text style={styles.newBadgeText}>NEW</Text>
                          </View>
                        )}
                      </View>

                      {/* Date · 순번 · 코치명 */}
                      <Text style={styles.cardMeta} numberOfLines={2}>
                        <Text style={styles.cardMetaMuted}>{formatDate(report.created_at)}</Text>
                        {report.sequence != null && (
                          <Text>
                            <Text style={styles.cardMetaMuted}> · </Text>
                            <Text style={styles.cardMetaTerra}>{report.sequence}번째 기록</Text>
                          </Text>
                        )}
                        {report.coach_name ? (
                          <Text style={styles.cardMetaMuted}> · {report.coach_name} 코치</Text>
                        ) : null}
                      </Text>

                      {/* Divider + preview (collapsed only) */}
                      {!isExpanded && (
                        <>
                          <View style={styles.cardMetaDivider} />
                          <Text style={styles.cardPreview} numberOfLines={2}>
                            {report.summary || ''}
                          </Text>
                        </>
                      )}
                    </View>

                    <Ionicons
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={20} color={TEXT_MUTED}
                    />
                  </View>

                  {isExpanded && isUnlocked && (
                    <View style={styles.detail}>
                      <View style={styles.divider} />
                      {(() => {
                        const secs: Array<{ key: string; node: React.ReactNode }> = [];

                        if (!!report.summary) {
                          secs.push({ key: 'summary', node: (
                            <View style={styles.section}>
                              <SectionHead icon="document-text-outline" title="오늘 레슨 요약" />
                              <Text
                                style={styles.bodyText}
                                numberOfLines={isSummaryExpanded ? undefined : 4}
                              >
                                {report.summary}
                              </Text>
                              <TouchableOpacity
                                style={styles.expandBtn}
                                onPress={(e) => { e.stopPropagation?.(); toggleSummary(report.plan_id); }}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              >
                                <Text style={styles.expandBtnText}>
                                  {isSummaryExpanded ? '접기' : '전체 내용 보기'}
                                </Text>
                                <Ionicons
                                  name={isSummaryExpanded ? 'chevron-up' : 'chevron-down'}
                                  size={12} color={TERRA}
                                />
                              </TouchableOpacity>
                            </View>
                          ) });
                        }

                        if (report.lesson_comparison && report.lesson_comparison.length > 0) {
                          secs.push({ key: 'comparison', node: (
                            <View style={styles.section}>
                              <SectionHead icon="trending-up-outline" title="이전 레슨 대비 변화" color={COLOR_COMPARISON} />
                              {report.lesson_comparison.slice(0, 3).map((c, i) => {
                                const isImproved = c.status === 'improved';
                                const isNeedsWork = c.status === 'needs_work' || c.status === 'regressed';
                                const badgeLabel = isImproved ? '향상' : isNeedsWork ? '보완 필요' : '유지';
                                return (
                                  <View key={i} style={[styles.compRow, i < report.lesson_comparison!.length - 1 && styles.compRowBorder]}>
                                    <View style={styles.compTopRow}>
                                      <Text style={styles.compPoint}>{c.point}</Text>
                                      <View style={[styles.compBadge, isImproved ? styles.compBadgeImproved : isNeedsWork ? styles.compBadgeNeeds : styles.compBadgeNeutral]}>
                                        <Text style={[styles.compBadgeText, isImproved ? styles.compBadgeTextImproved : isNeedsWork ? styles.compBadgeTextNeeds : styles.compBadgeTextNeutral]}>{badgeLabel}</Text>
                                      </View>
                                    </View>
                                    {!!c.reason && <Text style={styles.compReason}>{c.reason}</Text>}
                                  </View>
                                );
                              })}
                            </View>
                          ) });
                        }

                        if (achievements.length > 0) {
                          secs.push({ key: 'achievements', node: (
                            <View style={styles.section}>
                              <SectionHead icon="checkmark-circle-outline" title="오늘 잘한 점" color={COLOR_ACHIEVEMENT} />
                              {achievements.map((item, i) => (
                                <View key={i} style={styles.listRow}>
                                  <Text style={[styles.listNum, { color: COLOR_ACHIEVEMENT }]}>{String(i + 1).padStart(2, '0')}</Text>
                                  <Text style={styles.listText}>{item}</Text>
                                </View>
                              ))}
                            </View>
                          ) });
                        }

                        if (improvements.length > 0) {
                          secs.push({ key: 'improvements', node: (
                            <View style={styles.section}>
                              <SectionHead icon="construct-outline" title="교정 포인트" color={COLOR_IMPROVEMENT} />
                              {improvements.map((item, i) => (
                                <View key={i} style={styles.listRow}>
                                  <Text style={[styles.listNum, { color: COLOR_IMPROVEMENT }]}>{String(i + 1).padStart(2, '0')}</Text>
                                  <Text style={styles.listText}>{item}</Text>
                                </View>
                              ))}
                            </View>
                          ) });
                        }

                        return (
                          <>
                            {secs.map(({ key, node }, i) => (
                              <React.Fragment key={key}>
                                {i > 0 && <View style={styles.sectionDivider} />}
                                {node}
                              </React.Fragment>
                            ))}
                            {nextGoals.length > 0 && (
                              <View style={[styles.goalSection, secs.length > 0 && { marginTop: 20 }]}>
                                <View style={styles.goalHeader}>
                                  <Ionicons name="locate-outline" size={14} color={COLOR_GOAL} />
                                  <Text style={[styles.goalTitle, { color: COLOR_GOAL }]}>다음 레슨 목표</Text>
                                </View>
                                {nextGoals.map((item, i) => (
                                  <View key={i} style={styles.listRow}>
                                    <Text style={[styles.listNum, { color: COLOR_GOAL }]}>{String(i + 1).padStart(2, '0')}</Text>
                                    <Text style={styles.goalText}>{item}</Text>
                                  </View>
                                ))}
                              </View>
                            )}
                          </>
                        );
                      })()}
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
      )}
    </View>
    </FadeInView>
  );
}

// ── Styles ─────────────────────────────────────────────────────
const cs = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 28, paddingBottom: 44 },
  handle: { width: 44, height: 5, backgroundColor: '#e0e0e0', borderRadius: 3, alignSelf: 'center', marginBottom: 24 },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: GOAL_BG, borderRadius: 14, padding: 16, marginBottom: 24 },
  balanceLabel: { fontSize: 15, color: TEXT_MUTED, fontWeight: '600' },
  balanceAmount: { fontSize: 24, fontWeight: '800', color: TERRA },
  sheetTitle: { fontSize: 24, fontWeight: '800', color: TEXT_PRIMARY, marginBottom: 6 },
  sheetSub: { fontSize: 15, color: TEXT_MUTED, marginBottom: 24 },
  chargeBtn: { backgroundColor: TERRA, borderRadius: 16, padding: 20, alignItems: 'center', marginBottom: 12, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  chargeBtnText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  cancelBtn: { alignItems: 'center', padding: 14 },
  cancelBtnText: { color: TEXT_MUTED, fontSize: 16 },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },

  consentGate: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 32, paddingBottom: 60, gap: 12,
  },
  consentGateTitle: {
    fontSize: 18, fontWeight: '700', color: TEXT_PRIMARY,
    textAlign: 'center', marginTop: 8,
  },
  consentGateSub: {
    fontSize: 14, color: TEXT_MUTED, textAlign: 'center', lineHeight: 22,
  },
  consentGateBtn: {
    marginTop: 8, backgroundColor: TERRA, borderRadius: 16,
    paddingVertical: 14, paddingHorizontal: 28,
  },
  consentGateBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },

  headerSafe: { backgroundColor: BG },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16,
  },
  headerTitle: { fontSize: 24, fontWeight: '800', color: TEXT_PRIMARY, letterSpacing: -0.5 },
  headerSub: { fontSize: 13, color: TEXT_MUTED, marginTop: 3 },
  creditChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: CARD_WHITE, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 6,
    borderWidth: 1, borderColor: DIVIDER,
  },
  creditChipText: { fontSize: 13, fontWeight: '700', color: TERRA },

  freeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: GOAL_BG, paddingHorizontal: 20, paddingVertical: 10,
    marginBottom: 4,
  },
  freeBannerText: { fontSize: 13, color: TERRA },

  scrollContent: {},

  emptyBox: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 32, gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: TEXT_PRIMARY },
  emptySub: { fontSize: 14, color: TEXT_MUTED, textAlign: 'center', lineHeight: 22 },

  list: { padding: 20, gap: 12 },

  card: {
    backgroundColor: CARD_WHITE, borderRadius: 20, padding: 20,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  cardUnread: { borderLeftWidth: 3, borderLeftColor: TERRA },

  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4, flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: TEXT_PRIMARY, flex: 1 },
  cardMeta: { fontSize: 12, marginBottom: 0, flexWrap: 'wrap' },
  cardMetaMuted: { fontSize: 12, color: TEXT_MUTED },
  cardMetaTerra: { fontSize: 12, color: TERRA, fontWeight: '600' },
  cardMetaDivider: { height: 1, backgroundColor: '#E9ECF1', marginTop: 12, marginBottom: 12 },
  newBadge: { backgroundColor: GOAL_BG, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  newBadgeText: { fontSize: 10, fontWeight: '800', color: TERRA },
  cardPreview: { fontSize: 14, color: TEXT_MUTED, lineHeight: 20 },

  lockBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: GOAL_BG, borderRadius: 12,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  lockBadgeText: { fontSize: 12, fontWeight: '700', color: TERRA },

  detail: { marginTop: 4 },
  divider: { height: 1, backgroundColor: DIVIDER, marginVertical: 16 },
  sectionDivider: { height: 1, backgroundColor: '#E9ECF1', marginVertical: 24 },

  section: { marginBottom: 0 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: TERRA, letterSpacing: 0.3 },
  bodyText: { fontSize: 15, color: TEXT_PRIMARY, lineHeight: 24 },

  expandBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'flex-start' },
  expandBtnText: { fontSize: 13, color: TERRA, fontWeight: '600' },

  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  listNum: { fontSize: 12, fontWeight: '700', color: TERRA, width: 20, marginTop: 4 },
  listText: { fontSize: 15, color: TEXT_PRIMARY, lineHeight: 24, flex: 1 },

  goalSection: {
    backgroundColor: GOAL_BG, borderRadius: 16,
    padding: 16, marginBottom: 4,
  },
  goalHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  goalTitle: { fontSize: 13, fontWeight: '700', color: TERRA, letterSpacing: 0.3 },
  goalText: { fontSize: 15, color: TEXT_PRIMARY, lineHeight: 24, flex: 1 },

  compRow: { paddingVertical: 10 },
  compRowBorder: { borderBottomWidth: 1, borderBottomColor: DIVIDER },
  compTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  compPoint: { fontSize: 14, color: TEXT_PRIMARY, fontWeight: '600', flex: 1, lineHeight: 20 },
  compBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  compBadgeImproved: { backgroundColor: '#ECFDF5' },
  compBadgeNeeds: { backgroundColor: GOAL_BG },
  compBadgeNeutral: { backgroundColor: '#F4F6F9' },
  compBadgeText: { fontSize: 11, fontWeight: '700' },
  compBadgeTextImproved: { color: '#059669' },
  compBadgeTextNeeds: { color: TERRA },
  compBadgeTextNeutral: { color: TEXT_MUTED },
  compReason: { fontSize: 13, color: TEXT_MUTED, lineHeight: 20, marginTop: 4 },
});
