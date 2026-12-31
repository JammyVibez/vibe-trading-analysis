-- Curriculum ordering for the Academy.
-- Without this the catalog falls back to updated_at, which puts whichever course was
-- edited most recently first instead of the intended beginner path.
ALTER TABLE public.academy_courses
  ADD COLUMN IF NOT EXISTS sort_order DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_academy_courses_sort_order
  ON public.academy_courses (sort_order);
