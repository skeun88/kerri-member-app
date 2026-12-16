import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  TouchableOpacity,
  Text,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Colors } from '../lib/theme';

// Arc paths: center=(20,20), r=16, 105° each with 15° gaps
// Arc 1: -90° → 15°,  Arc 2: 30° → 135°,  Arc 3: 150° → 255°
const ARC1 = 'M 20 4 A 16 16 0 0 1 35.455 24.141';
const ARC2 = 'M 33.856 28 A 16 16 0 0 1 8.686 31.314';
const ARC3 = 'M 6.144 28 A 16 16 0 0 1 15.859 4.545';

interface Props {
  onRetry?: () => void;
  timeoutMs?: number;
  /**
   * true로 바뀌면 200ms fade-out 후 onHidden 호출.
   * _layout에서 isNavigationReady가 true가 되면 hiding=true를 넘기고,
   * onHidden 콜백에서 LoadingScreen을 unmount한다.
   * 이렇게 하면 Stack 렌더 직전 흰 화면 플래시가 없어진다.
   */
  hiding?: boolean;
  onHidden?: () => void;
}

export function LoadingScreen({ onRetry, timeoutMs = 5000, hiding = false, onHidden }: Props) {
  const [showRetry, setShowRetry] = useState(false);
  const rotation = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  // 최신 onHidden 참조 유지 (stale closure 방지)
  const onHiddenRef = useRef(onHidden);
  useEffect(() => { onHiddenRef.current = onHidden; }, [onHidden]);

  // fade-in 완료 여부 / hiding 요청 pending 여부 추적
  const fadeInDoneRef = useRef(false);
  const hidingRef = useRef(hiding);
  useEffect(() => { hidingRef.current = hiding; }, [hiding]);

  const startFadeOut = useCallback(() => {
    Animated.timing(opacity, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onHiddenRef.current?.();
    });
  }, [opacity]);

  useEffect(() => {
    const timer = setTimeout(() => setShowRetry(true), timeoutMs);
    return () => clearTimeout(timer);
  }, [timeoutMs]);

  // mount: fade-in + spinner 시작
  // fade-in 완료 콜백에서 hiding이 pending 중이면 즉시 fade-out 시작
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      fadeInDoneRef.current = true;
      if (hidingRef.current) {
        startFadeOut();
      }
    });
    Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      })
    ).start();
  }, [rotation, opacity, startFadeOut]);

  // hiding=true → fade-in이 이미 완료된 경우에만 즉시 fade-out
  // 미완료인 경우 위의 fade-in 완료 콜백이 처리
  useEffect(() => {
    if (!hiding) return;
    if (fadeInDoneRef.current) {
      startFadeOut();
    }
  }, [hiding, startFadeOut]);

  const spin = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.content, { opacity }]}>
        <Text style={styles.wordmark}>KERRI</Text>
        {showRetry ? (
          <TouchableOpacity onPress={onRetry} style={styles.retryButton} activeOpacity={0.7}>
            <Text style={styles.retryText}>다시 시도</Text>
          </TouchableOpacity>
        ) : (
          <Animated.View style={[styles.spinnerWrap, { transform: [{ rotate: spin }] }]}>
            <Svg width={40} height={40} viewBox="0 0 40 40">
              <Path d={ARC1} stroke="#C0755A" strokeWidth={3.5} fill="none" strokeLinecap="round" />
              <Path d={ARC2} stroke="#E8C9BD" strokeWidth={3.5} fill="none" strokeLinecap="round" />
              <Path d={ARC3} stroke="#F8EEE9" strokeWidth={3.5} fill="none" strokeLinecap="round" />
            </Svg>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    // Stack 위에 overlay — position:absolute로 커버하고 fade-out 후 unmount
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.background,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 60,
  },
  wordmark: {
    fontSize: 76,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: 2,
    marginBottom: 48,
  },
  spinnerWrap: {
    width: 40,
    height: 40,
  },
  retryButton: {
    paddingVertical: 8,
    paddingHorizontal: 24,
    borderWidth: 1,
    borderColor: '#C0755A',
    borderRadius: 20,
    marginTop: 48,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#C0755A',
  },
});
