import { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, SafeAreaView,
  ScrollView, Modal, FlatList,
} from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, getMyMemberRow } from '../../lib/supabase';
import { registerMemberPushToken } from '../../lib/notifications';

const USER_TYPE_KEY = 'kerri_login_user_type';
const LOGIN_METHOD_KEY = 'kerri_login_method';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

// 색상 토큰 (핑크 메인)
const PINK = '#E8327A';
const PINK_LIGHT = '#FDE8F1';
const BG = '#F7F7F5';
const CARD = '#FFFFFF';
const TEXT = '#20242C';
const MUTED = '#667085';
const BORDER = '#E5E9F0';

type UserType = 'member' | 'parent';
type LoginMethod = 'name_phone' | 'center' | 'invite';

function CrosshairLogo() {
  return (
    <Svg width={96} height={96} viewBox="0 0 120 120">
      <Circle cx={60} cy={60} r={60} fill={PINK_LIGHT} />
      <Line x1={18} y1={60} x2={102} y2={60} stroke={PINK} strokeWidth={2.5} />
      <Line x1={60} y1={18} x2={60} y2={102} stroke={PINK} strokeWidth={2.5} />
      <Circle cx={60} cy={60} r={10} fill={PINK} />
      <Path d="M28 40 L28 28 L40 28" stroke={PINK} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M80 28 L92 28 L92 40" stroke={PINK} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M28 80 L28 92 L40 92" stroke={PINK} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M80 92 L92 92 L92 80" stroke={PINK} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// ── 센터/코치 검색 모달 ─────────────────────────────────────────────
interface CoachResult {
  coach_id: string;
  display_name: string | null;
  center_name: string | null;
  region_city: string | null;
  region_district: string | null;
  avatar_url: string | null;
}

function CenterSearchModal({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (coach: CoachResult) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CoachResult[]>([]);
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) { setQuery(''); setResults([]); }
  }, [visible]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (query.trim().length < 2) { setResults([]); return; }
    timer.current = setTimeout(() => { doSearch(query.trim()); }, 400);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [query]);

  async function doSearch(q: string) {
    setSearching(true);
    try {
      const { data, error } = await supabase
        .from('coach_profiles')
        .select('coach_id, display_name, center_name, region_city, region_district, avatar_url')
        .eq('is_public', true)
        .or(`center_name.ilike.%${q}%,display_name.ilike.%${q}%,region_city.ilike.%${q}%`)
        .limit(20);
      if (!error && data) setResults(data as CoachResult[]);
    } catch {
      // silent
    } finally {
      setSearching(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={modal.overlay}>
        <View style={modal.sheet}>
          <View style={modal.handle} />
          <View style={modal.searchRow}>
            <Ionicons name="search" size={18} color={MUTED} />
            <TextInput
              style={modal.searchInput}
              placeholder="센터 이름 또는 코치 이름 검색"
              placeholderTextColor={MUTED}
              value={query}
              onChangeText={setQuery}
              autoFocus
              returnKeyType="search"
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={18} color={MUTED} />
              </TouchableOpacity>
            )}
          </View>

          {searching && (
            <View style={modal.loadingRow}>
              <ActivityIndicator color={PINK} size="small" />
            </View>
          )}

          {!searching && query.length >= 2 && results.length === 0 && (
            <View style={modal.emptyRow}>
              <Text style={modal.emptyText}>검색 결과가 없어요</Text>
              <Text style={modal.emptyHint}>센터 이름이나 코치 이름을 다시 확인해주세요</Text>
            </View>
          )}

          <FlatList
            data={results}
            keyExtractor={item => item.coach_id}
            style={{ maxHeight: 400 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={modal.resultRow}
                onPress={() => onSelect(item)}
                activeOpacity={0.75}
              >
                <View style={modal.resultIcon}>
                  <Ionicons name="person" size={20} color={PINK} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={modal.resultName}>{item.display_name ?? '코치'}</Text>
                  <Text style={modal.resultCenter} numberOfLines={1}>
                    {[item.center_name, item.region_city, item.region_district]
                      .filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={MUTED} />
              </TouchableOpacity>
            )}
            ItemSeparatorComponent={() => <View style={modal.separator} />}
          />

          <TouchableOpacity style={modal.cancelBtn} onPress={onClose}>
            <Text style={modal.cancelText}>취소</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ── 메인 로그인 화면 ────────────────────────────────────────────────
export default function LoginScreen() {
  const router = useRouter();
  const [userType, setUserType] = useState<UserType>('member');
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('name_phone');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // 이름+전화번호
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  // 센터검색
  const [showCenterModal, setShowCenterModal] = useState(false);
  const [selectedCoach, setSelectedCoach] = useState<CoachResult | null>(null);
  const [memberName, setMemberName] = useState('');

  // 초대코드
  const [inviteCode, setInviteCode] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(USER_TYPE_KEY).then(v => {
      if (v === 'parent') setUserType('parent');
    }).catch(() => {});
    AsyncStorage.getItem(LOGIN_METHOD_KEY).then(v => {
      if (v === 'center' || v === 'invite' || v === 'name_phone') setLoginMethod(v as LoginMethod);
    }).catch(() => {});
  }, []);

  function selectUserType(t: UserType) {
    setUserType(t);
    setError('');
    AsyncStorage.setItem(USER_TYPE_KEY, t).catch(() => {});
    // 학부모는 초대코드 방식만
    if (t === 'parent') {
      setLoginMethod('invite');
      AsyncStorage.setItem(LOGIN_METHOD_KEY, 'invite').catch(() => {});
    }
  }

  function selectMethod(m: LoginMethod) {
    setLoginMethod(m);
    setError('');
    AsyncStorage.setItem(LOGIN_METHOD_KEY, m).catch(() => {});
  }

  // ── 이름+전화번호 로그인 ──
  async function handleNamePhoneLogin() {
    if (!name.trim() || !phone.trim()) {
      setError('이름과 전화번호를 모두 입력해주세요.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/login-by-name-phone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({ name: name.trim(), phone: phone.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? '로그인 중 오류가 발생했습니다.');
        return;
      }
      await finishLogin(data, userType);
    } catch {
      setError('인터넷 연결을 확인하고 다시 시도해주세요.');
    } finally {
      setLoading(false);
    }
  }

  // ── 센터→코치→회원 로그인 ──
  async function handleCenterLogin() {
    if (!selectedCoach || !memberName.trim()) {
      setError('코치를 선택하고 이름을 입력해주세요.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      // 해당 코치에 등록된 이름으로 조회
      const { data: member, error: memberErr } = await supabase
        .from('members')
        .select('id, name, phone, coach_id, auth_user_id, invite_code, is_active')
        .eq('coach_id', selectedCoach.coach_id)
        .eq('name', memberName.trim())
        .eq('is_active', true)
        .maybeSingle();

      if (memberErr || !member) {
        setError('해당 코치에 등록된 회원 정보를 찾을 수 없어요.\n이름을 다시 확인해주세요.');
        setLoading(false);
        return;
      }

      // login-by-name-phone Edge Function으로 세션 발급 (phone 없이 name+coach_id 대응)
      // 대신 여기서는 member_id 직접 사용해서 invite_code 기반 세션 발급
      const res = await fetch(`${SUPABASE_URL}/functions/v1/verify-invite-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({ invite_code: member.invite_code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? '연결 중 오류가 발생했습니다.');
        return;
      }
      await finishLogin(data, 'member');
    } catch {
      setError('인터넷 연결을 확인하고 다시 시도해주세요.');
    } finally {
      setLoading(false);
    }
  }

  // ── 초대코드 로그인 ──
  async function handleInviteLogin() {
    const code = inviteCode.trim().toUpperCase();
    if (code.length < 4) {
      setError('초대 코드를 정확히 입력해주세요.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const fnName = userType === 'parent' ? 'verify-parent-code' : 'verify-invite-code';
      const res = await fetch(`${SUPABASE_URL}/functions/v1/${fnName}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({ invite_code: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          data?.message ??
          (data?.error === 'invalid_code'
            ? '초대 코드가 올바르지 않습니다.\n관리자에게 확인해주세요.'
            : '로그인 중 오류가 발생했습니다. 다시 시도해주세요.');
        setError(msg);
        return;
      }
      await finishLogin(data, userType);
    } catch {
      setError('인터넷 연결을 확인하고 다시 시도해주세요.');
    } finally {
      setLoading(false);
    }
  }

  async function finishLogin(data: { session?: { access_token: string; refresh_token: string } }, type: UserType) {
    if (!data.session) {
      setError('세션 정보를 받지 못했습니다. 다시 시도해주세요.');
      return;
    }
    const { error: setErr } = await supabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    if (setErr) { setError('세션 설정 실패: ' + setErr.message); return; }

    const { data: { session: verified } } = await supabase.auth.getSession();
    if (!verified) { setError('세션 초기화 중 문제가 발생했습니다.'); return; }

    registerMemberPushToken().catch(() => {});

    if (type === 'parent') {
      router.replace('/(parent)');
      return;
    }

    const member = await getMyMemberRow();
    if (member?.onboarding_completed) {
      router.replace('/(tabs)');
    } else {
      router.replace('/(auth)/onboarding');
    }
  }

  function handleLogin() {
    if (loginMethod === 'name_phone') return handleNamePhoneLogin();
    if (loginMethod === 'center') return handleCenterLogin();
    return handleInviteLogin();
  }

  // ── 버튼 활성 여부 ──
  const canSubmit = (() => {
    if (loginMethod === 'name_phone') return name.trim().length >= 2 && phone.trim().length >= 10;
    if (loginMethod === 'center') return !!selectedCoach && memberName.trim().length >= 2;
    return inviteCode.trim().length >= 4;
  })();

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 로고 */}
        <View style={styles.hero}>
          <CrosshairLogo />
          <Text style={styles.appName}>KERRI</Text>
          <Text style={styles.headline}>레슨의 변화가 쌓이는 곳</Text>
        </View>

        {/* 사용자 유형 */}
        <View style={styles.segment}>
          <TouchableOpacity
            style={[styles.segBtn, userType === 'member' && styles.segBtnActive]}
            onPress={() => selectUserType('member')}
          >
            <Text style={[styles.segText, userType === 'member' && styles.segTextActive]}>개인 회원</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segBtn, userType === 'parent' && styles.segBtnActive]}
            onPress={() => selectUserType('parent')}
          >
            <Text style={[styles.segText, userType === 'parent' && styles.segTextActive]}>학부모</Text>
          </TouchableOpacity>
        </View>

        {/* 로그인 방법 탭 (회원만) */}
        {userType === 'member' && (
          <View style={styles.methodTabs}>
            <MethodTab
              label="이름·전화번호"
              icon="call-outline"
              active={loginMethod === 'name_phone'}
              onPress={() => selectMethod('name_phone')}
            />
            <MethodTab
              label="센터 검색"
              icon="search-outline"
              active={loginMethod === 'center'}
              onPress={() => selectMethod('center')}
            />
            <MethodTab
              label="초대 코드"
              icon="key-outline"
              active={loginMethod === 'invite'}
              onPress={() => selectMethod('invite')}
            />
          </View>
        )}

        {/* 입력 영역 */}
        <View style={styles.card}>
          {/* 이름+전화번호 */}
          {loginMethod === 'name_phone' && (
            <>
              <InputField
                label="이름"
                value={name}
                onChangeText={v => { setName(v); setError(''); }}
                placeholder="홍길동"
                autoCapitalize="none"
              />
              <View style={styles.divider} />
              <InputField
                label="전화번호"
                value={phone}
                onChangeText={v => { setPhone(v.replace(/[^\d\-]/g, '')); setError(''); }}
                placeholder="010-0000-0000"
                keyboardType="phone-pad"
              />
            </>
          )}

          {/* 센터 검색 */}
          {loginMethod === 'center' && (
            <>
              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>코치 선택</Text>
                <TouchableOpacity
                  style={[styles.selectBtn, selectedCoach && styles.selectBtnActive]}
                  onPress={() => setShowCenterModal(true)}
                >
                  {selectedCoach ? (
                    <View style={styles.selectedCoach}>
                      <View>
                        <Text style={styles.selectedName}>{selectedCoach.display_name} 코치</Text>
                        <Text style={styles.selectedCenter} numberOfLines={1}>
                          {[selectedCoach.center_name, selectedCoach.region_city].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => setSelectedCoach(null)}>
                        <Ionicons name="close-circle" size={18} color={MUTED} />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.selectPlaceholder}>
                      <Ionicons name="search-outline" size={16} color={MUTED} />
                      <Text style={styles.selectPlaceholderText}>센터 또는 코치 이름 검색</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
              <View style={styles.divider} />
              <InputField
                label="내 이름"
                value={memberName}
                onChangeText={v => { setMemberName(v); setError(''); }}
                placeholder="코치에 등록된 이름"
                autoCapitalize="none"
              />
            </>
          )}

          {/* 초대 코드 */}
          {loginMethod === 'invite' && (
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>초대 코드</Text>
              <TextInput
                style={styles.codeInput}
                placeholder="초대 코드 입력"
                placeholderTextColor={MUTED}
                value={inviteCode}
                onChangeText={v => { setInviteCode(v.toUpperCase()); setError(''); }}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={12}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
            </View>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </View>

        {/* 도움말 */}
        <Text style={styles.helpText}>
          {loginMethod === 'name_phone' && '코치님이 등록한 이름과 전화번호를 입력해주세요'}
          {loginMethod === 'center' && '코치를 선택하고 등록된 이름을 입력해주세요'}
          {loginMethod === 'invite' && '코치님께 받은 초대 코드를 입력해주세요'}
        </Text>
      </ScrollView>

      {/* 하단 고정 버튼 */}
      <SafeAreaView style={styles.bottom}>
        <TouchableOpacity
          style={[styles.startBtn, (!canSubmit || loading) && styles.startBtnDisabled]}
          onPress={handleLogin}
          disabled={!canSubmit || loading}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.startBtnText}>시작하기</Text>
          }
        </TouchableOpacity>
      </SafeAreaView>

      <CenterSearchModal
        visible={showCenterModal}
        onClose={() => setShowCenterModal(false)}
        onSelect={(coach) => { setSelectedCoach(coach); setShowCenterModal(false); setError(''); }}
      />
    </KeyboardAvoidingView>
  );
}

// ── 서브 컴포넌트 ──────────────────────────────────────────────────
function MethodTab({ label, icon, active, onPress }: {
  label: string; icon: string; active: boolean; onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.methodTab, active && styles.methodTabActive]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Ionicons name={icon as any} size={15} color={active ? PINK : MUTED} />
      <Text style={[styles.methodTabText, active && styles.methodTabTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function InputField({ label, value, onChangeText, placeholder, keyboardType, autoCapitalize }: {
  label: string; value: string; onChangeText: (v: string) => void;
  placeholder: string; keyboardType?: any; autoCapitalize?: any;
}) {
  return (
    <View style={styles.fieldRow}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.fieldInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={MUTED}
        keyboardType={keyboardType ?? 'default'}
        autoCapitalize={autoCapitalize ?? 'words'}
        autoCorrect={false}
        returnKeyType="next"
      />
    </View>
  );
}

// ── 스타일 ──────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  scroll: { paddingHorizontal: 20, paddingTop: 48, paddingBottom: 32 },

  hero: { alignItems: 'center', marginBottom: 28 },
  appName: { fontSize: 15, fontWeight: '800', color: PINK, marginTop: 14, letterSpacing: 3 },
  headline: { fontSize: 22, fontWeight: '800', color: TEXT, marginTop: 10, textAlign: 'center' },

  segment: {
    flexDirection: 'row', backgroundColor: '#EDECEA',
    borderRadius: 12, padding: 4, marginBottom: 16,
  },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  segBtnActive: {
    backgroundColor: CARD,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07, shadowRadius: 3, elevation: 2,
  },
  segText: { fontSize: 14, fontWeight: '600', color: '#9BA8BB' },
  segTextActive: { color: TEXT },

  methodTabs: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  methodTab: {
    flex: 1, flexDirection: 'column', alignItems: 'center', gap: 4,
    paddingVertical: 10, borderRadius: 12,
    borderWidth: 1.5, borderColor: BORDER, backgroundColor: CARD,
  },
  methodTabActive: { borderColor: PINK, backgroundColor: PINK_LIGHT },
  methodTabText: { fontSize: 11, fontWeight: '600', color: MUTED, textAlign: 'center' },
  methodTabTextActive: { color: PINK },

  card: {
    backgroundColor: CARD, borderRadius: 20, padding: 20,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 3,
    gap: 0,
  },
  divider: { height: 1, backgroundColor: BORDER, marginVertical: 4 },

  fieldRow: { paddingVertical: 10 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: MUTED, marginBottom: 8, letterSpacing: 0.3 },
  fieldInput: {
    fontSize: 16, fontWeight: '500', color: TEXT,
    borderWidth: 1.5, borderColor: BORDER, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, backgroundColor: BG,
  },

  codeInput: {
    fontSize: 22, fontWeight: '700', letterSpacing: 6, color: TEXT,
    borderWidth: 1.5, borderColor: BORDER, borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 14, backgroundColor: BG,
    textAlign: 'center',
  },

  selectBtn: {
    borderWidth: 1.5, borderColor: BORDER, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, backgroundColor: BG,
  },
  selectBtnActive: { borderColor: PINK, backgroundColor: PINK_LIGHT },
  selectPlaceholder: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectPlaceholderText: { fontSize: 15, color: MUTED },
  selectedCoach: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectedName: { fontSize: 15, fontWeight: '700', color: PINK },
  selectedCenter: { fontSize: 12, color: MUTED, marginTop: 2 },

  errorText: { fontSize: 13, color: PINK, marginTop: 10, lineHeight: 18 },

  helpText: { fontSize: 12, color: MUTED, textAlign: 'center', marginTop: 16, lineHeight: 18 },

  bottom: { paddingHorizontal: 20, paddingBottom: 8 },
  startBtn: {
    backgroundColor: PINK, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center',
  },
  startBtnDisabled: { opacity: 0.4 },
  startBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});

const modal = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: CARD, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, maxHeight: '80%',
  },
  handle: {
    width: 40, height: 4, borderRadius: 2, backgroundColor: BORDER,
    alignSelf: 'center', marginBottom: 16,
  },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: BG, borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 12, marginBottom: 12,
    borderWidth: 1.5, borderColor: BORDER,
  },
  searchInput: { flex: 1, fontSize: 15, color: TEXT },
  loadingRow: { paddingVertical: 24, alignItems: 'center' },
  emptyRow: { paddingVertical: 32, alignItems: 'center', gap: 6 },
  emptyText: { fontSize: 15, fontWeight: '600', color: TEXT },
  emptyHint: { fontSize: 13, color: MUTED },
  resultRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14,
  },
  resultIcon: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: PINK_LIGHT, alignItems: 'center', justifyContent: 'center',
  },
  resultName: { fontSize: 15, fontWeight: '700', color: TEXT },
  resultCenter: { fontSize: 12, color: MUTED, marginTop: 2 },
  separator: { height: 1, backgroundColor: BORDER },
  cancelBtn: { paddingVertical: 16, alignItems: 'center', marginTop: 4 },
  cancelText: { fontSize: 15, color: MUTED, fontWeight: '600' },
});
