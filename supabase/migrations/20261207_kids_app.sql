-- ============================================================
-- KERRI 키즈 앱 초기 스키마
-- 2026-12-07
-- Karen이 Supabase 대시보드 > SQL Editor에서 실행
-- ============================================================

-- ── 1. members 테이블에 키즈 필드 추가 ───────────────────────
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS school text,
  ADD COLUMN IF NOT EXISTS grade integer CHECK (grade BETWEEN 1 AND 6),
  ADD COLUMN IF NOT EXISTS guardian_name text,
  ADD COLUMN IF NOT EXISTS guardian_phone text,
  ADD COLUMN IF NOT EXISTS app_variant text NOT NULL DEFAULT 'tennis';

-- ── 2. 키즈 플레이스홀더 코치 auth.users 생성 ────────────────
-- 로그인 목적 없음; coach_id FK 충족용
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, is_super_admin
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  'aaaaaaaa-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'kids-placeholder@kerri.app',
  '',
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}',
  '{"display_name":"케리 키즈"}',
  false
)
ON CONFLICT (id) DO NOTHING;

-- ── 3. 키즈 플레이스홀더 코치 프로필 ─────────────────────────
INSERT INTO public.coach_profiles (
  id, coach_id, display_name, academy_name, sport,
  show_coaching_journey, is_public, total_members_ever,
  created_at, updated_at
)
VALUES (
  extensions.uuid_generate_v4(),
  'aaaaaaaa-0000-4000-8000-000000000001',
  '케리 키즈',
  '케리 키즈 센터',
  'kids',
  false, false, 0,
  now(), now()
)
ON CONFLICT DO NOTHING;

-- ── 4. 키즈 반 테이블 ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kids_classes (
  id          uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  coach_id    uuid NOT NULL REFERENCES auth.users(id),
  name        text NOT NULL,              -- 예: "월수금 오후반"
  schedule_days integer[],               -- [1,3,5] 월=1 ~ 일=7
  start_time  time,
  duration_minutes integer DEFAULT 60,
  location    text,
  instructor_name text,
  max_members integer,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.kids_classes ENABLE ROW LEVEL SECURITY;

-- 코치만 자기 반 조회/수정
CREATE POLICY "coach manages own classes"
  ON public.kids_classes
  USING (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());

-- ── 5. 반-회원 연결 테이블 ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kids_class_members (
  id        uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  class_id  uuid NOT NULL REFERENCES public.kids_classes(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  joined_at date NOT NULL DEFAULT CURRENT_DATE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (class_id, member_id)
);

ALTER TABLE public.kids_class_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "coach manages class members"
  ON public.kids_class_members
  USING (
    class_id IN (
      SELECT id FROM public.kids_classes WHERE coach_id = auth.uid()
    )
  )
  WITH CHECK (
    class_id IN (
      SELECT id FROM public.kids_classes WHERE coach_id = auth.uid()
    )
  );

CREATE POLICY "member reads own class membership"
  ON public.kids_class_members FOR SELECT
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

-- kids_class_members 생성 후에 kids_classes 회원 조회 정책 추가
CREATE POLICY "member reads own class"
  ON public.kids_classes FOR SELECT
  USING (
    id IN (
      SELECT class_id FROM public.kids_class_members
      WHERE member_id IN (
        SELECT id FROM public.members WHERE auth_user_id = auth.uid()
      )
    )
  );
