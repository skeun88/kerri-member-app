import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Pressable, Modal,
  FlatList, ScrollView, ActivityIndicator,
} from 'react-native';
import { supabase } from '../lib/supabase';
import Svg, { Path, Circle, Line, Text as SvgText, G } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { GrowthReport, toLines } from './GrowthDashboard';

// ── Design tokens ──────────────────────────────────────────────
const BG = '#F7F7F5';
const CARD_WHITE = '#FFFFFF';
const TERRA = '#C0755A';
const TERRA_FILL = 'rgba(192,117,90,0.18)';
const TERRA_PREV = 'rgba(180,180,180,0.25)';
const GOAL_BG = '#F8EEE9';
const TEXT_PRIMARY = '#20242C';
const TEXT_MUTED = '#667085';
const DIVIDER = '#E8EBEF';
const GRID_COLOR = '#E8EBEF';

// ── Constants ──────────────────────────────────────────────────
export const SKILLS = ['포핸드', '백핸드', '서브', '발리', '풋워크', '랠리'] as const;
export type SkillName = (typeof SKILLS)[number];

export const BASE_SCORE = 20;
const CX = 160;
const CY = 142;
const R = 84;
const SVG_W = 320;
const SVG_H = 300;
const LABEL_R = R + 24;
const SKILL_FILTERS: Array<{ key: SkillName | 'all'; label: string }> = [
  { key: 'all', label: '전체' },
  ...SKILLS.map(s => ({ key: s as SkillName, label: s })),
];

// ── Types ──────────────────────────────────────────────────────
interface SnapshotChange {
  skill: SkillName | null;
  status: string;
  delta: number;
  before: number;
  after: number;
  point: string;
  reason?: string;
  isPending: boolean;
}

interface SnapshotState {
  planId: string;
  date: string;
  lessonId: string | null;
  beforeScores: Partial<Record<SkillName, number>>;
  afterScores: Partial<Record<SkillName, number>>;
  changes: SnapshotChange[];
}

export interface SkillScoreResult {
  skill: SkillName;
  current: number | null;
  previous: number | null;
  delta: number;
  rated: boolean;
  status: string | null;
  reason: string | null;
  planId: string | null;
  lessonId: string | null;
}

export interface SkillChangeEvent {
  date: string;
  skill: SkillName;
  point: string;
  status: string;
  delta: number;
  before: number;
  after: number;
  reason: string | null;
  planId: string;
  lessonId: string | null;
}

interface SheetSkillRow {
  skill: SkillName | null;
  points: string[];
  reasons: string[];
  status: string;
  delta: number;
  before: number;
  after: number;
  isPending: boolean;
}

interface SheetLessonGroup {
  planId: string;
  date: string;
  lessonId: string | null;
  rows: SheetSkillRow[];
}

// ── Score helpers ──────────────────────────────────────────────
const SKILL_EN_TO_KO: Record<string, SkillName> = {
  forehand: '포핸드', backhand: '백핸드',
  serve: '서브', volley: '발리',
  footwork: '풋워크', rally: '랠리',
};

function detectSkill(c: { point: string; skill?: string | null }): SkillName | null {
  if (c.skill && SKILL_EN_TO_KO[c.skill]) return SKILL_EN_TO_KO[c.skill];
  for (const s of SKILLS) {
    if (c.point.includes(s)) return s;
  }
  return null;
}

function getDelta(score: number, status: string): number {
  if (status === 'improved') {
    if (score < 40) return 3;
    if (score < 60) return 2;
    if (score < 80) return 1;
    return 0.5;
  }
  if (status === 'needs_work' || status === 'regressed') {
    return score < 80 ? -1 : -0.5;
  }
  return 0;
}

function accumulate(reports: GrowthReport[]): Partial<Record<SkillName, number>> {
  const scores: Partial<Record<SkillName, number>> = {};
  for (const r of reports) {
    if (!r.lesson_comparison) continue;
    const seenThisLesson = new Set<SkillName>();
    for (const c of r.lesson_comparison) {
      const skill = detectSkill(c as any);
      if (!skill || seenThisLesson.has(skill)) continue;
      seenThisLesson.add(skill);
      const base = scores[skill] ?? BASE_SCORE;
      const delta = getDelta(base, c.status);
      scores[skill] = Math.max(0, Math.min(100, base + delta));
    }
  }
  return scores;
}

export function computeSkillScores(reports: GrowthReport[]): SkillScoreResult[] {
  const oldest = [...reports].reverse();
  const all = accumulate(oldest);
  const prev = oldest.length > 1 ? accumulate(oldest.slice(0, -1)) : {};

  const latest = reports[0];
  const latestInfo: Partial<Record<SkillName, { status: string; reason?: string; planId: string; lessonId: string | null }>> = {};
  if (latest?.lesson_comparison) {
    for (const c of latest.lesson_comparison) {
      const skill = detectSkill(c as any);
      if (skill && !latestInfo[skill]) {
        latestInfo[skill] = { status: c.status, reason: c.reason, planId: latest.plan_id, lessonId: latest.lesson_id ?? null };
      }
    }
  }

  return SKILLS.map(skill => {
    const current = all[skill] ?? null;
    const previous = prev[skill] ?? null;
    const rated = current !== null;
    const info = latestInfo[skill];
    const delta = current !== null && previous !== null
      ? current - previous
      : current !== null
      ? current - BASE_SCORE
      : 0;
    return {
      skill, current, previous, delta, rated,
      status: info?.status ?? null,
      reason: info?.reason ?? null,
      planId: info?.planId ?? null,
      lessonId: info?.lessonId ?? null,
    };
  });
}

export function computeChangeEvents(reports: GrowthReport[]): SkillChangeEvent[] {
  const events: SkillChangeEvent[] = [];
  const oldest = [...reports].reverse();
  const running: Partial<Record<SkillName, number>> = {};

  for (const r of oldest) {
    if (!r.lesson_comparison) continue;
    const seenThisLesson = new Set<SkillName>();
    for (const c of r.lesson_comparison) {
      const skill = detectSkill(c as any);
      if (!skill || seenThisLesson.has(skill)) continue;
      seenThisLesson.add(skill);
      const before = running[skill] ?? BASE_SCORE;
      const delta = getDelta(before, c.status);
      const after = Math.max(0, Math.min(100, before + delta));
      running[skill] = after;
      if (c.status) {
        events.push({
          date: r.created_at,
          skill,
          point: c.point,
          status: c.status,
          delta,
          before,
          after,
          reason: c.reason ?? null,
          planId: r.plan_id,
          lessonId: r.lesson_id ?? null,
        });
      }
    }
  }
  return events.reverse();
}

function computeHistorySnapshots(reports: GrowthReport[]): SnapshotState[] {
  const oldest = [...reports].reverse();
  const running: Partial<Record<SkillName, number>> = {};
  const snapshots: SnapshotState[] = [];
  const knownStatuses = new Set(['improved', 'same', 'maintained', 'needs_work', 'regressed']);

  for (const r of oldest) {
    const beforeScores = { ...running };
    const changes: SnapshotChange[] = [];

    if (r.lesson_comparison && r.lesson_comparison.length > 0) {
      const seenSkill = new Set<SkillName>();
      for (const c of r.lesson_comparison) {
        const skill = detectSkill(c as any);
        const isPending = !c.status || !knownStatuses.has(c.status);

        if (isPending) {
          changes.push({ skill, status: c.status || 'pending', delta: 0, before: 0, after: 0, point: c.point, reason: (c as any).reason ?? undefined, isPending: true });
          continue;
        }
        if (!skill || seenSkill.has(skill)) continue;
        seenSkill.add(skill);
        const before = running[skill] ?? BASE_SCORE;
        const delta = getDelta(before, c.status);
        const after = Math.max(0, Math.min(100, before + delta));
        running[skill] = after;
        changes.push({ skill, status: c.status, delta, before, after, point: c.point, reason: (c as any).reason ?? undefined, isPending: false });
      }
    }

    snapshots.push({
      planId: r.plan_id,
      date: r.created_at,
      lessonId: r.lesson_id ?? null,
      beforeScores: { ...beforeScores },
      afterScores: { ...running },
      changes,
    });
  }

  return snapshots.reverse(); // newest first
}

