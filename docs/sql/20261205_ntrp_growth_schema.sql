-- ======================================================
-- KERRI 성장 기록 개편 — DB 마이그레이션
-- 작성: 2026-12-05
-- Karen이 Supabase 대시보드 SQL Editor에서 직접 실행
-- NTRP 1.0~5.0 (0.5 단위, 9단계)
-- ======================================================

-- ── 1. 동작별 현재 레벨 ──────────────────────────────────────────
-- 회원당 6행 (stroke별). 쓰기는 Edge Function(service_role)만.
CREATE TABLE IF NOT EXISTS public.member_stroke_levels (
  member_id    uuid        NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  stroke       text        NOT NULL
                 CHECK (stroke IN ('forehand','backhand','serve','volley','footwork','rally')),
  level        numeric(3,2) NOT NULL
                 CHECK (level IN (1.00,1.50,2.00,2.50,3.00,3.50,4.00,4.50,5.00)),
  source       text        NOT NULL DEFAULT 'ai'
                 CHECK (source IN ('coach_initial','ai','coach_confirmed','coach_edited','auto')),
  certified_at  timestamptz,
  certified_by  uuid REFERENCES public.coach_profiles(id) ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, stroke)
);

CREATE INDEX IF NOT EXISTS member_stroke_levels_member_idx
  ON public.member_stroke_levels(member_id);

ALTER TABLE public.member_stroke_levels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "msl: member read own"
  ON public.member_stroke_levels FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

CREATE POLICY "msl: coach read their members"
  ON public.member_stroke_levels FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members
      WHERE coach_id = (
        SELECT id FROM public.coach_profiles WHERE auth_user_id = auth.uid()
      )
    )
  );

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
-- process-lesson이 레슨 1회당 n건 삽입. 쓰기는 service_role만.
CREATE TABLE IF NOT EXISTS public.level_evidence (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id       uuid        NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  lesson_plan_id  uuid        REFERENCES public.lesson_plans(id) ON DELETE SET NULL,
  stroke          text        NOT NULL
                    CHECK (stroke IN ('forehand','backhand','serve','volley','footwork','rally')),
  type            text        NOT NULL
                    CHECK (type IN ('error_pattern','success','metric','test')),
  fact            text        NOT NULL,
  metric          jsonb,
  context         text        CHECK (context IN ('feeding','live_rally','match','test')),
  quote           text,
  t               text,        -- 타임스탬프 (mm:ss)
  signal          text        CHECK (signal IN ('up','same','down')),
  confidence      numeric(3,2) CHECK (confidence BETWEEN 0.00 AND 1.00),
  weight          numeric(3,2),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS level_evidence_member_stroke_idx
  ON public.level_evidence(member_id, stroke);
CREATE INDEX IF NOT EXISTS level_evidence_lesson_idx
  ON public.level_evidence(lesson_plan_id);

ALTER TABLE public.level_evidence ENABLE ROW LEVEL SECURITY;

CREATE POLICY "le: member read own"
  ON public.level_evidence FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

CREATE POLICY "le: coach read their members"
  ON public.level_evidence FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members
      WHERE coach_id = (
        SELECT id FROM public.coach_profiles WHERE auth_user_id = auth.uid()
      )
    )
  );


-- ── 3. 월간 스냅샷 ────────────────────────────────────────────
-- 첫 리포트 날짜 기준 1달 단위로 삽입 (캘린더 1일 아님).
-- 예: 첫 리포트 12/5 → 1월 스냅샷 1/5, 2월 스냅샷 2/5
-- 차트에서 1달 전 점선(비교선)으로 사용.
-- snapshot_date = 해당 스냅샷의 기준 날짜
CREATE TABLE IF NOT EXISTS public.member_level_snapshots (
  member_id      uuid  NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  snapshot_date  date  NOT NULL, -- 첫 리포트 날짜 + N개월 (예: 2027-01-05)
  levels         jsonb NOT NULL, -- {"forehand":2.5,"backhand":2.0,...}
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, snapshot_date)
);

ALTER TABLE public.member_level_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "mls: member read own"
  ON public.member_level_snapshots FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

CREATE POLICY "mls: coach read their members"
  ON public.member_level_snapshots FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members
      WHERE coach_id = (
        SELECT id FROM public.coach_profiles WHERE auth_user_id = auth.uid()
      )
    )
  );


-- ── 4. 회원 목표 ──────────────────────────────────────────────
-- 회원이 직접 쓰고 읽는다. 1인 1행.
CREATE TABLE IF NOT EXISTS public.member_goals (
  member_id    uuid        PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  target_ntrp  numeric(3,2) NOT NULL
                 CHECK (target_ntrp IN (1.00,1.50,2.00,2.50,3.00,3.50,4.00,4.50,5.00)),
  set_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.member_goals ENABLE ROW LEVEL SECURITY;

-- 회원: 읽기+쓰기 (본인 행만)
CREATE POLICY "mg: member rw own"
  ON public.member_goals FOR ALL
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

-- 코치: 담당 회원 읽기
CREATE POLICY "mg: coach read their members"
  ON public.member_goals FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members
      WHERE coach_id = (
        SELECT id FROM public.coach_profiles WHERE auth_user_id = auth.uid()
      )
    )
  );


-- ── 5. 코치 레벨 확인 요청 ────────────────────────────────────
-- 매달 1일 cron이 pending 행 삽입. 코치가 approv/edit. 7일 무응답→auto.
CREATE TABLE IF NOT EXISTS public.coach_level_reviews (
  id           uuid  PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id    uuid  NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  coach_id     uuid  NOT NULL REFERENCES public.coach_profiles(id) ON DELETE CASCADE,
  proposed     jsonb NOT NULL,  -- AI 제안 {"forehand":2.5,...}
  final        jsonb,            -- 코치 최종 확정 (null이면 미완)
  status       text  NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','approved','edited','auto')),
  due_at       timestamptz NOT NULL,
  resolved_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clr_member_idx ON public.coach_level_reviews(member_id);
CREATE INDEX IF NOT EXISTS clr_coach_status_idx ON public.coach_level_reviews(coach_id, status);

ALTER TABLE public.coach_level_reviews ENABLE ROW LEVEL SECURITY;

-- 코치: 본인 담당 항목 읽기+쓰기
CREATE POLICY "clr: coach rw own"
  ON public.coach_level_reviews FOR ALL
  USING (
    coach_id = (
      SELECT id FROM public.coach_profiles WHERE auth_user_id = auth.uid()
    )
  );

-- 회원: 본인 항목 읽기
CREATE POLICY "clr: member read own"
  ON public.coach_level_reviews FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );


-- ── 6. 드릴 완료 체크 ─────────────────────────────────────────
-- 회원이 직접 체크. 점수에는 반영 안 됨 (참여 지표).
CREATE TABLE IF NOT EXISTS public.drill_completions (
  id              uuid  PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id       uuid  NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  lesson_plan_id  uuid  REFERENCES public.lesson_plans(id) ON DELETE SET NULL,
  drill           text  NOT NULL,
  completed_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dc_member_idx ON public.drill_completions(member_id);

ALTER TABLE public.drill_completions ENABLE ROW LEVEL SECURITY;

-- 회원: 읽기+쓰기 (본인 행만)
CREATE POLICY "dc: member rw own"
  ON public.drill_completions FOR ALL
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );


-- ======================================================
-- 적용 후 확인 쿼리
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN (
--     'member_stroke_levels','level_evidence',
--     'member_level_snapshots','member_goals',
--     'coach_level_reviews','drill_completions'
--   );
-- ======================================================
