-- 그룹 레슨 슬롯: 코치가 개설하는 그룹 레슨 시간대
CREATE TABLE IF NOT EXISTS public.group_lesson_slots (
  id              uuid        NOT NULL DEFAULT extensions.uuid_generate_v4(),
  coach_id        uuid        NOT NULL,
  date            date        NOT NULL,
  start_time      time        NOT NULL,
  end_time        time        NOT NULL,
  title           text,
  level_group     text        NOT NULL DEFAULT 'beginner',
  -- 'beginner' = NTRP 2.0 이하, 'intermediate' = NTRP 2.5~3.0, 'advanced' = NTRP 3.5 이상
  max_capacity    integer     NOT NULL DEFAULT 3,
  location        text,
  notes           text,
  status          text        NOT NULL DEFAULT 'open',
  -- 'open' | 'full' | 'cancelled'
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_lesson_slots_pkey PRIMARY KEY (id),
  CONSTRAINT group_lesson_slots_level_group_check
    CHECK (level_group IN ('beginner', 'intermediate', 'advanced')),
  CONSTRAINT group_lesson_slots_status_check
    CHECK (status IN ('open', 'full', 'cancelled'))
);

ALTER TABLE public.group_lesson_slots ENABLE ROW LEVEL SECURITY;

-- 회원은 자기 코치가 만든 슬롯만 조회
CREATE POLICY "members can view their coach slots"
  ON public.group_lesson_slots FOR SELECT
  USING (
    coach_id IN (
      SELECT coach_id FROM public.members
      WHERE auth_user_id = auth.uid() AND is_active = true
    )
  );

-- 코치는 자신의 슬롯 전체 관리
CREATE POLICY "coaches can manage their slots"
  ON public.group_lesson_slots FOR ALL
  USING (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());


-- 그룹 레슨 예약: 회원이 슬롯에 예약
CREATE TABLE IF NOT EXISTS public.group_lesson_bookings (
  id          uuid        NOT NULL DEFAULT extensions.uuid_generate_v4(),
  slot_id     uuid        NOT NULL REFERENCES public.group_lesson_slots(id) ON DELETE CASCADE,
  member_id   uuid        NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  coach_id    uuid        NOT NULL,
  status      text        NOT NULL DEFAULT 'confirmed',
  -- 'confirmed' | 'cancelled'
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_lesson_bookings_pkey PRIMARY KEY (id),
  CONSTRAINT group_lesson_bookings_unique UNIQUE (slot_id, member_id),
  CONSTRAINT group_lesson_bookings_status_check
    CHECK (status IN ('confirmed', 'cancelled'))
);

ALTER TABLE public.group_lesson_bookings ENABLE ROW LEVEL SECURITY;

-- 회원은 자신의 예약만 관리
CREATE POLICY "members can manage their own bookings"
  ON public.group_lesson_bookings FOR ALL
  USING (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  )
  WITH CHECK (
    member_id IN (
      SELECT id FROM public.members WHERE auth_user_id = auth.uid()
    )
  );

-- 코치는 자기 슬롯의 예약 조회
CREATE POLICY "coaches can view slot bookings"
  ON public.group_lesson_bookings FOR SELECT
  USING (coach_id = auth.uid());

-- 코치가 슬롯 status를 업데이트할 수 있도록 service_role도 허용
-- (회원 앱에서 예약 완료 시 slot status를 'full'로 바꾸는 로직을 위해)
CREATE POLICY "members can update slot status"
  ON public.group_lesson_slots FOR UPDATE
  USING (
    coach_id IN (
      SELECT coach_id FROM public.members
      WHERE auth_user_id = auth.uid() AND is_active = true
    )
  )
  WITH CHECK (
    coach_id IN (
      SELECT coach_id FROM public.members
      WHERE auth_user_id = auth.uid() AND is_active = true
    )
  );
