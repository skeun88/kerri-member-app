-- ======================================================
-- KERRI 성장 기록 개편 — DB 마이그레이션
-- 작성: 2026-12-05 / 수정: 2026-12-05 (스키마 확인 후 최종 교정)
-- Karen이 Supabase 대시보드 SQL Editor에서 직접 실행
-- NTRP 1.0~5.0 (0.1 단위)
--
-- ■ coach_id 의미 통일 (2026-12-05 확인)
--   members.coach_id        = auth uid
--   coach_profiles.coach_id = auth uid (coach_profiles.id는 별도 PK)
--   새 테이블의 coach 참조 컬럼은 모두 auth uid 직접 저장 (FK 없음)
--   이유: 같은 auth uid가 coach_profiles에 한 행 있다고 보장되지 않으면
--         FK로 묶으면 INSERT 실패, = (SELECT ...) 서브쿼리는 2행 이상 시 런타임 에러
--
-- ■ 레벨 하락 금지: DB BEFORE UPDATE 트리거로 강제
--   source='ai' + NEW.level < OLD.level → EXCEPTION → 갱신 차단
--   코치 수동 하락 허용 (오평가 교정)
--
-- ■ 코치 쓰기 경로: Edge Function(service_role) 전용 (Option B)
--   코치 INSERT/UPDATE RLS 없음
--   member_stroke_levels + coach_level_reviews + level_evidence 원자적 갱신 보장
--
-- ■ 출발점: 코치 coach_initial → AI 조정
-- ======================================================

-- ── 1. 동작별 현재 레벨 ──────────────────────────────────────────
-- 코치 쓰기: confirm-member-level Edge Function(service_role)
-- certified_by: auth uid 직접 (FK 없음 — coach_profiles unique 보장 없음)
CREATE TABLE IF NOT EXISTS public.member_stroke_levels (
  member_id    uuid         NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  stroke       text         NOT NULL
                 CHECK (stroke IN ('forehand','backhand','serve','volley','footwork','rally')),
  level        numeric(3,1) NOT NULL
                 CHECK (level >= 1.0 AND level <= 5.0),
  source       text         NOT NULL DEFAULT 'ai'
                 CHECK (source IN ('coach_initial','ai','coach_confirmed','coach_edited','auto')),
  certified_at timestamptz,
  certified_by uuid,
  updated_at   timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, stroke)
);

CREATE INDEX IF NOT EXISTS member_stroke_levels_member_idx
  ON public.member_stroke_levels(member_id);

ALTER TABLE public.member_stroke_levels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "msl: member read own"
  ON public.member_stroke_levels FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

CREATE POLICY "msl: coach read their members"
  ON public.member_stroke_levels FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE coach_id = auth.uid()
    )
  );

-- 코치 INSERT/UPDATE 없음 — confirm-member-level EF(service_role) 전용

-- ── 레벨 하락 금지 트리거 (DB 레벨 강제)
-- AI(source='ai')가 UPDATE할 때 level < 현재값이면 EXCEPTION → 차단
-- 코치 source(coach_initial/coach_edited/coach_confirmed/auto)는 하락 허용
CREATE OR REPLACE FUNCTION public.block_ai_level_drop()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source = 'ai' AND NEW.level < OLD.level THEN
    RAISE EXCEPTION
      'AI cannot lower NTRP level (stroke: %, current: %, proposed: %)',
      NEW.stroke, OLD.level, NEW.level;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS no_ai_level_drop ON public.member_stroke_levels;
CREATE TRIGGER no_ai_level_drop
  BEFORE UPDATE ON public.member_stroke_levels
  FOR EACH ROW EXECUTE FUNCTION public.block_ai_level_drop();

-- updated_at 자동 갱신
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS set_updated_at ON public.member_stroke_levels;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.member_stroke_levels
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ── 2. 근거 로그 ───────────────────────────────────────────────
-- 쓰기: service_role 전용 (process-lesson, confirm-member-level EF)
-- corrected_by: auth uid 직접 (FK 없음)
--
-- ai_level     : AI 산출 원값 (하락 포함, 항상 그대로 기록)
-- applied_level: 하락 금지 적용 후 실제 반영값
-- coach_level  : 코치 수정값 (nullable)
-- corrected_at/by: 코치 교정 시각·주체 (nullable)
CREATE TABLE IF NOT EXISTS public.level_evidence (
  id             uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id      uuid         NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  lesson_plan_id uuid         REFERENCES public.lesson_plans(id) ON DELETE SET NULL,
  stroke         text         NOT NULL
                   CHECK (stroke IN ('forehand','backhand','serve','volley','footwork','rally')),
  source         text         NOT NULL DEFAULT 'ai'
                   CHECK (source IN ('ai','coach_initial','coach_corrected')),
  type           text
                   CHECK (type IN ('error_pattern','success','metric','test')),
  fact           text,
  metric         jsonb,
  context        text         CHECK (context IN ('feeding','live_rally','match','test')),
  quote          text,
  t              text,
  signal         text         CHECK (signal IN ('up','same','down')),
  confidence     numeric(3,2) CHECK (confidence BETWEEN 0.00 AND 1.00),
  weight         numeric(3,2),
  ai_level       numeric(3,1) CHECK (ai_level IS NULL OR (ai_level >= 1.0 AND ai_level <= 5.0)),
  applied_level  numeric(3,1) CHECK (applied_level IS NULL OR (applied_level >= 1.0 AND applied_level <= 5.0)),
  coach_level    numeric(3,1) CHECK (coach_level IS NULL OR (coach_level >= 1.0 AND coach_level <= 5.0)),
  corrected_at   timestamptz,
  corrected_by   uuid,
  created_at     timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS level_evidence_member_stroke_idx
  ON public.level_evidence(member_id, stroke);
CREATE INDEX IF NOT EXISTS level_evidence_lesson_idx
  ON public.level_evidence(lesson_plan_id);

ALTER TABLE public.level_evidence ENABLE ROW LEVEL SECURITY;

CREATE POLICY "le: member read own"
  ON public.level_evidence FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

CREATE POLICY "le: coach read their members"
  ON public.level_evidence FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE coach_id = auth.uid()
    )
  );

