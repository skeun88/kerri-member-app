import { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Keyboard,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase, getMyMemberRow } from '../lib/supabase';
import { Colors, Radius, Shadow } from '../lib/theme';

// ── 디자인 토큰 ───────────────────────────────────────────────
const TERRACOTTA = '#C0755A';
const TERRACOTTA_DISABLED = '#B0B7C3';
const BG = '#F7F7F5';
const CARD_WHITE = '#FFFFFF';
const TEXT_PRIMARY = '#20242C';
const TEXT_MUTED = '#667085';
const BORDER = '#E5E9F0';
const INPUT_BG = '#F4F6F9';
const FAQ_BG = '#FBF2EF';

// ── 자주 묻는 질문 ────────────────────────────────────────────
const FAQ_ITEMS = [
  { id: '1', question: '레슨 일정은 어떻게 확인하나요?' },
  { id: '2', question: '크레딧 충전은 어떻게 하나요?' },
  { id: '3', question: '레슨을 취소하고 싶어요' },
  { id: '4', question: '코치에게 메시지를 보내고 싶어요' },
  { id: '5', question: '성장 리포트는 어디서 보나요?' },
];

// ── 메시지 타입 ───────────────────────────────────────────────
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: Date;
}

function fmt(date: Date) {
  return date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

function fmtDate(date: Date) {
  return date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
}

function getAIResponse(question: string): string {
  const q = question.trim().toLowerCase();
  if (q.includes('레슨') && (q.includes('일정') || q.includes('확인'))) {
    return '레슨 일정은 하단 탭의 [레슨] 메뉴에서 확인할 수 있어요 📅\n예약된 레슨, 완료된 레슨 모두 확인 가능합니다!';
  }
  if (q.includes('크레딧') && (q.includes('충전') || q.includes('결제'))) {
    return '크레딧 충전은 [마이] → [크레딧 충전] 에서 하실 수 있어요 💳\n원하는 금액을 선택해 간편하게 충전되요!';
  }
  if (q.includes('취소')) {
    return '레슨 취소는 [레슨] 탭에서 해당 레슨을 선택 후 취소 버튼을 눌러주세요.\n취소 정책은 코치님께 문의해 주세요 🙏';
  }
  if (q.includes('코치') && q.includes('메시지')) {
    return '코치님께 메시지는 홈 화면의 [코치 메시지] 버튼을 통해 보내실 수 있어요 💬';
  }
  if (q.includes('리포트') || q.includes('성장')) {
    return '성장 리포트는 하단 탭의 [레슨 기록] 메뉴에서 확인하실 수 있어요 📊\n코치님이 작성해 주신 레슨 피드백과 성장 분석을 볼 수 있어요!';
  }
  return '죄송해요, 아직 그 질문에 대한 답변을 준비 중이에요 🙏\n더 자세한 내용은 코치님께 직접 문의해 주세요!';
}

export default function KerriHelperScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: '안녕하세요! KERRI 도우미예요 👋\n궁금한 점을 질문하거나 아래 자주 묻는 질문을 눌러보세요!',
      created_at: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showFaq, setShowFaq] = useState(true);
  const listRef = useRef<FlatList>(null);

  const canSend = input.trim().length > 0 && !sending;

  async function handleSend(text?: string) {
    const msgText = (text ?? input).trim();
    if (!msgText || sending) return;
    setInput('');
    setShowFaq(false);
    setSending(true);
    Keyboard.dismiss();

    const userMsg: Message = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: msgText,
      created_at: new Date(),
    };
    setMessages(prev => [...prev, userMsg]);

    // 짧은 딜레이로 AI 응답 느낌 연출
    await new Promise(res => setTimeout(res, 600));

    const aiMsg: Message = {
      id: `a_${Date.now()}`,
      role: 'assistant',
      content: getAIResponse(msgText),
      created_at: new Date(),
    };
    setMessages(prev => [...prev, aiMsg]);
    setSending(false);

    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
  }

  function renderMsg({ item, index }: { item: Message; index: number }) {
    const prev = index > 0 ? messages[index - 1] : null;
    const showDate =
      !prev ||
      fmtDate(item.created_at) !== fmtDate(prev.created_at);

    const isUser = item.role === 'user';

    return (
      <>
        {showDate && (
          <View style={s.dateDivider}>
            <Text style={s.dateTxt}>{fmtDate(item.created_at)}</Text>
          </View>
        )}
        <View style={[s.row, isUser ? s.rowUser : s.rowAI]}>
          {!isUser && (
            <View style={s.avatar}>
              <Text style={s.avatarTxt}>K</Text>
            </View>
          )}
          <View style={[s.bubble, isUser ? s.bubbleUser : s.bubbleAI]}>
            <Text style={[s.msgTxt, isUser && s.msgTxtUser]}>{item.content}</Text>
            <Text style={[s.timeTxt, isUser && s.timeTxtUser]}>{fmt(item.created_at)}</Text>
          </View>
        </View>
      </>
    );
  }

  // 입력창 하단 패딩 (safe area)
  const bottomBarBottomPad = Platform.OS === 'ios' ? insets.bottom : Math.max(insets.bottom, 8);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* ── 헤더 ─────────────────────────────────────────────── */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="chevron-back" size={24} color={TERRACOTTA} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <View style={s.headerBadge}>
            <Text style={s.headerBadgeTxt}>K</Text>
          </View>
          <Text style={s.headerTitle}>KERRI 도우미</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* ── 본문: KeyboardAvoidingView ───────────────────────── */}
      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {/* 메시지 리스트 */}
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={i => i.id}
          renderItem={renderMsg}
          contentContainerStyle={[
            s.listContent,
            { paddingBottom: showFaq ? 0 : 16 },
          ]}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: false })
          }
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            <>
              {/* AI 응답 중 인디케이터 */}
              {sending && (
                <View style={s.typingRow}>
                  <View style={s.avatar}>
                    <Text style={s.avatarTxt}>K</Text>
                  </View>
                  <View style={[s.bubble, s.bubbleAI, s.typingBubble]}>
                    <ActivityIndicator size="small" color={TERRACOTTA} />
                  </View>
                </View>
              )}
              {/* 자주 묻는 질문 */}
              {showFaq && (
                <View style={s.faqSection}>
                  <Text style={s.faqTitle}>💬 자주 묻는 질문</Text>
                  {FAQ_ITEMS.map(item => (
                    <TouchableOpacity
                      key={item.id}
                      style={s.faqItem}
                      activeOpacity={0.7}
                      onPress={() => handleSend(item.question)}
                    >
                      <Text style={s.faqTxt}>{item.question}</Text>
                      <Ionicons name="chevron-forward" size={14} color={TEXT_MUTED} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </>
          }
        />

        {/* ── 입력창 (키보드 위에 고정) ─────────────────────── */}
        <View
          style={[
            s.inputBar,
            { paddingBottom: bottomBarBottomPad + 8 },
          ]}
        >
          <View style={s.inputWrap}>
            <TextInput
              style={s.textInput}
              value={input}
              onChangeText={setInput}
              placeholder="궁금한 점을 입력해 주세요"
              placeholderTextColor={TEXT_MUTED}
              multiline
              maxLength={500}
              returnKeyType="send"
              onSubmitEditing={() => canSend && handleSend()}
              blurOnSubmit={false}
            />
            <TouchableOpacity
              style={[s.sendBtn, canSend ? s.sendBtnActive : s.sendBtnDisabled]}
              onPress={() => handleSend()}
              disabled={!canSend}
              activeOpacity={0.8}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            >
              <Ionicons
                name="send"
                size={18}
                color="#fff"
              />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  flex: {
    flex: 1,
  },

  // ── 헤더 ──────────────────────────────────────────────────
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: CARD_WHITE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: TERRACOTTA,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerBadgeTxt: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: TEXT_PRIMARY,
  },

  // ── 메시지 리스트 ──────────────────────────────────────────
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  dateDivider: {
    alignItems: 'center',
    marginVertical: 12,
  },
  dateTxt: {
    fontSize: 12,
    color: TEXT_MUTED,
    backgroundColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 10,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 10,
    gap: 8,
  },
  rowUser: {
    flexDirection: 'row-reverse',
  },
  rowAI: {},
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: TERRACOTTA,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  avatarTxt: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
  },
  bubble: {
    maxWidth: '75%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleUser: {
    backgroundColor: TERRACOTTA,
    borderBottomRightRadius: 4,
  },
  bubbleAI: {
    backgroundColor: CARD_WHITE,
    borderBottomLeftRadius: 4,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  typingBubble: {
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 10,
    gap: 8,
  },
  msgTxt: {
    fontSize: 15,
    color: TEXT_PRIMARY,
    lineHeight: 22,
  },
  msgTxtUser: {
    color: '#fff',
  },
  timeTxt: {
    fontSize: 11,
    color: TEXT_MUTED,
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  timeTxtUser: {
    color: 'rgba(255,255,255,0.65)',
  },

  // ── 자주 묻는 질문 ─────────────────────────────────────────
  faqSection: {
    marginTop: 8,
    marginBottom: 16,
  },
  faqTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: TEXT_MUTED,
    marginBottom: 10,
    paddingLeft: 2,
  },
  faqItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: FAQ_BG,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#F0E0D6',
  },
  faqTxt: {
    fontSize: 14,
    color: TEXT_PRIMARY,
    flex: 1,
    marginRight: 8,
    lineHeight: 20,
  },

  // ── 입력창 ─────────────────────────────────────────────────
  inputBar: {
    backgroundColor: CARD_WHITE,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingHorizontal: 12,
    paddingTop: 10,
    // z-index로 채팅 콘텐츠 위에 표시
    zIndex: 10,
    elevation: 10,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: TEXT_PRIMARY,
    backgroundColor: INPUT_BG,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    maxHeight: 120,
    minHeight: 44,
    lineHeight: 22,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  sendBtnActive: {
    backgroundColor: TERRACOTTA,
  },
  sendBtnDisabled: {
    backgroundColor: TERRACOTTA_DISABLED,
  },
});
