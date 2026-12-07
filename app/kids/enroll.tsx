import { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  SafeAreaView, TextInput, Alert, ActivityIndicator, Switch,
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

const GRADES = [1, 2, 3, 4, 5, 6];

export default function KidsEnrollScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { classId, source } = useLocalSearchParams<{ classId: string; source?: string }>();

  const [childName, setChildName] = useState('');
  const [childGrade, setChildGrade] = useState<number | null>(null);
  const [school, setSchool] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [loading, setLoading] = useState(false);

  const canSubmit = childName.trim().length > 0 && childGrade !== null && consentChecked;

  async function handleSubmit() {
    if (!canSubmit) return;
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        Alert.alert('로그인 필요', '로그인 후 신청할 수 있어요.');
        setLoading(false);
        return;
      }

      const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
      const res = await fetch(`${SUPABASE_URL}/functions/v1/enroll-kids-class`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          class_id: classId,
          child_name: childName.trim(),
          child_grade: childGrade,
          school: school.trim(),
          acquisition_channel: source ?? 'direct',
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.error === 'class_full') {
          Alert.alert('신청 마감', '선택하신 반의 정원이 가득 찼어요. 다른 반을 선택해주세요.');
        } else if (data.error === 'already_enrolled') {
          Alert.alert('이미 신청됨', '이미 이 반에 신청되어 있어요.');
        } else {
          Alert.alert('오류', '신청 중 문제가 발생했어요. 잠시 후 다시 시도해주세요.');
        }
        return;
      }

      router.replace({
        pathname: '/kids/payment-info',
        params: { memberId: data.member_id, className: data.class_name },
      });
    } catch {
      Alert.alert('오류', '네트워크 오류가 발생했어요. 잠시 후 다시 시도해주세요.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="chevron-back" size={24} color={TEXT} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>수업 신청</Text>
          <View style={{ width: 24 }} />
        </View>

        <Text style={styles.pageTitle}>아이 정보를 입력해주세요</Text>
        <Text style={styles.pageSub}>학부모님의 연락처는 본사에만 전달됩니다</Text>

        {/* 아이 이름 */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>아이 이름 <Text style={styles.required}>*</Text></Text>
          <TextInput
            style={styles.input}
            value={childName}
            onChangeText={setChildName}
            placeholder="홍길동"
            placeholderTextColor={MUTED}
            autoCapitalize="words"
            maxLength={30}
          />
        </View>

        {/* 학년 */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>학년 <Text style={styles.required}>*</Text></Text>
          <View style={styles.gradeRow}>
            {GRADES.map(g => (
              <TouchableOpacity
                key={g}
                style={[styles.gradeBtn, childGrade === g && styles.gradeBtnActive]}
                onPress={() => setChildGrade(g)}
                activeOpacity={0.7}
              >
                <Text style={[styles.gradeBtnText, childGrade === g && styles.gradeBtnTextActive]}>
                  {g}학년
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* 학교 (선택) */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>학교 <Text style={styles.optional}>(선택)</Text></Text>
          <TextInput
            style={styles.input}
            value={school}
            onChangeText={setSchool}
            placeholder="목동초등학교"
            placeholderTextColor={MUTED}
            autoCapitalize="words"
            maxLength={60}
          />
        </View>

        {/* 개인정보 동의 */}
        <View style={styles.consentCard}>
          <View style={styles.consentRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.consentTitle}>개인정보 수집 및 이용 동의 (필수)</Text>
              <Text style={styles.consentText}>
                수집 항목: 아이 이름, 학년, 학교{'\n'}
                수집 목적: 수업 운영 및 셔틀 배치{'\n'}
                보유 기간: 수업 종료 후 1년{'\n'}
                강사 및 센터에는 연락처가 전달되지 않습니다.
              </Text>
            </View>
            <Switch
              value={consentChecked}
              onValueChange={setConsentChecked}
              trackColor={{ false: DIVIDER, true: TERRA }}
              thumbColor="#fff"
            />
          </View>
        </View>

        {/* Submit */}
        <TouchableOpacity
          style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={!canSubmit || loading}
          activeOpacity={0.85}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.submitBtnText}>신청 완료하기</Text>}
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          신청 완료 후 계좌이체 안내가 표시됩니다.{'\n'}
          결제 확인 후 수강이 최종 확정됩니다.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  scroll: { paddingHorizontal: 16 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 12, paddingBottom: 8,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: TEXT },
  pageTitle: { fontSize: 22, fontWeight: '900', color: TEXT, marginTop: 16, marginBottom: 6 },
  pageSub: { fontSize: 13, color: MUTED, marginBottom: 24 },
  fieldGroup: { marginBottom: 20 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: TEXT, marginBottom: 8 },
  required: { color: TERRA },
  optional: { color: MUTED, fontWeight: '400' },
  input: {
    backgroundColor: CARD, borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    fontSize: 16, color: TEXT,
    borderWidth: 1, borderColor: DIVIDER,
  },
  gradeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gradeBtn: {
    paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 10, borderWidth: 1.5, borderColor: DIVIDER,
    backgroundColor: CARD,
  },
  gradeBtnActive: { borderColor: TERRA, backgroundColor: TERRA + '15' },
  gradeBtnText: { fontSize: 14, fontWeight: '600', color: MUTED },
  gradeBtnTextActive: { color: TERRA },
  consentCard: {
    backgroundColor: CARD, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: DIVIDER, marginBottom: 24,
  },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  consentTitle: { fontSize: 13, fontWeight: '700', color: TEXT, marginBottom: 8 },
  consentText: { fontSize: 12, color: MUTED, lineHeight: 20 },
  submitBtn: {
    backgroundColor: TERRA, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center', marginBottom: 16,
  },
  submitBtnDisabled: { opacity: 0.4 },
  submitBtnText: { fontSize: 16, fontWeight: '800', color: '#fff' },
  footerNote: { fontSize: 12, color: MUTED, textAlign: 'center', lineHeight: 20 },
});
