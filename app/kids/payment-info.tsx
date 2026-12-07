import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  SafeAreaView, Alert,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

const BG = '#F7F7F5';
const CARD = '#FFFFFF';
const TERRA = '#C0755A';
const TEXT = '#20242C';
const MUTED = '#667085';
const DIVIDER = '#E8EBEF';
const PEACH = '#F4E5DC';
const GREEN_BG = '#D1FAE5';
const GREEN = '#065F46';

const BANK_INFO = {
  bank: '토스뱅크',
  account: '1002-6937-6060',
  holder: '케리',
  amount: 190000,
};

export default function KidsPaymentInfoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { className } = useLocalSearchParams<{ memberId?: string; className?: string }>();

  async function copyAccount() {
    await Clipboard.setStringAsync(BANK_INFO.account);
    Alert.alert('복사 완료', '계좌번호가 복사됐어요.');
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ width: 24 }} />
          <Text style={styles.headerTitle}>신청 완료</Text>
          <View style={{ width: 24 }} />
        </View>

        {/* Success badge */}
        <View style={styles.successBadge}>
          <View style={styles.successIcon}>
            <Ionicons name="checkmark" size={32} color={GREEN} />
          </View>
          <Text style={styles.successTitle}>신청이 접수됐어요!</Text>
          <Text style={styles.successSub}>
            {className ? `${className} ` : ''}수강 신청이 완료됐습니다.{'\n'}
            아래 계좌로 첫 달 수강료를 입금하시면 최종 확정됩니다.
          </Text>
        </View>

        {/* Payment card */}
        <Text style={styles.sectionTitle}>결제 안내</Text>
        <View style={styles.paymentCard}>
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>결제 방법</Text>
            <Text style={styles.paymentValue}>계좌이체</Text>
          </View>
          <View style={[styles.paymentRow, styles.dividerTop]}>
            <Text style={styles.paymentLabel}>입금 금액</Text>
            <Text style={[styles.paymentValue, styles.amountValue]}>
              {BANK_INFO.amount.toLocaleString()}원
            </Text>
          </View>
          <View style={[styles.paymentRow, styles.dividerTop]}>
            <Text style={styles.paymentLabel}>은행</Text>
            <Text style={styles.paymentValue}>{BANK_INFO.bank}</Text>
          </View>
          <View style={[styles.paymentRow, styles.dividerTop]}>
            <Text style={styles.paymentLabel}>예금주</Text>
            <Text style={styles.paymentValue}>{BANK_INFO.holder}</Text>
          </View>
          <View style={[styles.accountRow, styles.dividerTop]}>
            <View>
              <Text style={styles.paymentLabel}>계좌번호</Text>
              <Text style={styles.accountNumber}>{BANK_INFO.account}</Text>
            </View>
            <TouchableOpacity style={styles.copyBtn} onPress={copyAccount} activeOpacity={0.7}>
              <Ionicons name="copy-outline" size={15} color={TERRA} />
              <Text style={styles.copyBtnText}>복사</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Notice */}
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>입금 안내</Text>
          {[
            '입금자명에 아이 이름을 넣어주세요 (예: 홍길동)',
            '입금 확인 후 수강이 최종 확정됩니다',
            '확정 안내는 앱 알림으로 발송됩니다',
            '문의사항은 앱 내 메시지로 연락해주세요',
          ].map((txt, i) => (
            <View key={i} style={styles.noticeRow}>
              <Text style={styles.noticeBullet}>·</Text>
              <Text style={styles.noticeText}>{txt}</Text>
            </View>
          ))}
        </View>

        {/* CTA */}
        <TouchableOpacity
          style={styles.homeBtn}
          onPress={() => router.replace('/(tabs)')}
          activeOpacity={0.85}
        >
          <Text style={styles.homeBtnText}>홈으로 이동</Text>
        </TouchableOpacity>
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
  successBadge: {
    backgroundColor: GREEN_BG, borderRadius: 20, padding: 28,
    alignItems: 'center', marginTop: 8, marginBottom: 24,
  },
  successIcon: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    marginBottom: 16,
  },
  successTitle: { fontSize: 22, fontWeight: '900', color: GREEN, marginBottom: 8 },
  successSub: { fontSize: 14, color: GREEN, textAlign: 'center', lineHeight: 22, opacity: 0.8 },
  sectionTitle: {
    fontSize: 15, fontWeight: '800', color: TEXT,
    marginBottom: 12, paddingHorizontal: 2,
  },
  paymentCard: {
    backgroundColor: CARD, borderRadius: 16, marginBottom: 16,
    borderWidth: 1, borderColor: DIVIDER, overflow: 'hidden',
  },
  paymentRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  dividerTop: { borderTopWidth: 1, borderTopColor: DIVIDER },
  paymentLabel: { fontSize: 13, color: MUTED, fontWeight: '500' },
  paymentValue: { fontSize: 14, fontWeight: '600', color: TEXT },
  amountValue: { fontSize: 18, fontWeight: '900', color: TERRA },
  accountRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  accountNumber: { fontSize: 20, fontWeight: '900', color: TEXT, marginTop: 4, letterSpacing: 1 },
  copyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: PEACH, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 8,
  },
  copyBtnText: { fontSize: 13, fontWeight: '700', color: TERRA },
  noticeCard: {
    backgroundColor: CARD, borderRadius: 16, padding: 20,
    marginBottom: 24, borderWidth: 1, borderColor: DIVIDER,
  },
  noticeTitle: { fontSize: 14, fontWeight: '800', color: TEXT, marginBottom: 12 },
  noticeRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  noticeBullet: { fontSize: 13, color: TERRA, marginTop: 1 },
  noticeText: { fontSize: 13, color: MUTED, flex: 1, lineHeight: 20 },
  homeBtn: {
    backgroundColor: TERRA, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center',
  },
  homeBtnText: { fontSize: 16, fontWeight: '800', color: '#fff' },
});