function computeSheetData(reports: GrowthReport[]): SheetLessonGroup[] {
  const oldest = [...reports].reverse();
  const running: Partial<Record<SkillName, number>> = {};
  const groups: SheetLessonGroup[] = [];
  const knownStatuses = new Set(['improved', 'same', 'maintained', 'needs_work', 'regressed']);

  for (const r of oldest) {
    if (!r.lesson_comparison || r.lesson_comparison.length === 0) continue;

    // First pass: accumulate per-skill scores for this lesson
    const skillScoreMap = new Map<SkillName, { before: number; after: number; delta: number; status: string }>();
    const seenFirst = new Set<SkillName>();
    for (const c of r.lesson_comparison) {
      const skill = detectSkill(c as any);
      if (!skill || seenFirst.has(skill)) continue;
      seenFirst.add(skill);
      if (!knownStatuses.has(c.status)) continue;
      const before = running[skill] ?? BASE_SCORE;
      const delta = getDelta(before, c.status);
      const after = Math.max(0, Math.min(100, before + delta));
      skillScoreMap.set(skill, { before, after, delta, status: c.status });
      running[skill] = after;
    }

    // Second pass: build rows, merging reasons for the same skill
    const skillRowMap = new Map<SkillName, SheetSkillRow>();
    const otherRows: SheetSkillRow[] = [];

    for (const c of r.lesson_comparison) {
      const isPending = !c.status || !knownStatuses.has(c.status);
      const skill = detectSkill(c as any);

      if (isPending) {
        otherRows.push({ skill: null, points: [c.point], reasons: c.reason ? [c.reason] : [], status: c.status || '', delta: 0, before: 0, after: 0, isPending: true });
        continue;
      }
      if (!skill) {
        otherRows.push({ skill: null, points: [c.point], reasons: c.reason ? [c.reason] : [], status: c.status, delta: 0, before: 0, after: 0, isPending: false });
        continue;
      }

      const scores = skillScoreMap.get(skill);
      if (skillRowMap.has(skill)) {
        const existing = skillRowMap.get(skill)!;
        if (c.point && !existing.points.includes(c.point)) existing.points.push(c.point);
        if (c.reason) existing.reasons.push(c.reason);
      } else {
        skillRowMap.set(skill, {
          skill,
          points: [c.point],
          reasons: c.reason ? [c.reason] : [],
          status: c.status,
          delta: scores?.delta ?? 0,
          before: scores?.before ?? (running[skill] ?? BASE_SCORE),
          after: scores?.after ?? (running[skill] ?? BASE_SCORE),
          isPending: false,
        });
      }
    }

    const rows: SheetSkillRow[] = [...skillRowMap.values(), ...otherRows];
    if (rows.length > 0) {
      groups.push({ planId: r.plan_id, date: r.created_at, lessonId: r.lesson_id ?? null, rows });
    }
  }

  return groups.reverse();
}

// ── SVG helpers ────────────────────────────────────────────────
function skillAngle(i: number) { return -Math.PI / 2 + i * (Math.PI / 3); }

function getPoint(i: number, score: number, axisMin = 0, axisMax = 100) {
  const a = skillAngle(i);
  const fraction = axisMax > axisMin ? (score - axisMin) / (axisMax - axisMin) : 0;
  const r = Math.max(0, Math.min(1, fraction)) * R;
  return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) };
}

function hexPath(r: number): string {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = skillAngle(i);
    return `${(CX + r * Math.cos(a)).toFixed(1)},${(CY + r * Math.sin(a)).toFixed(1)}`;
  });
  return `M${pts.join('L')}Z`;
}

