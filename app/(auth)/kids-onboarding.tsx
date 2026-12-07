import { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Alert, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { supabase, getMyMemberRow } from '../../lib/supabase';
import { registerMemberPushToken } from '../../lib/notifications';

// ── Design tokens (onboarding 화면과 동일) ────────────────────────
const BG = '#F7F7F5';
const CARD = '#FFFFFF';
const TERRA = '#C0755A';
const CHIP_SELECTED_BG = '#F4E5DC';
const TEXT_PRIMARY = '#20242C';
const TEXT_MUTED = '#667085';
const DIVIDER = '#E8EBEF';
const BORDER = '#E8EBEF';

const KIDS_COACH_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const GRADES = ['1', '2', '3', '4', '5', '6'];

export default function KidsOnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);

  const [childName, setChildName] = useState('');
  const [school, setSchool] = useState('');
  const [grade, setGrade] = useState<string | null>(null);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');

  const allComplete =
    childName.trim() !== '' &&
    school.trim() !== '' &&
    grade !== null &&
    guardianName.trim() !== '' &&
    guardianPhone.length >= 9;

  async function handleStart() {
    if (!allComplete || loading) return;
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        Alert.alert('오류', '로그인 정보를 찾을 수 없어요. 다시 로그인해주세요.');
        return;
      }
      const existing = await getMyMemberRow();
      const existingFields = existing ? { id: existing.id } : {};

      const { error } = await supabase.from('members').upsert({
        ...existingFields,
        auth_user_id: user.id,
        name: childName.trim(),
        school: school.trim(),
        grade: Number(grade),
        guardian_name: guardianName.trim(),
        guardian_phone: guardianPhone,
        coach_id: KIDS_COACH_ID,
        app_variant: 'kids',
        level: '초급',
        phone: guardianPhone,
        onboarding_completed: true,
      }, { onConflict: existing ? 'id' : 'auth_user_id' });

      if (error) {
        Alert.alert('저장 실패', error.message);
        return;
      }

      registerMemberPushToken().catch(() => {});
      router.replace('/(tabs)');
    } catch {
      Alert.alert('오류', '잠시 후 다시 시도해주세요.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={styles.title}>아이 정보를{'\n'}알려주세요</Text>
          <Text style={styles.subtitle}>수업 안내와 연락에 사용돼요</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>아이 이름</Text>
            <TextInput
              style={styles.input}
              value={childName}
              onChangeText={setChildName}
              placeholder="이름을 입력해주세요"
              placeholderTextColor={TEXT_MUTED}
              returnKeyType="next"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>학교명</Text>
            <TextInput
              style={styles.input}
              value={school}
              onChangeText={setSchool}
              placeholder="예: 목동초등학교"
              placeholderTextColor={TEXT_MUTED}
              returnKeyType="next"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>학년</Text>
            <View style={styles.chipWrap}>
              {GRADES.map(g => (
                <TouchableOpacity
                  key={g}
                  style={[styles.chip, grade === g ? styles.chipActive : null]}
                  onPress={() => setGrade(g)}
                >
                  <Text style={[styles.chipText, grade === g ? styles.chipTextActive : null]}>
                    {g}학년
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>학부모 이름</Text>
            <TextInput
              style={styles.input}
              value={guardianName}
              onChangeText={setGuardianName}
              placeholder="이름을 입력해주세요"
              placeholderTextColor={TEXT_MUTED}
              returnKeyType="next"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.section}>
            <Text style={styles.sectionLabel}>학부모 연락처</Text>
            <TextInput
              style={styles.input}
              value={guardianPhone}
              onChangeText={t => setGuardianPhone(t.replace(/[^0-9]/g, '').slice(0, 11))}
              placeholder="숫자만 입력 (예: 01012345678)"
              placeholderTextColor={TEXT_MUTED}
              keyboardType="number-pad"
              maxLength={11}
            />
          </View>
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <TouchableOpacity
          style={[styles.startBtn, !allComplete && styles.startBtnDisabled]}
          onPress={handleStart}
          disabled={!allComplete || loading}
          activeOpacity={0.85}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.startBtnText}>완료</Text>
          }
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 24 },

  header: { marginBottom: 24, marginTop: 8 },
  title: { fontSize: 26, fontWeight: '800', color: TEXT_PRIMARY, lineHeight: 34, marginBottom: 8 },
  subtitle: { fontSize: 14, color: TEXT_MUTED, lineHeight: 20 },

  card: {
    backgroundColor: CARD,
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },

  section: { paddingHorizontal: 20, paddingVertical: 20 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED, marginBottom: 12, letterSpacing: 0.2 },
  divider: { height: 1, backgroundColor: DIVIDER },

  input: {
    paddingVertical: 13, paddingHorizontal: 16,
    backgroundColor: BG, borderRadius: 12,
    borderWidth: 1.5, borderColor: BORDER,
    fontSize: 15, color: TEXT_PRIMARY,
  },

  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 20, borderWidth: 1.5, borderColor: BORDER,
    backgroundColor: BG,
  },
  chipActive: { borderColor: TERRA, backgroundColor: CHIP_SELECTED_BG },
  chipText: { fontSize: 14, fontWeight: '500', color: TEXT_MUTED },
  chipTextActive: { color: TERRA, fontWeight: '700' },

  bottomBar: {
    paddingHorizontal: 20, paddingTop: 12,
    backgroundColor: BG,
    borderTopWidth: 1, borderTopColor: DIVIDER,
  },
  startBtn: {
    backgroundColor: TERRA, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center',
  },
  startBtnDisabled: { opacity: 0.35 },
  startBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
