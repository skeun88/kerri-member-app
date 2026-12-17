import { useCallback, useEffect, useRef, useState } from 'react';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

import { Stack, useRouter, useSegments } from 'expo-router';
import { Session } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, getMyMemberRow } from '../lib/supabase';
import { AppState, AppStateStatus, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { registerMemberPushToken } from '../lib/notifications';
import { LoadingScreen } from '../components/LoadingScreen';
import { configureRevenueCat } from '../lib/revenueCat';
import * as Notifications from 'expo-notifications';

export default function RootLayout() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [isNavigationReady, setIsNavigationReady] = useState(false);
  const router = useRouter();
  const segments = useSegments() as string[];
  const segmentsRef = useRef(segments);
  useEffect(() => { segmentsRef.current = segments; }, [segments]);
  const sessionRef = useRef(session);
  useEffect(() => { sessionRef.current = session; }, [session]);
  const isNavReadyRef = useRef(false);
  useEffect(() => { isNavReadyRef.current = isNavigationReady; }, [isNavigationReady]);

  const initSession = useCallback(() => {
    setLoading(true);
    setOnboardingChecked(false);
    setIsNavigationReady(false);
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    }).catch((e) => {
      console.error('[AUTH] getSession 실패:', e);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    initSession();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('[AUTH] onAuthStateChange:', event, session?.user?.id ?? 'null');
      setSession(session);
      if (session?.user) { try { configureRevenueCat(session.user.id); } catch {} }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (loading) return;
    if (segments.length === 0) return;

    const seg0 = segments[0] as string | undefined;
    const seg1 = segments[1] as string | undefined;
    const inAuth = seg0 === '(auth)';
    const inOnboarding = seg0 === '(auth)' && (seg1 === 'onboarding' || seg1 === 'kids-onboarding');
    const inQrOnboarding = seg0 === 'qr-onboarding';
    const inParent = seg0 === '(parent)';

    if (!session) {
      if (!inAuth && !inQrOnboarding) {
        router.replace('/(auth)/login');
      }
      // Android bridge에서 segments가 늦게 업데이트될 수 있어 navigation 호출 직후 ready 처리
      setIsNavigationReady(true);
      return;
    }

    if (!onboardingChecked) {
      if (inOnboarding || inParent) {
        setOnboardingChecked(true);
        setIsNavigationReady(true);
      } else {
        checkOnboarding();
      }
    }
  }, [session, loading, segments, onboardingChecked]);
useEffect(() => {
    if (!session) return;
    registerMemberPushToken().catch(e => console.error('[PUSH] 등록 실패:', e));
  }, [session]);

  // 앱이 포그라운드로 복귀할 때 토큰 재등록 (다른 기기 로그아웃으로 토큰이 지워진 경우 복구)
  useEffect(() => {
    const handleAppState = (nextState: AppStateStatus) => {
      if (nextState === 'active' && session) {
        registerMemberPushToken().catch(e => console.error('[PUSH] 포그라운드 재등록 실패:', e));
      }
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, [session]);

  // 포그라운드 복귀 시 로딩 화면 재표시 + 세션 재확인
  // showLoading은 첫 로딩 완료 후 false가 되어 JS 상태로 유지됨 — 복귀 시 명시적으로 리셋 필요
  useEffect(() => {
    let prevState = AppState.currentState;
    const handleForeground = (nextState: AppStateStatus) => {
      if (nextState === 'active' && prevState !== 'active') {
        setShowLoading(true);
        initSession();
      }
      prevState = nextState;
    };
    const sub = AppState.addEventListener('change', handleForeground);
    return () => sub.remove();
  }, [initSession]);

  // 푸시 알림 탭 → 화면 이동 (앱이 백그라운드/종료 상태에서 열릴 때)
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data as Record<string, unknown>;
      const screen = data?.screen as string | undefined;
      if (!screen) return;
      switch (screen) {
        case 'schedule':  router.push('/(tabs)/schedule'); break;
        case 'report':    router.push('/(tabs)/report');   break;
        case 'chat':      router.push('/coach-chat');      break;
        case 'notifications': router.push('/notifications'); break;
        default: break;
      }
    });
    return () => sub.remove();
  }, []);

  // Android bridge 폴백: segments가 [] 에서 업데이트되지 않으면
  // navigation effect가 영원히 실행되지 않아 로딩 화면 무한 대기 발생
  // loading 완료 후 2.5초 내 isNavigationReady가 설정되지 않으면 직접 처리
  useEffect(() => {
    if (loading) return;
    const id = setTimeout(() => {
      if (isNavReadyRef.current) return;
      if (!sessionRef.current) {
        try { router.replace('/(auth)/login'); } catch {}
        setIsNavigationReady(true);
      } else {
        checkOnboarding();
      }
    }, 2500);
    return () => clearTimeout(id);
  // loading 변경 시에만 타이머 재시작, 나머지는 ref로 최신값 접근
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  async function checkOnboarding() {
    setOnboardingChecked(true);
    try {
      // 학부모 유형: parent_profiles 서버 검증 후 분기
      const userType = await AsyncStorage.getItem('kerri_login_user_type').catch(() => null);
      if (userType === 'parent') {
        try {
          const { data: { session: curSession } } = await supabase.auth.getSession();
          if (curSession) {
            const { data: parentProfile } = await supabase
              .from('parent_profiles')
              .select('id, is_active')
              .eq('user_id', curSession.user.id)
              .maybeSingle();

            if (!parentProfile || !parentProfile.is_active) {
              // 미활성화 또는 비활성 학부모 → 로그인으로 돌려보냄
              await supabase.auth.signOut();
              router.replace('/(auth)/login');
              setIsNavigationReady(true);
              return;
            }
          }
        } catch {
          // 네트워크 오류 시 현재 경로 유지
        }
        const curSeg0 = segmentsRef.current[0] as string | undefined;
        if (curSeg0 !== '(parent)') {
          router.replace('/(parent)');
        }
        setIsNavigationReady(true);
        return;
      }

      // Android 네트워크 지연 대비: getMyMemberRow (getUser + DB 쿼리) 8초 타임아웃
      const member = await Promise.race([
        getMyMemberRow(),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 8000)),
      ]);
      // await 이후엔 최신 segments를 ref에서 읽음 (stale closure 방지)
      const curSeg0 = segmentsRef.current[0] as string | undefined;
      const curSeg1 = segmentsRef.current[1] as string | undefined;

      if (!member) {
        // member row 없음 — 학부모 계정인지 서버에서 확인 (AsyncStorage 우회 방지)
        try {
          const { data: { session: curSession } } = await supabase.auth.getSession();
          if (curSession) {
            const { data: parentProfile, error: parentErr } = await supabase
              .from('parent_profiles')
              .select('id, is_active')
              .eq('user_id', curSession.user.id)
              .maybeSingle();

            if (!parentErr) {
              if (parentProfile?.is_active) {
                await AsyncStorage.setItem('kerri_login_user_type', 'parent').catch(() => {});
                router.replace('/(parent)');
                setIsNavigationReady(true);
                return;
              }
              // DB 응답은 왔는데 멤버도 학부모도 아닌 계정 → 로그아웃
              await supabase.auth.signOut().catch(() => {});
              router.replace('/(auth)/login');
              setIsNavigationReady(true);
              return;
            }
          }
        } catch {
          // 네트워크 오류 — 아래 fallback
        }
        // parent 체크 실패(네트워크) 시 기존 흐름 유지
        if (curSeg0 === '(auth)') {
          router.replace('/(tabs)');
        }
        setIsNavigationReady(true);
        return;
      }

      const needsOnboarding = !member.onboarding_completed;
      const inOnboarding = curSeg1 === 'onboarding' || curSeg1 === 'kids-onboarding';
      const appVariant = process.env.EXPO_PUBLIC_APP_VARIANT;

      if (needsOnboarding && !inOnboarding) {
        if (appVariant === 'kids') {
          router.replace('/(auth)/kids-onboarding');
        } else {
          router.replace('/(auth)/onboarding');
        }
      } else if (!needsOnboarding && curSeg0 === '(auth)') {
        router.replace('/(tabs)');
      }
      setIsNavigationReady(true);
    } catch {
      const curSeg0 = segmentsRef.current[0] as string | undefined;
      if (curSeg0 === '(auth)') {
        router.replace('/(tabs)');
      }
      setIsNavigationReady(true);
    }
  }

  // showLoading: LoadingScreen이 화면에 뜨 있는지 여부
  // isNavigationReady 되면 hiding=true → 200ms fade-out 후 onHidden에서 false
  const [showLoading, setShowLoading] = useState(true);
  const isHiding = !loading && isNavigationReady;

  return (
    <GestureHandlerRootView style={styles.flex}>
      {/* Stack은 항상 렌더: LoadingScreen이 위에 overlay되어 커버함 */}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="(parent)" />
        <Stack.Screen name="qr-onboarding" />
        <Stack.Screen name="subscription" />
        <Stack.Screen name="write-review" />
        <Stack.Screen name="kids" />
      </Stack>
      {showLoading && (
        <LoadingScreen
          onRetry={initSession}
          hiding={isHiding}
          onHidden={() => setShowLoading(false)}
        />
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