function closedDataPath(scores: number[], axisMin = 0, axisMax = 100): string {
  let path = '';
  scores.forEach((score, i) => {
    const pt = getPoint(i, score, axisMin, axisMax);
    path += (i === 0 ? 'M' : 'L') + `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  });
  return path + 'Z';
}

function computeAxisRange(skillScores: SkillScoreResult[]): { axisMin: number; axisMax: number } {
  const allValues: number[] = skillScores.flatMap(s => [
    s.current ?? BASE_SCORE,
    ...(s.previous !== null ? [s.previous] : []),
  ]);
  const lowest = Math.min(...allValues);
  const highest = Math.max(...allValues);
  const rawMin = Math.max(0, Math.floor((lowest - 0.5) * 2) / 2);
  const rawMax = Math.min(100, Math.ceil((highest + 0.5) * 2) / 2);
  if (rawMax - rawMin < 4) {
    const mid = (rawMin + rawMax) / 2;
    return {
      axisMin: Math.max(0, Math.floor((mid - 2) * 2) / 2),
      axisMax: Math.min(100, Math.ceil((mid + 2) * 2) / 2),
    };
  }
  return { axisMin: rawMin, axisMax: rawMax };
}

// ── Radar Chart ────────────────────────────────────────────────
function HexRadarChart({
  skillScores,
  animPhase,
  hasPrevious,
  onSkillPress,
  axisMin: axisMinProp,
  axisMax: axisMaxProp,
  goalLevel,
  ntrpMode,
}: {
  skillScores: SkillScoreResult[];
  animPhase: number;
  hasPrevious: boolean;
  onSkillPress?: (index: number) => void;
  axisMin?: number;
  axisMax?: number;
  goalLevel?: number | null;
  ntrpMode?: boolean;
}) {
  const computed = computeAxisRange(skillScores);
  const axisMin = axisMinProp ?? computed.axisMin;
  const axisMax = axisMaxProp ?? computed.axisMax;
  const range = axisMax - axisMin;
  const baseVal = ntrpMode ? axisMin : BASE_SCORE;

  const displayCurrent = skillScores.map(s => {
    const target = s.current ?? baseVal;
    const from = s.previous ?? baseVal;
    return from + (target - from) * animPhase;
  });

  const displayPrev = skillScores.map(s => s.previous ?? baseVal);
  const currentPath = closedDataPath(displayCurrent, axisMin, axisMax);
  const prevPath = hasPrevious ? closedDataPath(displayPrev, axisMin, axisMax) : '';
  const goalPath = goalLevel != null
    ? closedDataPath(SKILLS.map(() => goalLevel), axisMin, axisMax)
    : '';

  const ringEntries = ([1 / 3, 2 / 3, 1] as const).map(f => ({
    value: axisMin + f * range,
    r: f * R,
    isOuter: f === 1,
  }));

  function fmtRingVal(v: number) {
    return v % 1 === 0 ? String(Math.round(v)) : v.toFixed(1);
  }

  return (
    <Svg width={SVG_W} height={SVG_H}>
      {/* Grid rings at 1/3, 2/3, 3/3 of axis range */}
      {ringEntries.map(({ value, r, isOuter }, idx) => (
        <G key={idx}>
          <Path d={hexPath(r)} fill="none" stroke={GRID_COLOR} strokeWidth={isOuter ? 1.5 : 1} />
          <SvgText x={CX + 5} y={CY - r + 1} fontSize={8} fill={TEXT_MUTED} textAnchor="start">
            {fmtRingVal(value)}
          </SvgText>
        </G>
      ))}

      {/* Axis lines */}
      {SKILLS.map((_, i) => {
        const pt = getPoint(i, axisMax, axisMin, axisMax);
        return <Line key={i} x1={CX} y1={CY} x2={pt.x} y2={pt.y} stroke={GRID_COLOR} strokeWidth={1} />;
      })}

      {/* Goal polygon (terra dashed, behind everything) */}
      {goalPath ? (
        <Path d={goalPath} fill="none" stroke={TERRA} strokeWidth={1.5} strokeDasharray="6,4" strokeOpacity={0.4} />
      ) : null}

      {/* Previous polygon (gray dashed) */}
      {prevPath ? (
        <Path d={prevPath} fill={TERRA_PREV} stroke="#bbb" strokeWidth={1.5} strokeDasharray="4,3" />
      ) : null}

      {/* Current polygon */}
      <Path d={currentPath} fill={TERRA_FILL} stroke={TERRA} strokeWidth={2.5} />

      {/* Skill labels with score below */}
      {SKILLS.map((name, i) => {
        const a = skillAngle(i);
        const lx = CX + LABEL_R * Math.cos(a);
        const ly = CY + LABEL_R * Math.sin(a);
        const isRated = skillScores[i].rated;
        const align = i === 0 || i === 3 ? 'middle' : i === 1 || i === 2 ? 'start' : 'end';
        const baseY = i === 0 ? ly - 10 : i === 3 ? ly + 8 : ly + 2;
        const rawScore = displayCurrent[i];
        const displayLabel = isRated
          ? (ntrpMode ? rawScore.toFixed(1) : String(Math.round(rawScore)))
          : (ntrpMode ? '—' : '기본 20');

        return (
          <G key={i} onPress={() => onSkillPress?.(i)}>
            <Circle cx={lx} cy={baseY - 2} r={22} fill="transparent" />
            <SvgText
              x={lx} y={baseY}
              textAnchor={align} fontSize={11} fontWeight="600"
              fill={isRated ? TEXT_PRIMARY : TEXT_MUTED}
            >
              {name}
            </SvgText>
            <SvgText
              x={lx} y={baseY + 14}
              textAnchor={align} fontSize={9} fontWeight="600"
              fill={isRated ? TERRA : TEXT_MUTED}
            >
              {displayLabel}
            </SvgText>
          </G>
        );
      })}
    </Svg>
  );
}

// ── Score Info Tooltip ─────────────────────────────────────────
function ScoreInfoTooltip({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  if (!visible) return null;
  return (
    <Pressable style={tip.backdrop} onPress={onClose}>
      <View style={tip.bubble}>
        <Text style={tip.text}>
          모든 기술은 기본 20포인트에서 시작해요.{'\n'}
          코치가 확인한 레슨 기록에 따라{'\n'}향상은 상승, 유지는 그대로,{'\n'}보완 필요는 소폭 하락해요.{'\n'}
          포인트가 높아질수록 상승폭은 작아져요.{'\n\n'}
          {'구간별 향상 포인트:\n'}
          {'0~40점 미만 → +3\n'}
          {'40~60점 미만 → +2\n'}
          {'60~80점 미만 → +1\n'}
          {'80~100점 → +0.5\n\n'}
          공식 실력 등급이나 회원 간 비교가{'\n'}아닌 나의 변화를 기록하는 지표예요.
        </Text>
        <View style={tip.arrow} />
      </View>
    </Pressable>
  );
}

// ── Helpers ────────────────────────────────────────────────────
function getStatusStyle(status: string | null): { label: string; bg: string; text: string } {
  switch (status) {
    case 'improved':  return { label: '향상', bg: '#ECFDF5', text: '#059669' };
    case 'needs_work':
    case 'regressed': return { label: '보완 필요', bg: GOAL_BG, text: TERRA };
    case 'maintained':
    case 'same':      return { label: '유지', bg: '#F4F6F9', text: TEXT_MUTED };
    default:          return { label: '기록중', bg: BG, text: TEXT_MUTED };
  }
}

function statusLabel(status: string | null): string {
  switch (status) {
    case 'improved':  return '향상';
    case 'needs_work':
    case 'regressed': return '보완 필요';
    case 'maintained':
    case 'same':      return '유지';
    default:          return '';
  }
}

function formatDelta(delta: number): string {
  if (delta === 0) return '';
  const abs = Math.abs(delta);
  const str = abs % 1 === 0 ? String(abs) : abs.toFixed(1);
  return delta > 0 ? `+${str}` : `-${str}`;
}

function nextTenPoints(score: number): number | null {
  if (score >= 100) return null;
  const next = Math.floor(score / 10) * 10 + 10;
  return next - score;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatSheetDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

// ── Skill Detail Sheet ─────────────────────────────────────────
function SkillDetailSheet({
  skillScore,
  onClose,
  onViewLesson,
}: {
  skillScore: SkillScoreResult | null;
  onClose: () => void;
  onViewLesson: (lessonId: string | null, planId: string | null) => void;
}) {
  if (!skillScore) return null;
  const st = getStatusStyle(skillScore.status);
  const dStr = formatDelta(skillScore.delta);
  const displayScore = skillScore.current ?? BASE_SCORE;
  const toNext = skillScore.rated && skillScore.current !== null ? nextTenPoints(skillScore.current) : null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={sheet.backdrop} onPress={onClose}>
        <Pressable style={sheet.container} onPress={() => {}}>
          <View style={sheet.handle} />
          <View style={sheet.headerRow}>
            <Text style={sheet.skillName}>{skillScore.skill}</Text>
            {skillScore.rated && skillScore.status && (
              <View style={[sheet.statusBadge, { backgroundColor: st.bg }]}>
                <Text style={[sheet.statusBadgeText, { color: st.text }]}>{st.label}</Text>
              </View>
            )}
          </View>

          <View style={sheet.scoreRow}>
            <Text style={sheet.scoreLabel}>현재 포인트</Text>
            <Text style={sheet.scoreValue}>{displayScore}점</Text>
          </View>

          {dStr ? (
            <View style={sheet.deltaRow}>
              <Text style={sheet.deltaLabel}>최근 변화</Text>
              <Text style={[sheet.deltaValue, { color: skillScore.delta > 0 ? '#059669' : skillScore.delta < 0 ? TERRA : TEXT_MUTED }]}>
                {dStr}점
              </Text>
            </View>
          ) : null}

          {toNext !== null && (
            <Text style={sheet.nextHint}>다음 10포인트 단위까지 {toNext}점 남아 있어요</Text>
          )}

          {skillScore.reason ? (
            <View style={sheet.reasonBox}>
              <Text style={sheet.reasonLabel}>근거</Text>
              <Text style={sheet.reasonText}>{skillScore.reason}</Text>
            </View>
          ) : null}

          {!skillScore.rated && (
            <View style={sheet.unratedBox}>
              <Text style={sheet.unratedText}>아직 이 기술이 포함된 레슨 기록이 없어요.{'\n'}기본 20포인트에서 시작해요.</Text>
            </View>
          )}

          {skillScore.rated && (
            <TouchableOpacity
              style={sheet.lessonBtn}
              onPress={() => { onClose(); onViewLesson(skillScore.lessonId, skillScore.planId); }}
            >
              <Text style={sheet.lessonBtnText}>레슨 기록에서 확인하기</Text>
            </TouchableOpacity>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Changes Bottom Sheet ───────────────────────────────────────
function ChangeDetailRow({ row, isLast }: { row: SheetSkillRow; isLast: boolean }) {
  if (row.isPending) {
    return (
      <View style={[bsRow.row, !isLast && bsRow.rowBorder]}>
        <Text style={bsRow.skillLine}>{row.points[0] || '항목'}</Text>
        <View style={bsRow.pendingBadge}>
          <Text style={bsRow.pendingText}>미반영</Text>
        </View>
      </View>
    );
  }

  const isImproved = row.status === 'improved';
  const isNeedsWork = row.status === 'needs_work' || row.status === 'regressed';
  const isNeutral = !isImproved && !isNeedsWork;
  const dStr = formatDelta(row.delta);
  const statusText = isNeutral ? '유지' : isImproved ? '향상' : '보완 필요';
  const scoreLine = isNeutral
    ? `변동 없음 · ${row.before} → ${row.after}`
    : `${statusText} ${dStr} · ${row.before} → ${row.after}`;
  const badgeBg = isImproved ? '#ECFDF5' : isNeedsWork ? GOAL_BG : '#F4F6F9';
  const badgeColor = isImproved ? '#059669' : isNeedsWork ? TERRA : TEXT_MUTED;

  return (
    <View style={[bsRow.row, !isLast && bsRow.rowBorder]}>
      <View style={bsRow.skillLine2Row}>
        {row.skill && <Text style={bsRow.skillName}>{row.skill}</Text>}
        {row.skill && row.points.length > 0 && <Text style={bsRow.dot}> · </Text>}
        <Text style={bsRow.skillPoint} numberOfLines={2}>{row.points[0]}</Text>
      </View>

      <View style={bsRow.scoreRow}>
        <View style={[bsRow.badge, { backgroundColor: badgeBg }]}>
          <Text style={[bsRow.badgeText, { color: badgeColor }]}>{statusText}</Text>
        </View>
        <Text style={bsRow.scoreLine}>{scoreLine}</Text>
      </View>

      {row.before === BASE_SCORE && row.delta !== 0 && (
        <Text style={bsRow.baseNote}>기본 20점에서 첫 변화가 반영됐어요</Text>
      )}

      {row.reasons.map((reason, i) => (
        <Text key={i} style={bsRow.reason}>{reason}</Text>
      ))}
    </View>
  );
}

function ChangesBottomSheet({
  visible,
  reports,
  onClose,
}: {
  visible: boolean;
  reports: GrowthReport[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [skillFilter, setSkillFilter] = useState<SkillName | 'all'>('all');

  const allGroups = useMemo(() => computeSheetData(reports), [reports]);
  const groups = useMemo(() => {
    if (skillFilter === 'all') return allGroups;
    return allGroups
      .map(g => ({ ...g, rows: g.rows.filter(r => r.skill === skillFilter) }))
      .filter(g => g.rows.length > 0);
  }, [allGroups, skillFilter]);

  if (!visible) return null;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={bs.container}>
        <View style={bs.header}>
          <Text style={bs.title}>이전 대비 변화</Text>
          <TouchableOpacity onPress={onClose} style={bs.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close" size={22} color={TEXT_PRIMARY} />
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={bs.filterScroll}
          contentContainerStyle={bs.filterContent}
        >
          {SKILL_FILTERS.map(f => (
            <TouchableOpacity
              key={f.key}
              style={[bs.filterTab, skillFilter === f.key && bs.filterTabActive]}
              onPress={() => setSkillFilter(f.key)}
            >
              <Text style={[bs.filterText, skillFilter === f.key && bs.filterTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {groups.length === 0 ? (
          <View style={bs.empty}>
            <Ionicons name="analytics-outline" size={40} color={DIVIDER} />
            <Text style={bs.emptyText}>기록이 없어요</Text>
          </View>
        ) : (
          <FlatList
            data={groups}
            keyExtractor={g => g.planId}
            contentContainerStyle={bs.list}
            showsVerticalScrollIndicator={false}
            renderItem={({ item: group }) => (
              <View style={bs.groupCard}>
                <View style={bs.groupDateRow}>
                  <Text style={bs.groupDate}>{formatSheetDate(group.date)}</Text>
                  <TouchableOpacity
                    style={bs.lessonLink}
                    onPress={() => {
                      onClose();
                      if (group.lessonId) {
                        router.push({ pathname: '/lesson-detail', params: { id: group.lessonId } } as never);
                      } else {
                        router.push('/(tabs)/report' as never);
                      }
                    }}
                  >
                    <Text style={bs.lessonLinkText}>레슨 기록 보기</Text>
                    <Ionicons name="chevron-forward" size={12} color={TERRA} />
                  </TouchableOpacity>
                </View>
                {group.rows.map((row, i) => (
                  <ChangeDetailRow key={i} row={row} isLast={i === group.rows.length - 1} />
                ))}
              </View>
            )}
            ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            ListFooterComponent={<View style={{ height: 60 }} />}
          />
        )}
      </View>
    </Modal>
  );
}

// ── Snapshot Change Summary ────────────────────────────────────
function SnapshotChangeSummary({
  snapshot,
}: {
  snapshot: SnapshotState;
}) {
  const knownChanges = snapshot.changes.filter(c => c.skill !== null);

  if (knownChanges.length === 0) {
    return (
      <View style={styles.snapContainer}>
        <Text style={styles.snapEmpty}>이 기록에 기술별 비교 데이터가 없어요</Text>
      </View>
    );
  }

  return (
    <View style={styles.snapContainer}>
      {knownChanges.map((c, i) => {
        if (c.isPending) {
          return (
            <View key={i} style={[styles.snapRow, i < knownChanges.length - 1 && styles.snapRowBorder]}>
              <Text style={styles.snapSkill}>{c.skill}</Text>
              <Text style={styles.snapPending}>점수 반영 전</Text>
            </View>
          );
        }
        const isNeutral = c.delta === 0;
        const isImproved = c.delta > 0;
        const absD = Math.abs(c.delta);
        const dStr = absD === 0 ? '' : `${c.delta > 0 ? '+' : '-'}${absD % 1 === 0 ? absD : absD.toFixed(1)}`;
        const scoreText = isNeutral ? '유지 · 변동 없음' : `${dStr} · ${c.before} → ${c.after}`;
        const textColor = isImproved ? '#059669' : isNeutral ? TEXT_MUTED : TERRA;

        return (
          <View key={i} style={[styles.snapRow, i < knownChanges.length - 1 && styles.snapRowBorder]}>
            <Text style={styles.snapSkill}>{c.skill}</Text>
            <Text style={[styles.snapChange, { color: textColor }]}>{scoreText}</Text>
          </View>
        );
      })}
    </View>
  );
}

// ── Growth Balance Card ────────────────────────────────────────
export function GrowthBalanceCard({
  reports,
  hasReports = false,
}: {
  reports: GrowthReport[];
  hasReports?: boolean;
}) {
  const router = useRouter();
  const [selectedChipIdx, setSelectedChipIdx] = useState(-1);
  const [animPhase, setAnimPhase] = useState(1);
  const [showInfo, setShowInfo] = useState(false);
  const [selectedSkillIdx, setSelectedSkillIdx] = useState<number | null>(null);
  const animRef = useRef<number | null>(null);
  const timelineRef = useRef<ScrollView>(null);

  const snapshots = useMemo(() => computeHistorySnapshots(reports), [reports]);
  const chipItems = useMemo(() => [...snapshots].reverse(), [snapshots]); // oldest first

  const resolvedChipIdx = chipItems.length > 0
    ? (selectedChipIdx >= 0 && selectedChipIdx < chipItems.length ? selectedChipIdx : chipItems.length - 1)
    : -1;
  const selectedSnapshot = chipItems[resolvedChipIdx] ?? null;

  const chipLabels = useMemo(() => {
    const dateTotals: Record<string, number> = {};
    for (const s of chipItems) { const dk = s.date.split('T')[0]; dateTotals[dk] = (dateTotals[dk] ?? 0) + 1; }
    const dateOrders: Record<string, number> = {};
    return chipItems.map(s => {
      const dk = s.date.split('T')[0];
      dateOrders[dk] = (dateOrders[dk] ?? 0) + 1;
      const d = new Date(s.date);
      const lbl = `${d.getMonth() + 1}/${d.getDate()}`;
      return dateTotals[dk] > 1 ? `${lbl} (${dateOrders[dk]})` : lbl;
    });
  }, [chipItems]);

  const displaySkillScores: SkillScoreResult[] = useMemo(() => {
    if (!selectedSnapshot) {
      return SKILLS.map(skill => ({ skill, current: null, previous: null, delta: 0, rated: false, status: null, reason: null, planId: null, lessonId: null }));
    }
    return SKILLS.map(skill => {
      const after = selectedSnapshot.afterScores[skill] ?? null;
      const before = selectedSnapshot.beforeScores[skill] ?? null;
      const delta = after !== null ? (after - (before ?? BASE_SCORE)) : 0;
      return { skill, current: after, previous: before, delta, rated: after !== null, status: null, reason: null, planId: null, lessonId: null };
    });
  }, [selectedSnapshot]);

  useEffect(() => {
    if (chipItems.length === 0) return;
    if (animRef.current != null) cancelAnimationFrame(animRef.current);
    let cancelled = false;
    setAnimPhase(0);
    const start = Date.now(), dur = 450;
    const step = () => {
      if (cancelled) return;
      const t = Math.min((Date.now() - start) / dur, 1);
      setAnimPhase(1 - Math.pow(1 - t, 3));
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else animRef.current = null;
    };
    animRef.current = requestAnimationFrame(step);
    return () => { cancelled = true; if (animRef.current != null) cancelAnimationFrame(animRef.current); };
  }, [resolvedChipIdx]);

  useEffect(() => {
    if (chipItems.length > 0) {
      setTimeout(() => timelineRef.current?.scrollToEnd({ animated: false }), 50);
    }
  }, [chipItems.length]);

  const hasPrevious = chipItems.length > 0;

  const sinceText = useMemo(() => {
    if (reports.length === 0) return null;
    const oldest = reports.reduce((a, b) =>
      new Date(a.created_at) < new Date(b.created_at) ? a : b
    );
    const days = Math.floor((Date.now() - new Date(oldest.created_at).getTime()) / 86400000);
    if (days <= 0) return '오늘 첫 기록';
    return `첫 기록부터 ${days}일째`;
  }, [reports]);

  const goodItem = useMemo(() => {
    if (reports.length === 0) return null;
    const latest = reports[0];
    const improved = latest.lesson_comparison?.find(c => c.status === 'improved');
    if (improved) {
      return {
        skill: improved.skill ? (SKILL_EN_TO_KO[improved.skill] ?? null) : null,
        desc: improved.point || improved.reason || '',
      };
    }
    const ach = latest.achievements?.[0];
    if (ach) return { skill: null as SkillName | null, desc: ach };
    return null;
  }, [reports]);

  const weakItem = useMemo(() => {
    if (reports.length === 0) return null;
    const latest = reports[0];
    const weak = latest.lesson_comparison?.find(
      c => c.status === 'needs_work' || c.status === 'regressed'
    );
    if (weak) {
      return {
        skill: weak.skill ? (SKILL_EN_TO_KO[weak.skill] ?? null) : null,
        statusLabel: weak.status === 'needs_work' ? '개선 필요' : '퇴보',
        desc: weak.point || weak.reason || '',
      };
    }
    const imp = toLines(latest.improvement_points_raw ?? null)[0];
    if (imp) return { skill: null as SkillName | null, statusLabel: '', desc: imp };
    return null;
  }, [reports]);

  const drillItems = useMemo(() =>
    reports.length > 0 ? toLines(reports[0].next_goals_raw ?? null).slice(0, 3) : [],
  [reports]);

  const drillSource = useMemo(() => {
    if (reports.length === 0) return null;
    const d = new Date(reports[0].created_at);
    return `${d.getMonth() + 1}/${d.getDate()} 리포트 요약`;
  }, [reports]);

  return (
    <>
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View>
          <Text style={styles.cardTitle}>나의 성장 밸런스</Text>
          {sinceText && <Text style={styles.cardSince}>{sinceText}</Text>}
        </View>
        <TouchableOpacity
          style={styles.infoBtn}
          onPress={() => setShowInfo(v => !v)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="information-circle-outline" size={18} color={TEXT_MUTED} />
          <Text style={styles.infoBtnText}>점수 안내</Text>
        </TouchableOpacity>
      </View>

      <SkillDetailSheet
        skillScore={selectedSkillIdx !== null ? displaySkillScores[selectedSkillIdx] : null}
        onClose={() => setSelectedSkillIdx(null)}
        onViewLesson={(lessonId, planId) => {
          if (lessonId) router.push({ pathname: '/lesson-detail', params: { id: lessonId } } as never);
          else router.push({ pathname: '/(tabs)/report' } as never);
        }}
      />

      <ScoreInfoTooltip visible={showInfo} onClose={() => setShowInfo(false)} />

      <HexRadarChart
        skillScores={displaySkillScores}
        animPhase={animPhase}
        hasPrevious={hasPrevious}
        onSkillPress={(i) => setSelectedSkillIdx(i)}
      />

      {hasPrevious && (
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={styles.legendLineTerra} />
            <Text style={styles.legendText}>선택 기록 반영 후</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={styles.legendLinePrev} />
            <Text style={styles.legendText}>반영 전</Text>
          </View>
        </View>
      )}

      {chipItems.length === 0 ? (
        <View style={styles.emptyChart}>
          <Text style={styles.emptyChartText}>
            {hasReports
              ? '레슨 기록은 도착했어요.\n기술별 비교 근거가 쌓이면 포인트에 반영돼요'
              : '첫 레슨 기록부터 나의 변화가 쌓여요'}
          </Text>
        </View>
      ) : (
        <View style={styles.timelineSection}>
          <ScrollView
            ref={timelineRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.timelineContent}
          >
            {chipItems.map((s, i) => {
              const isSelected = i === resolvedChipIdx;
              return (
                <TouchableOpacity
                  key={s.planId}
                  style={[styles.timelineChip, isSelected && styles.timelineChipActive]}
                  onPress={() => setSelectedChipIdx(i)}
                >
                  <Text style={[styles.timelineChipText, isSelected && styles.timelineChipTextActive]}>
                    {chipLabels[i]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {selectedSnapshot && (
            <SnapshotChangeSummary
              snapshot={selectedSnapshot}
            />
          )}
        </View>
      )}

      <View style={styles.guideRow}>
        <Ionicons name="leaf-outline" size={13} color={TEXT_MUTED} />
        <Text style={styles.guideText}>레슨 기록마다 나의 변화를 쌓아가요</Text>
      </View>
    </View>

    {(goodItem || weakItem) && (
      <View style={styles.insightRow2Col}>
        {goodItem && (
          <View style={styles.insightCol}>
            <Text style={styles.insightColTitle}>좋아진 점</Text>
            <View style={styles.insightColCard}>
              {goodItem.skill && (
                <Text style={styles.insightSkillName}>{goodItem.skill}</Text>
              )}
              {goodItem.desc ? (
                <Text style={styles.insightDesc}>{goodItem.desc}</Text>
              ) : null}
            </View>
          </View>
        )}
        {weakItem && (
          <View style={styles.insightCol}>
            <Text style={[styles.insightColTitle, { color: TERRA }]}>보완할 점</Text>
            <View style={[styles.insightColCard, styles.insightColCardWeak]}>
              {weakItem.skill ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.insightSkillName}>{weakItem.skill}</Text>
                  {weakItem.statusLabel ? (
                    <Text style={styles.insightStatusText}>{weakItem.statusLabel}</Text>
                  ) : null}
                </View>
              ) : null}
              {weakItem.desc ? (
                <Text style={styles.insightDesc}>{weakItem.desc}</Text>
              ) : null}
            </View>
          </View>
        )}
      </View>
    )}

    {drillItems.length > 0 && (
      <>
        <View style={styles.drillTitleRow}>
          <Text style={styles.drillTitle}>
            {weakItem?.skill ? `${weakItem.skill} 보완 연습 드릴` : '보완 연습 드릴'}
          </Text>
          {drillSource ? <Text style={styles.drillSource}>{drillSource}</Text> : null}
        </View>
        <View style={styles.drillCard}>
          {drillItems.map((drill, i) => (
            <View
              key={i}
              style={[styles.drillItem, i < drillItems.length - 1 && styles.drillItemBorder]}
            >
              <View style={styles.drillNum}>
                <Text style={styles.drillNumText}>{i + 1}</Text>
              </View>
              <Text style={styles.drillText}>{drill}</Text>
            </View>
          ))}
        </View>
      </>
    )}
  </>
  );
}

// ── Recent Changes Card ────────────────────────────────────────
export function RecentChangesCard({
  changeEvents,
  reports,
}: {
  changeEvents: SkillChangeEvent[];
  reports: GrowthReport[];
}) {
  const router = useRouter();
  const [showSheet, setShowSheet] = useState(false);
  const shown = changeEvents.slice(0, 3);

  if (shown.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>이전 대비 변화</Text>
        <Text style={styles.changeEmptyText}>아직 비교할 기록이 없어요</Text>
      </View>
    );
  }

  const latestNextGoals = toLines(reports[0]?.next_goals_raw ?? null);

  return (
    <View style={styles.card}>
      <View style={styles.changeCardHeader}>
        <Text style={styles.cardTitle}>이전 대비 변화</Text>
        <TouchableOpacity onPress={() => setShowSheet(true)}>
          <Text style={styles.seeAllText}>전체 보기 ›</Text>
        </TouchableOpacity>
      </View>

      {shown.map((ev, i) => {
        const st = getStatusStyle(ev.status);
        const dStr = formatDelta(ev.delta);
        const noComparison = ev.status === 'maintained' || ev.status === 'same';
        return (
          <TouchableOpacity
            key={i}
            style={[styles.changeRow, i < shown.length - 1 && styles.changeRowBorder]}
            onPress={() => {
              if (ev.lessonId) {
                router.push({ pathname: '/lesson-detail', params: { id: ev.lessonId } } as never);
              } else {
                router.push({ pathname: '/(tabs)/report' } as never);
              }
            }}
            activeOpacity={0.75}
          >
            <View style={styles.changeMain}>
              <View style={styles.changeTopRow}>
                <Text style={styles.changeDate}>{formatDate(ev.date)}</Text>
                <Text style={styles.changeSkill}>{ev.skill}</Text>
                <View style={[styles.changeBadge, { backgroundColor: st.bg }]}>
                  <Text style={[styles.changeBadgeText, { color: st.text }]}>
                    {statusLabel(ev.status)}{dStr ? ` ${dStr}` : ''}
                  </Text>
                </View>
              </View>
              {ev.reason ? (
                <Text style={styles.changeReason} numberOfLines={1}>{ev.reason}</Text>
              ) : noComparison ? (
                <Text style={styles.motivationText}>배운 감각을 꾸준히 이어가고 있어요</Text>
              ) : ev.status === 'needs_work' || ev.status === 'regressed' ? (
                <Text style={styles.motivationText}>다음 레슨에서 함께 다듬어봐요</Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={15} color={DIVIDER} />
          </TouchableOpacity>
        );
      })}

      {latestNextGoals.length > 0 && (
        <View style={styles.nextGoalBox}>
          <View style={styles.nextGoalHeader}>
            <Ionicons name="locate-outline" size={13} color={TERRA} />
            <Text style={styles.nextGoalTitle}>다음 레슨에서 이어갈 목표</Text>
          </View>
          <Text style={styles.nextGoalText} numberOfLines={2}>{latestNextGoals[0]}</Text>
        </View>
      )}

      <ChangesBottomSheet
        visible={showSheet}
        reports={reports}
        onClose={() => setShowSheet(false)}
      />
    </View>
  );
}

// Legacy export for older callers
export function RecentSkillChanges({
  skillScores,
  latestNextGoals,
}: {
  skillScores: SkillScoreResult[];
  latestNextGoals: string[];
}) {
  const router = useRouter();
  const changed = skillScores.filter(s => s.status !== null && s.planId !== null);
  if (changed.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>최근 변화</Text>
      {changed.map((s, i) => {
        const st = getStatusStyle(s.status);
        const dStr = formatDelta(s.delta);
        return (
          <TouchableOpacity
            key={s.skill}
            style={[styles.changeRow, i < changed.length - 1 && styles.changeRowBorder]}
            onPress={() => s.planId && router.push({ pathname: '/(tabs)/report' } as never)}
            activeOpacity={0.75}
          >
            <View style={styles.changeMain}>
              <View style={styles.changeTopRow}>
                <Text style={styles.changeSkill}>{s.skill}</Text>
                {dStr ? (
                  <View style={[styles.changeBadge, { backgroundColor: st.bg }]}>
                    <Text style={[styles.changeBadgeText, { color: st.text }]}>{dStr}</Text>
                  </View>
                ) : null}
              </View>
              {s.reason ? <Text style={styles.changeReason} numberOfLines={2}>{s.reason}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={15} color={DIVIDER} />
          </TouchableOpacity>
        );
      })}
      {latestNextGoals.length > 0 && (
        <View style={styles.nextGoalBox}>
          <View style={styles.nextGoalHeader}>
            <Ionicons name="locate-outline" size={13} color={TERRA} />
            <Text style={styles.nextGoalTitle}>다음 레슨에서 이어갈 목표</Text>
          </View>
          <Text style={styles.nextGoalText} numberOfLines={3}>{latestNextGoals[0]}</Text>
        </View>
      )}
    </View>
  );
}

// ── Insights Card ──────────────────────────────────────────────
export function InsightsCard({ reports }: { reports: GrowthReport[] }) {
  const recent = reports.slice(0, 5);
  const goodPoints: string[] = [];
  const improvePoints: string[] = [];
  const goals: string[] = [];

  for (const r of recent) {
    if (r.achievements) {
      r.achievements.forEach(a => { if (!goodPoints.includes(a)) goodPoints.push(a); });
    }
    const imp = toLines(r.improvement_points_raw ?? null);
    imp.forEach(p => { if (!improvePoints.includes(p)) improvePoints.push(p); });
    const ng = toLines(r.next_goals_raw ?? null);
    ng.forEach(g => { if (!goals.includes(g)) goals.push(g); });
  }

  const hasContent = goodPoints.length > 0 || improvePoints.length > 0 || goals.length > 0;
  if (!hasContent) return null;

  return (
    <View style={styles.insightCard}>
      <Text style={styles.insightTitle}>핵심 인사이트</Text>

      {goodPoints.length > 0 && (
        <View style={styles.insightSection}>
          <View style={styles.insightSectionHead}>
            <Ionicons name="checkmark-circle-outline" size={14} color={TERRA} />
            <Text style={styles.insightSectionLabel}>최근 좋아진 점</Text>
          </View>
          {goodPoints.slice(0, 2).map((p, i) => (
            <Text key={i} style={styles.insightText} numberOfLines={2}>{p}</Text>
          ))}
        </View>
      )}

      {improvePoints.length > 0 && (
        <View style={styles.insightSection}>
          <View style={styles.insightSectionHead}>
            <Ionicons name="construct-outline" size={14} color={TERRA} />
            <Text style={styles.insightSectionLabel}>이어서 다듬을 점</Text>
          </View>
          {improvePoints.slice(0, 2).map((p, i) => (
            <Text key={i} style={styles.insightText} numberOfLines={2}>{p}</Text>
          ))}
        </View>
      )}

      {goals.length > 0 && (
        <View style={styles.insightSection}>
          <View style={styles.insightSectionHead}>
            <Ionicons name="locate-outline" size={14} color={TERRA} />
            <Text style={styles.insightSectionLabel}>다음 레슨 목표</Text>
          </View>
          <Text style={styles.insightText} numberOfLines={2}>{goals[0]}</Text>
        </View>
      )}
    </View>
  );
}

// ── NTRP Radar Card ───────────────────────────────────────────
type NtrpStrokeRow = {
  stroke: string;
  level: number;
  source: string;
  certified_at: string;
};

const KO_TO_EN: Record<SkillName, string> = {
  '포핸드': 'forehand', '백핸드': 'backhand',
  '서브': 'serve', '발리': 'volley',
  '풋워크': 'footwork', '랠리': 'rally',
};

export function NtrpRadarCard({ memberId }: { memberId?: string }) {
  const [loading, setLoading] = useState(true);
  const [strokeLevels, setStrokeLevels] = useState<NtrpStrokeRow[]>([]);
  const [prevLevels, setPrevLevels] = useState<Partial<Record<string, number>>>({});
  const [goalNtrp, setGoalNtrp] = useState<number | null>(null);
  const [animPhase, setAnimPhase] = useState(0);
  const animRef = useRef<number | null>(null);

  const load = useCallback(async (mId: string) => {
    setLoading(true);
    const [levelsRes, snapshotsRes, goalRes] = await Promise.all([
      (supabase as any)
        .from('member_stroke_levels')
        .select('stroke, level, source, certified_at')
        .eq('member_id', mId),
      (supabase as any)
        .from('member_level_snapshots')
        .select('snapshot_date, levels')
        .eq('member_id', mId)
        .order('snapshot_date', { ascending: false })
        .limit(1),
      (supabase as any)
        .from('member_goals')
        .select('target_ntrp')
        .eq('member_id', mId)
        .maybeSingle(),
    ]);
    setStrokeLevels((levelsRes.data ?? []) as NtrpStrokeRow[]);
    const snap = snapshotsRes.data?.[0];
    setPrevLevels(snap ? (snap.levels as Record<string, number>) : {});
    setGoalNtrp(goalRes.data?.target_ntrp != null ? Number(goalRes.data.target_ntrp) : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!memberId) { setLoading(false); return; }
    load(memberId);
  }, [memberId, load]);

  useEffect(() => {
    if (strokeLevels.length === 0) return;
    if (animRef.current != null) cancelAnimationFrame(animRef.current);
    let cancelled = false;
    setAnimPhase(0);
    const start = Date.now(), dur = 500;
    const step = () => {
      if (cancelled) return;
      const t = Math.min((Date.now() - start) / dur, 1);
      setAnimPhase(1 - Math.pow(1 - t, 3));
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else animRef.current = null;
    };
    animRef.current = requestAnimationFrame(step);
    return () => { cancelled = true; if (animRef.current != null) cancelAnimationFrame(animRef.current); };
  }, [strokeLevels.length]);

  const skillScores: SkillScoreResult[] = useMemo(() => {
    return SKILLS.map(koName => {
      const enKey = KO_TO_EN[koName];
      const row = strokeLevels.find(r => r.stroke === enKey);
      const prevLevel = enKey && prevLevels[enKey] != null ? Number(prevLevels[enKey]) : null;
      const current = row ? Number(row.level) : null;
      return {
        skill: koName,
        current,
        previous: prevLevel,
        delta: current !== null && prevLevel !== null ? current - prevLevel : 0,
        rated: !!row,
        status: null,
        reason: null,
        planId: null,
        lessonId: null,
      };
    });
  }, [strokeLevels, prevLevels]);

  const sinceText = useMemo(() => {
    if (strokeLevels.length === 0) return null;
    const oldest = strokeLevels.reduce((a, b) =>
      new Date(a.certified_at) < new Date(b.certified_at) ? a : b
    );
    const days = Math.floor((Date.now() - new Date(oldest.certified_at).getTime()) / 86400000);
    if (days <= 0) return '오늘 첫 기록';
    return `첫 기록부터 ${days}일째`;
  }, [strokeLevels]);

  const isCoachCertified = strokeLevels.some(r =>
    r.source === 'coach_initial' || r.source === 'coach_edited' || r.source === 'coach_confirmed'
  );
  const hasPrevSnapshot = Object.keys(prevLevels).length > 0;

  if (loading) {
    return (
      <View style={ntrpStyles.card}>
        <ActivityIndicator color={TERRA} style={{ padding: 24 }} />
      </View>
    );
  }

  if (strokeLevels.length === 0) {
    return (
      <View style={ntrpStyles.card}>
        <Text style={ntrpStyles.title}>NTRP 성장 기록</Text>
        <View style={ntrpStyles.empty}>
          <Ionicons name="analytics-outline" size={36} color={DIVIDER} />
          <Text style={ntrpStyles.emptyText}>코치가 초기 레벨을 설정하면{'\n'}여기에 나타나요</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={ntrpStyles.card}>
      <View style={ntrpStyles.headerRow}>
        <View>
          <Text style={ntrpStyles.title}>NTRP 성장 기록</Text>
          {sinceText && <Text style={ntrpStyles.since}>{sinceText}</Text>}
        </View>
        {isCoachCertified && (
          <View style={ntrpStyles.certBadge}>
            <Ionicons name="checkmark-circle" size={13} color={TERRA} />
            <Text style={ntrpStyles.certText}>코치 인증</Text>
          </View>
        )}
      </View>

      <HexRadarChart
        skillScores={skillScores}
        animPhase={animPhase}
        hasPrevious={hasPrevSnapshot}
        axisMin={1.0}
        axisMax={5.0}
        goalLevel={goalNtrp}
        ntrpMode
      />

      <View style={ntrpStyles.legendRow}>
        <View style={ntrpStyles.legendItem}>
          <View style={ntrpStyles.legendLineTerra} />
          <Text style={ntrpStyles.legendText}>현재</Text>
        </View>
        {hasPrevSnapshot && (
          <View style={ntrpStyles.legendItem}>
            <View style={ntrpStyles.legendLinePrev} />
            <Text style={ntrpStyles.legendText}>1달 전</Text>
          </View>
        )}
        {goalNtrp != null && (
          <View style={ntrpStyles.legendItem}>
            <View style={ntrpStyles.legendLineGoal} />
            <Text style={ntrpStyles.legendText}>목표 {goalNtrp.toFixed(1)}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
  card: {
    backgroundColor: CARD_WHITE, borderRadius: 20, padding: 20,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row', alignItems: 'flex-start',
    justifyContent: 'space-between', marginBottom: 4,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: TEXT_PRIMARY },
  cardSince: { fontSize: 11, color: TEXT_MUTED, marginTop: 2 },
  progressSmall: { fontSize: 11, fontWeight: '600', color: TEXT_MUTED, marginTop: 2 },
  infoBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: BG, borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  infoBtnText: { fontSize: 12, color: TEXT_MUTED, fontWeight: '500' },
  emptyChart: { alignItems: 'center', paddingVertical: 16 },
  emptyChartText: { fontSize: 14, color: TEXT_MUTED, textAlign: 'center', lineHeight: 22 },
  legendRow: { flexDirection: 'row', gap: 16, justifyContent: 'center', marginTop: 4, marginBottom: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendLineTerra: { width: 20, height: 2.5, backgroundColor: TERRA, borderRadius: 2 },
  legendLinePrev: {
    width: 20, height: 2, backgroundColor: '#bbb', borderRadius: 2,
    borderStyle: 'dashed', borderWidth: 1, borderColor: '#bbb',
  },
  legendText: { fontSize: 11, color: TEXT_MUTED },
  scoreList: { marginTop: 10, gap: 0 },
  scoreListRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: DIVIDER,
  },
  scoreListSkill: { fontSize: 14, fontWeight: '700', color: TEXT_PRIMARY },
  scoreListRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreListBadge: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  scoreListBadgeText: { fontSize: 11, fontWeight: '700' },
  scoreListVal: { fontSize: 13, fontWeight: '700', color: TERRA, textAlign: 'right' },
  scoreListBase: { fontSize: 12, color: TEXT_MUTED, textAlign: 'right' },
  scoreListHint: { fontSize: 10, color: TEXT_MUTED, textAlign: 'right', marginTop: 1 },
  guideRow: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: DIVIDER,
  },
  guideText: { fontSize: 12, color: TEXT_MUTED },
  timelineSection: { marginTop: 10 },
  timelineContent: { paddingVertical: 4, gap: 8, flexDirection: 'row' },
  timelineChip: {
    paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: BG, borderRadius: 20,
    borderWidth: 1, borderColor: DIVIDER,
  },
  timelineChipActive: { backgroundColor: TERRA, borderColor: TERRA },
  timelineChipText: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  timelineChipTextActive: { color: '#fff' },
  snapContainer: { marginTop: 10, backgroundColor: BG, borderRadius: 14, padding: 14 },
  snapEmpty: { fontSize: 13, color: TEXT_MUTED, textAlign: 'center', paddingVertical: 8 },
  snapRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  snapRowBorder: { borderBottomWidth: 1, borderBottomColor: DIVIDER },
  snapSkill: { fontSize: 14, fontWeight: '700', color: TEXT_PRIMARY },
  snapChange: { fontSize: 13, fontWeight: '600' },
  snapPending: { fontSize: 13, color: TEXT_MUTED, fontStyle: 'italic' },
  snapViewBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 4, marginTop: 10, paddingVertical: 10,
    backgroundColor: CARD_WHITE, borderRadius: 10,
    borderWidth: 1, borderColor: DIVIDER,
  },
  snapViewBtnText: { fontSize: 13, fontWeight: '600', color: TERRA },
  changeEmptyText: { fontSize: 13, color: TEXT_MUTED, marginTop: 10, textAlign: 'center', paddingVertical: 8 },
  changeCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  seeAllText: { fontSize: 13, color: TERRA, fontWeight: '700' },
  changeRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 8 },
  changeRowBorder: { borderBottomWidth: 1, borderBottomColor: DIVIDER },
  changeMain: { flex: 1, gap: 4 },
  changeTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  changeDate: { fontSize: 12, color: TEXT_MUTED, fontWeight: '500', minWidth: 32 },
  changeSkill: { fontSize: 14, fontWeight: '700', color: TEXT_PRIMARY, flex: 1 },
  changeBadge: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  changeBadgeText: { fontSize: 11, fontWeight: '700' },
  changeReason: { fontSize: 13, color: TEXT_MUTED, lineHeight: 18 },
  motivationText: { fontSize: 12, color: TEXT_MUTED, fontStyle: 'italic' },
  nextGoalBox: { backgroundColor: GOAL_BG, borderRadius: 12, padding: 14, marginTop: 12, gap: 6 },
  nextGoalHeader: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nextGoalTitle: { fontSize: 12, fontWeight: '700', color: TERRA },
  nextGoalText: { fontSize: 14, color: TEXT_PRIMARY, lineHeight: 21 },
  insightCard: { backgroundColor: GOAL_BG, borderRadius: 20, padding: 20, gap: 0 },
  insightTitle: { fontSize: 16, fontWeight: '700', color: TEXT_PRIMARY, marginBottom: 12 },
  insightSection: { marginBottom: 14 },
  insightSectionHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 },
  insightSectionLabel: { fontSize: 13, fontWeight: '600', color: TERRA },
  insightText: { fontSize: 14, color: TEXT_PRIMARY, lineHeight: 21, marginBottom: 2 },
  insightRow2Col: { flexDirection: 'row', gap: 10, marginTop: 14 },
  insightCol: { flex: 1, gap: 8 },
  insightColTitle: { fontSize: 16, fontWeight: '700', color: TEXT_PRIMARY, marginLeft: 2 },
  insightColCard: {
    flex: 1, backgroundColor: CARD_WHITE, borderRadius: 16, padding: 14, gap: 6,
    shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  insightColCardWeak: { borderWidth: 1.5, borderColor: '#E7C9B9' },
  insightSkillName: { fontSize: 18, fontWeight: '700', color: TEXT_PRIMARY },
  insightStatusText: { fontSize: 14, color: TEXT_MUTED },
  insightDesc: { fontSize: 12, lineHeight: 18, color: '#4A3F38' },
  drillTitleRow: {
    flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between',
    paddingHorizontal: 2, marginBottom: 8, marginTop: 14,
  },
  drillTitle: { fontSize: 16, fontWeight: '700', color: TEXT_PRIMARY },
  drillSource: { fontSize: 11, color: TEXT_MUTED },
  drillCard: {
    backgroundColor: CARD_WHITE, borderRadius: 16, padding: 16, gap: 0,
    shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  drillItem: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 8 },
  drillItemBorder: { borderBottomWidth: 1, borderBottomColor: DIVIDER },
  drillNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: GOAL_BG, alignItems: 'center', justifyContent: 'center' },
  drillNumText: { fontSize: 13, fontWeight: '700', color: TERRA },
  drillText: { flex: 1, fontSize: 14, color: TEXT_PRIMARY, lineHeight: 20 },
});

const tip = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10 },
  bubble: {
    position: 'absolute', top: 56, right: 0,
    backgroundColor: TEXT_PRIMARY, borderRadius: 12, padding: 14, maxWidth: 260,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 8, zIndex: 20,
  },
  text: { fontSize: 11, color: '#fff', lineHeight: 18 },
  arrow: {
    position: 'absolute', top: -6, right: 36, width: 0, height: 0,
    borderLeftWidth: 6, borderRightWidth: 6, borderBottomWidth: 6,
    borderLeftColor: 'transparent', borderRightColor: 'transparent',
    borderBottomColor: TEXT_PRIMARY,
  },
});

const sheet = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  container: {
    backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 24, paddingBottom: 44,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 }, elevation: 10,
  },
  handle: { width: 40, height: 5, backgroundColor: '#E0E0E0', borderRadius: 3, alignSelf: 'center', marginBottom: 20 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  skillName: { fontSize: 20, fontWeight: '800', color: TEXT_PRIMARY },
  statusBadge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  statusBadgeText: { fontSize: 12, fontWeight: '700' },
  scoreRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: BG, borderRadius: 14, padding: 16, marginBottom: 10,
  },
  scoreLabel: { fontSize: 14, color: TEXT_MUTED, fontWeight: '500' },
  scoreValue: { fontSize: 24, fontWeight: '800', color: TERRA },
  deltaRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 4, marginBottom: 8,
  },
  deltaLabel: { fontSize: 14, color: TEXT_MUTED },
  deltaValue: { fontSize: 15, fontWeight: '700' },
  nextHint: { fontSize: 12, color: TEXT_MUTED, marginBottom: 14, paddingHorizontal: 4 },
  reasonBox: { backgroundColor: BG, borderRadius: 12, padding: 14, marginVertical: 10 },
  reasonLabel: { fontSize: 11, fontWeight: '700', color: TEXT_MUTED, marginBottom: 6 },
  reasonText: { fontSize: 14, color: TEXT_PRIMARY, lineHeight: 21 },
  unratedBox: { backgroundColor: BG, borderRadius: 12, padding: 14, marginVertical: 10 },
  unratedText: { fontSize: 14, color: TEXT_MUTED, lineHeight: 21, textAlign: 'center' },
  lessonBtn: { backgroundColor: TERRA, borderRadius: 16, padding: 18, alignItems: 'center', marginTop: 16 },
  lessonBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});

const bs = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 56, paddingBottom: 14,
    backgroundColor: CARD_WHITE, borderBottomWidth: 1, borderBottomColor: DIVIDER,
  },
  title: { fontSize: 18, fontWeight: '800', color: TEXT_PRIMARY },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
  filterScroll: { flexGrow: 0, backgroundColor: CARD_WHITE },
  filterContent: { paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', gap: 8 },
  filterTab: {
    paddingHorizontal: 14, paddingVertical: 7,
    backgroundColor: BG, borderRadius: 20, borderWidth: 1, borderColor: DIVIDER,
  },
  filterTabActive: { backgroundColor: TERRA, borderColor: TERRA },
  filterText: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  filterTextActive: { color: '#fff' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  emptyText: { fontSize: 15, color: TEXT_MUTED },
  list: { paddingHorizontal: 16, paddingTop: 12 },
  groupCard: {
    backgroundColor: CARD_WHITE, borderRadius: 16, padding: 16,
    shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  groupDateRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: DIVIDER,
  },
  groupDate: { fontSize: 13, fontWeight: '800', color: TEXT_PRIMARY },
  lessonLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  lessonLinkText: { fontSize: 12, fontWeight: '600', color: TERRA },
});

const bsRow = StyleSheet.create({
  row: { paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: DIVIDER },
  skillLine: { fontSize: 14, fontWeight: '600', color: TEXT_MUTED, marginBottom: 4 },
  skillLine2Row: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 6 },
  skillName: { fontSize: 13, fontWeight: '800', color: TEXT_PRIMARY },
  dot: { fontSize: 13, color: TEXT_MUTED },
  skillPoint: { fontSize: 13, color: TEXT_MUTED, flex: 1 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  scoreLine: { fontSize: 12, fontWeight: '600', color: TEXT_PRIMARY },
  baseNote: { fontSize: 11, color: TEXT_MUTED, fontStyle: 'italic', marginBottom: 2 },
  reason: { fontSize: 13, color: TEXT_MUTED, lineHeight: 19, marginTop: 2 },
  pendingBadge: {
    alignSelf: 'flex-start', backgroundColor: '#F4F6F9',
    borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginTop: 4,
  },
  pendingText: { fontSize: 11, fontWeight: '700', color: TEXT_MUTED },
});

const ntrpStyles = StyleSheet.create({
  card: {
    backgroundColor: CARD_WHITE, borderRadius: 20, padding: 20,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  headerRow: {
    flexDirection: 'row', alignItems: 'flex-start',
    justifyContent: 'space-between', marginBottom: 4,
  },
  title: { fontSize: 16, fontWeight: '700', color: TEXT_PRIMARY },
  since: { fontSize: 11, color: TEXT_MUTED, marginTop: 2 },
  certBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: GOAL_BG, borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  certText: { fontSize: 12, color: TERRA, fontWeight: '600' },
  legendRow: { flexDirection: 'row', gap: 16, justifyContent: 'center', marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendLineTerra: { width: 20, height: 2.5, backgroundColor: TERRA, borderRadius: 2 },
  legendLinePrev: { width: 20, height: 2, backgroundColor: '#bbb', borderRadius: 2 },
  legendLineGoal: { width: 20, height: 2, backgroundColor: TERRA, borderRadius: 2, opacity: 0.4 },
  legendText: { fontSize: 11, color: TEXT_MUTED },
  empty: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  emptyText: { fontSize: 13, color: TEXT_MUTED, textAlign: 'center', lineHeight: 20 },
});
