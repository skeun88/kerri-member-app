-- 학부모가 자녀의 member row 읽기 가능
DROP POLICY IF EXISTS "parent_view_child_member" ON public.members;
CREATE POLICY "parent_view_child_member" ON public.members
  FOR SELECT
  USING (
    id IN (
      SELECT pp.member_id FROM public.parent_profiles pp
      WHERE pp.user_id = auth.uid() AND pp.is_active = true AND pp.member_id IS NOT NULL
    )
  );

-- 학부모가 자녀의 lesson_members 읽기 가능
DROP POLICY IF EXISTS "parent_view_child_lesson_members" ON public.lesson_members;
CREATE POLICY "parent_view_child_lesson_members" ON public.lesson_members
  FOR SELECT
  USING (
    member_id IN (
      SELECT pp.member_id FROM public.parent_profiles pp
      WHERE pp.user_id = auth.uid() AND pp.is_active = true AND pp.member_id IS NOT NULL
    )
  );

-- 학부모가 자녀가 참여한 레슨 읽기 가능
DROP POLICY IF EXISTS "parent_view_child_lessons" ON public.lessons;
CREATE POLICY "parent_view_child_lessons" ON public.lessons
  FOR SELECT
  USING (
    id IN (
      SELECT lm.lesson_id FROM public.lesson_members lm
      INNER JOIN public.parent_profiles pp ON lm.member_id = pp.member_id
      WHERE pp.user_id = auth.uid() AND pp.is_active = true
    )
  );
