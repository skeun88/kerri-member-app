-- ======================================================
-- set_member_stroke_levels RPC — 코치 초기/수정 레벨 원자적 쓰기
-- 작성: 2026-12-05
-- 적용: Supabase 대시보드 → SQL Editor → Run
--
-- 목적:
--   member_stroke_levels upsert + level_evidence insert를
--   단일 Postgres 트랜잭션으로 묶어 원자성 보장
--   Edge Function(service_role)이 이 함수를 호출함
--
-- 호출 경로:
--   set-member-levels EF → supabase.rpc('set_member_stroke_levels', {...})
--   인증·권한 확인은 EF에서 완료 후 호출
-- ======================================================

CREATE OR REPLACE FUNCTION public.set_member_stroke_levels(
  p_member_id  uuid,
  p_coach_id   uuid,         -- auth uid (EF에서 JWT 검증 후 전달)
  p_levels     jsonb,        -- {"forehand":2.5,"backhand":2.0,...}
  p_source     text          -- 'coach_initial' | 'coach_edited'
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_stroke text;
  v_level  numeric(3,1);
  v_now    timestamptz := now();
BEGIN
  -- source 유효성 확인
  IF p_source NOT IN ('coach_initial', 'coach_edited') THEN
    RAISE EXCEPTION 'Invalid source: %', p_source;
  END IF;

  FOR v_stroke IN
    SELECT jsonb_object_keys(p_levels)
  LOOP
    -- 동작 이름 유효성
    IF v_stroke NOT IN ('forehand','backhand','serve','volley','footwork','rally') THEN
      RAISE EXCEPTION 'Invalid stroke: %', v_stroke;
    END IF;

    v_level := round((p_levels->>v_stroke)::numeric * 10) / 10;

    -- member_stroke_levels upsert
    INSERT INTO public.member_stroke_levels(
      member_id, stroke, level, source, certified_at, certified_by, updated_at
    )
    VALUES (p_member_id, v_stroke, v_level, p_source, v_now, p_coach_id, v_now)
    ON CONFLICT (member_id, stroke) DO UPDATE SET
      level        = EXCLUDED.level,
      source       = EXCLUDED.source,
      certified_at = EXCLUDED.certified_at,
      certified_by = EXCLUDED.certified_by,
      updated_at   = EXCLUDED.updated_at;

    -- level_evidence insert
    INSERT INTO public.level_evidence(
      member_id, stroke, source,
      applied_level, coach_level,
      corrected_at, corrected_by
    )
    VALUES (
      p_member_id, v_stroke, p_source,
      v_level, v_level,
      v_now, p_coach_id
    );
  END LOOP;
END;
$$;

-- 실행 권한: service_role만 (authenticated에는 EXECUTE 주지 않음)
REVOKE EXECUTE ON FUNCTION public.set_member_stroke_levels(uuid, uuid, jsonb, text)
  FROM PUBLIC;

-- 적용 확인
SELECT proname, prosecdef
FROM pg_proc
WHERE proname = 'set_member_stroke_levels';
-- prosecdef = false (SECURITY INVOKER, 호출자=service_role 권한으로 실행)