-- INSERT/UPDATE: service_role 전용


-- ── 3. 월간 스냅샷 ────────────────────────────────────────────
-- 쓰기: service_role 전용 (월간 cron)
-- 월말 보정: PostgreSQL interval 자동 처리
--   1/29+1개월=2/28, 1/31+1개월=2/28, 1/31+3개월=4/30 (검증됨)
CREATE TABLE IF NOT EXISTS public.member_level_snapshots (
  member_id     uuid  NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  snapshot_date date  NOT NULL,
  levels        jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, snapshot_date)
);

ALTER TABLE public.member_level_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "mls: member read own"
  ON public.member_level_snapshots FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

CREATE POLICY "mls: coach read their members"
  ON public.member_level_snapshots FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE coach_id = auth.uid()
    )
  );


-- ── 4. 회원 목표 ──────────────────────────────────────────────
-- 회원이 직접 쓰고 읽는다. 1인 1행.
CREATE TABLE IF NOT EXISTS public.member_goals (
  member_id   uuid         PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  target_ntrp numeric(3,1) NOT NULL
                CHECK (target_ntrp >= 1.0 AND target_ntrp <= 5.0),
  set_at      timestamptz  NOT NULL DEFAULT now()
);

ALTER TABLE public.member_goals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "mg: member rw own"
  ON public.member_goals FOR ALL
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

CREATE POLICY "mg: coach read their members"
  ON public.member_goals FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE coach_id = auth.uid()
    )
  );


-- ── 5. 코치 레벨 확인 요청 ────────────────────────────────────
-- 쓰기: confirm-member-level EF(service_role) 전용
-- coach_id: auth uid 직접 (FK 없음 — coach_profiles unique 보장 없음)
-- proposed: AI 제안 {"forehand":2.5,...}
-- final: 코치 최종 확정 (null=미완)
CREATE TABLE IF NOT EXISTS public.coach_level_reviews (
  id          uuid  PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id   uuid  NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  coach_id    uuid  NOT NULL,
  proposed    jsonb NOT NULL,
  final       jsonb,
  status      text  NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','edited','auto')),
  due_at      timestamptz NOT NULL,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clr_member_idx ON public.coach_level_reviews(member_id);
CREATE INDEX IF NOT EXISTS clr_coach_status_idx ON public.coach_level_reviews(coach_id, status);

ALTER TABLE public.coach_level_reviews ENABLE ROW LEVEL SECURITY;

-- 코치: 본인 담당 항목 읽기 (쓰기는 EF)
CREATE POLICY "clr: coach read own"
  ON public.coach_level_reviews FOR SELECT
  TO authenticated
  USING (coach_id = auth.uid());

-- 회원: 본인 항목 읽기
CREATE POLICY "clr: member read own"
  ON public.coach_level_reviews FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );


-- ── 6. 드릴 완료 체크 ─────────────────────────────────────────
-- 회원이 직접 체크. 점수 반영 없음 (참여 지표).
CREATE TABLE IF NOT EXISTS public.drill_completions (
  id             uuid  PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id      uuid  NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  lesson_plan_id uuid  REFERENCES public.lesson_plans(id) ON DELETE SET NULL,
  drill          text  NOT NULL,
  completed_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dc_member_idx ON public.drill_completions(member_id);

ALTER TABLE public.drill_completions ENABLE ROW LEVEL SECURITY;

-- 회원: 읽기+쓰기 (본인 행만)
CREATE POLICY "dc: member rw own"
  ON public.drill_completions FOR ALL
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

-- 코치: 담당 회원 드릴 읽기
CREATE POLICY "dc: coach read their members"
  ON public.drill_completions FOR SELECT
  TO authenticated
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE coach_id = auth.uid()
    )
  );


-- ======================================================
-- 적용 후 검증 (Karen 실행)
SELECT tablename, policyname, roles, cmd FROM pg_policies
WHERE tablename IN (
  'member_stroke_levels','level_evidence',
  'member_level_snapshots','member_goals',
  'coach_level_reviews','drill_completions'
)
ORDER BY tablename, policyname;
-- roles 전부 {authenticated} 확인
-- cmd에 코치 INSERT/UPDATE/DELETE 없는지 확인
-- ======================================================
