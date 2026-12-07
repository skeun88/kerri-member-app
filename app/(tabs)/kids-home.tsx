import { useCallback, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { supabase, getMyMemberRow } from '../../lib/supabase';
import { FLOATING_TAB_BAR_SPACE } from '../../components/MemberTabBar';

const BG = '#F7F7F5';
const CARD = '#FFFFFF';
const TERRA = '#C0755A';
const PAYMENT_BG = '#F4E5DC';
const TEXT_PRIMARY = '#20242C';
const TEXT_MUTED = '#667085';

const INQUIRY_URL = 'https://open.kakao.com/TODO';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

type KidsClass = {
  id: string;
  name: string;
  schedule_days: number[] | null;
  start_time: string | null;
  location: string | null;
  instructor_name: string | null;
  is_active: boolean;
};

type KidsClassMemberRow = {
  class_id: string;
  kids_classes: KidsClass | KidsClass[] | null;
};

// schedule_days: 월=1 ~ 일=7
function todayScheduleDay(d: Date): number {
  const js = d.getDay(); // 0=일
  return js === 0 ? 7 : js;
}

function formatTime(t: string | null): string {
  if (!t) return '';
  const [hh, mm] = t.split(':');
  const h = Number(hh);
  const ampm = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ampm} ${h12}:${mm}`;
}

export default function KidsHomeScreen() {
  const insets = useSafeAreaInsets();
  const [childName, setChildName] = useState('');
  const [todayClasses, setTodayClasses] = useState<KidsClass[]>([]);

  const now = new Date();
  const dateLabel = `${now.getMonth() + 1}월 ${now.getDate()}일 (${WEEKDAYS[now.getDay()]})`;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          const member = await getMyMemberRow();
          if (!member || cancelled) return;
          setChildName(member.name ?? '');

          const { data, error } = await supabase
            .from('kids_class_members')
            .select('class_id, kids_classes(id, name, schedule_days, start_time, location, instructor_name, is_active)')
            .eq('member_id', member.id)
            .eq('is_active', true);
          if (error || !data || cancelled) return;

          const today = todayScheduleDay(new Date());
          const classes = (data as unknown as KidsClassMemberRow[])
            .flatMap(r => (Array.isArray(r.kids_classes) ? r.kids_classes : r.kids_classes ? [r.kids_classes] : []))
            .filter(c => c.is_active && (c.schedule_days ?? []).includes(today))
            .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''));
          setTodayClasses(classes);
        } catch {
          // 조용히 빈 화면 처리
        }
      })();
      return () => { cancelled = true; };
    }, []),
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* 헤더 */}
        <View style={styles.header}>
          <Text style={styles.title}>안녕하세요{childName ? `, ${childName}` : ''}! 👋</Text>
          <Text style={styles.date}>{dateLabel}</Text>
        </View>

        {/* 오늘 수업 */}
        <Text style={styles.sectionTitle}>오늘 수업</Text>
        {todayClasses.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyText}>오늘 수업이 없어요</Text>
          </View>
        ) : (
          todayClasses.map(c => (
            <View key={c.id} style={[styles.card, styles.classCard]}>
              <Text style={styles.className}>{c.name}</Text>
              {!!c.start_time && <Text style={styles.classInfo}>🕒 {formatTime(c.start_time)}</Text>}
              {!!c.location && <Text style={styles.classInfo}>📍 {c.location}</Text>}
              {!!c.instructor_name && <Text style={styles.classInfo}>👤 {c.instructor_name} 강사</Text>}
            </View>
          ))
        )}

        {/* 결제 안내 (TODO: coach_profiles에서 계좌 정보 읽기) */}
        <View style={styles.paymentCard}>
          <Text style={styles.paymentTitle}>수강료 납부 안내</Text>
          <Text style={styles.paymentText}>납부 계좌: 국민은행 123-456-789 케리테니스</Text>
          <Text style={styles.paymentText}>매월 ○일까지 납부해주세요.</Text>
        </View>
      </ScrollView>

      {/* 문의 버튼 */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + FLOATING_TAB_BAR_SPACE + 12 }]}>
        <TouchableOpacity
          style={styles.inquiryButton}
          onPress={() => Linking.openURL(INQUIRY_URL).catch(() => {})}
          activeOpacity={0.85}
        >
          <Text style={styles.inquiryText}>💬 문의하기</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  scrollContent: { padding: 20, paddingBottom: 24 },

  header: { marginTop: 8, marginBottom: 24 },
  title: { fontSize: 24, fontWeight: '800', color: TEXT_PRIMARY, marginBottom: 6 },
  date: { fontSize: 14, color: TEXT_MUTED },

  sectionTitle: { fontSize: 15, fontWeight: '700', color: TEXT_PRIMARY, marginBottom: 10 },

  card: {
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 20,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  classCard: { gap: 6 },
  className: { fontSize: 18, fontWeight: '700', color: TEXT_PRIMARY, marginBottom: 4 },
  classInfo: { fontSize: 15, color: TEXT_PRIMARY },
  emptyText: { fontSize: 15, color: TEXT_MUTED, textAlign: 'center', paddingVertical: 8 },

  paymentCard: {
    backgroundColor: PAYMENT_BG,
    borderRadius: 18,
    padding: 20,
    marginTop: 12,
    gap: 4,
  },
  paymentTitle: { fontSize: 16, fontWeight: '700', color: TERRA, marginBottom: 6 },
  paymentText: { fontSize: 14, color: TERRA, lineHeight: 20 },

  bottomBar: { paddingHorizontal: 20, paddingTop: 12, backgroundColor: BG },
  inquiryButton: {
    backgroundColor: TERRA,
    borderRadius: 16,
    paddingVertical: 20,
    alignItems: 'center',
    width: '100%',
  },
  inquiryText: { color: '#fff', fontSize: 18, fontWeight: '800' },
});
