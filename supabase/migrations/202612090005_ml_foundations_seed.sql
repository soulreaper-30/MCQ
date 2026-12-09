-- ============================================================================
-- Non-destructive Additive Seed for Reference Single-Assessment Replica
-- Preserves all existing tables, RLS policies, and security functions.
-- ============================================================================

-- Ensure app_settings defaults match Hindustan University single-assessment config
UPDATE public.app_settings
SET
  institution_name = 'Hindustan University',
  portal_title = 'Machine Learning Foundations Assessment',
  max_roster_capacity = COALESCE(max_roster_capacity, 92),
  default_duration_minutes = 10,
  default_per_question_seconds = 60,
  default_marks_per_question = 1.00,
  default_negative_marks = 0.00,
  default_warning_threshold = 1,
  default_max_violations = 1
WHERE id = 1;

-- Upsert primary focused examination: Machine Learning Foundations Assessment (ML101)
INSERT INTO public.examinations (
  id,
  code,
  title,
  description,
  instructions,
  department,
  total_questions,
  duration_minutes,
  per_question_seconds,
  marks_per_question,
  negative_marks,
  max_attempts,
  is_active,
  fullscreen_required,
  tab_switch_warning,
  auto_lock_on_violation,
  warning_threshold,
  max_violations,
  auto_submit_on_timeout,
  auto_lock_result_policy,
  randomize_questions,
  randomize_options,
  allow_mark_for_review,
  show_results_immediately,
  results_released,
  require_otp,
  restrict_to_eligibility_list,
  is_demo
) VALUES (
  '11111111-1111-4111-8111-111111111101',
  'ML101',
  'Machine Learning Foundations Assessment',
  'Complete all 10 multiple-choice questions within the allotted time. Each question has an independent 60-second timer and advances automatically when time expires.',
  'Clicking Start enters mandatory full-screen mode. Exiting full-screen, switching apps/tabs, splitting your screen, or copying immediately locks and force-submits your assessment.',
  'Computer Science & Engineering',
  10,
  10,
  60,
  1.00,
  0.00,
  1,
  true,
  true,
  true,
  true,
  1,
  1,
  true,
  'grade_submitted',
  false,
  false,
  false,
  true,
  true,
  false,
  false,
  false
)
ON CONFLICT (id) DO UPDATE SET
  code = EXCLUDED.code,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  instructions = EXCLUDED.instructions,
  total_questions = 10,
  duration_minutes = 10,
  per_question_seconds = 60,
  marks_per_question = 1.00,
  negative_marks = 0.00,
  max_attempts = 1,
  is_active = true,
  fullscreen_required = true,
  tab_switch_warning = true,
  auto_lock_on_violation = true,
  warning_threshold = 1,
  max_violations = 1,
  auto_submit_on_timeout = true,
  auto_lock_result_policy = 'grade_submitted',
  randomize_questions = false,
  randomize_options = false,
  show_results_immediately = true,
  results_released = true;

-- Deactivate other multi-exam demo rows so only the focused ML101 assessment is active
UPDATE public.examinations
SET is_active = false
WHERE id <> '11111111-1111-4111-8111-111111111101';

-- Upsert exact 10 reference questions for ML101 (keys isolated in question_answer_keys)
WITH ml_questions (qid, qtext, opts, correct_id, topic, ord) AS (
  VALUES
    ('22222222-2222-4222-8222-222222222001'::uuid,
     'A university builds a system to forecast whether incoming freshmen will graduate on time by analyzing historical high school GPA and attendance records, evaluating the system based on its percentage of accurate forecasts on new cohorts. According to Tom Mitchell''s T–E–P framework, which component corresponds to the historical GPA and attendance records?',
     '[{"id":"A","text":"The Task (T) component."},{"id":"B","text":"The Experience (E) component."},{"id":"C","text":"The Performance (P) component."},{"id":"D","text":"The Inference (I) component."}]'::jsonb,
     'B', 'Tom Mitchell''s T–E–P Framework', 1),
    ('22222222-2222-4222-8222-222222222002'::uuid,
     'How does the fundamental input-output workflow of Machine Learning differ from Traditional Programming?',
     '[{"id":"A","text":"Machine learning takes raw data and expected answers to output a predictive model."},{"id":"B","text":"Machine learning takes raw data and human-written rules to output fixed rule-based answers."},{"id":"C","text":"Machine learning takes a trained model and expected answers to output raw data."},{"id":"D","text":"Machine learning takes human-written rules and expected answers to output an algorithm."}]'::jsonb,
     'A', 'Machine Learning vs. Traditional Programming Workflow', 2),
    ('22222222-2222-4222-8222-222222222003'::uuid,
     'An engineering team is deciding which software problems should be solved using standard rule-based code versus machine learning models. Which scenario is best suited for Traditional Programming rather than Machine Learning?',
     '[{"id":"A","text":"Filtering unwanted spam emails automatically."},{"id":"B","text":"Recognizing faces in security camera footage."},{"id":"C","text":"Calculating monthly employee payroll and tax deductions."},{"id":"D","text":"Transcribing spoken voice commands into text."}]'::jsonb,
     'C', 'Best Use Cases for Traditional Programming', 3),
    ('22222222-2222-4222-8222-222222222004'::uuid,
     'During the lifecycle of a machine learning system, what specific inputs are combined during the Training Phase, and what is the immediate result?',
     '[{"id":"A","text":"A trained model and new input are combined to produce a prediction."},{"id":"B","text":"Data and an algorithm are combined to produce a trained model."},{"id":"C","text":"Human-written rules and raw data are combined to produce fixed answers."},{"id":"D","text":"Expected answers and a trained model are combined to produce an algorithm."}]'::jsonb,
     'B', 'The Training Phase', 4),
    ('22222222-2222-4222-8222-222222222005'::uuid,
     'A retail analyst has a database of unlabeled store receipts containing item quantities and shopping frequencies, and wants the system to automatically discover distinct types of shoppers without predefined categories. Which primary ML task type applies here?',
     '[{"id":"A","text":"Classification."},{"id":"B","text":"Regression."},{"id":"C","text":"Clustering."},{"id":"D","text":"Anomaly detection."}]'::jsonb,
     'C', 'Unsupervised Grouping', 5),
    ('22222222-2222-4222-8222-222222222006'::uuid,
     'A real estate platform builds a model using past property sales—including square footage, number of rooms, and neighborhood location—to estimate the exact dollar sale price of newly listed homes. How should this machine learning task be categorized?',
     '[{"id":"A","text":"Classification, because it assigns homes into fixed price categories."},{"id":"B","text":"Regression, because it predicts a continuous numerical value."},{"id":"C","text":"Clustering, because it groups similar homes without predefined labels."},{"id":"D","text":"Sequential decisions, because it determines the order of property listings."}]'::jsonb,
     'B', 'Predicting Continuous Values', 6),
    ('22222222-2222-4222-8222-222222222007'::uuid,
     'Which extended machine learning application is specifically designed to flag rare, unusual events such as fraudulent credit card transactions?',
     '[{"id":"A","text":"Recommendation systems."},{"id":"B","text":"Spam filtering."},{"id":"C","text":"Anomaly detection."},{"id":"D","text":"Sequential decisions."}]'::jsonb,
     'C', 'Detecting Rare Events', 7),
    ('22222222-2222-4222-8222-222222222008'::uuid,
     'A model trained two years ago to predict consumer clothing purchases suddenly begins making inaccurate forecasts after a major shift in fashion trends and online shopping habits. Which core limitation of machine learning does this illustrate?',
     '[{"id":"A","text":"Biased data."},{"id":"B","text":"Noisy measurements."},{"id":"C","text":"Changing patterns."},{"id":"D","text":"Unlabeled training examples."}]'::jsonb,
     'C', 'Shifts in Real-World Trends', 8),
    ('22222222-2222-4222-8222-222222222009'::uuid,
     'An automated factory inspection model exhibits poor prediction accuracy because the cameras capturing product images frequently suffer from lens glare and sensor static. Which machine learning limitation is directly responsible for confusing the model?',
     '[{"id":"A","text":"Biased data."},{"id":"B","text":"Noisy measurements."},{"id":"C","text":"Changing patterns."},{"id":"D","text":"Unlabeled training receipts."}]'::jsonb,
     'B', 'Imperfect Input Data', 9),
    ('22222222-2222-4222-8222-222222222010'::uuid,
     'A hiring screening model systematically downranks qualified applicants from certain backgrounds because it was trained on historical company hiring records that reflected past human prejudices. Which limitation of machine learning explains this outcome?',
     '[{"id":"A","text":"Noisy measurements, because messy applicant records confuse the model."},{"id":"B","text":"Changing patterns, because older hiring rules no longer match modern job trends."},{"id":"C","text":"Biased data, because unfair training examples produce unfair predictions."},{"id":"D","text":"Clustering errors, because the model grouped applicants without labels."}]'::jsonb,
     'C', 'Historical Prejudice in Training Sets', 10)
),
upserted_q AS (
  INSERT INTO public.questions (id, exam_id, question_text, options, marks, topic, difficulty, is_active, display_order)
  SELECT qid, '11111111-1111-4111-8111-111111111101', qtext, opts, 1.00, topic, 'medium', true, ord
  FROM ml_questions
  ON CONFLICT (id) DO UPDATE SET
    exam_id = EXCLUDED.exam_id,
    question_text = EXCLUDED.question_text,
    options = EXCLUDED.options,
    marks = EXCLUDED.marks,
    topic = EXCLUDED.topic,
    is_active = true,
    display_order = EXCLUDED.display_order
  RETURNING id
)
INSERT INTO public.question_answer_keys (question_id, correct_option_id)
SELECT qid, correct_id
FROM ml_questions
ON CONFLICT (question_id) DO UPDATE SET
  correct_option_id = EXCLUDED.correct_option_id;

-- Optional helper: Seed default 92 Hindustan University roster emails (23cu0390028, 23cu0390031, 24cu0390001..24cu0390090)
INSERT INTO public.student_roster (register_number, full_name, email, department, is_eligible, is_blocked, is_demo)
SELECT
  upper(local_part),
  '',
  lower(local_part) || '@student.hindustanuniv.ac.in',
  'Computer Science & Engineering',
  true,
  false,
  false
FROM (
  SELECT '23cu0390028' AS local_part
  UNION ALL SELECT '23cu0390031'
  UNION ALL SELECT '24cu039' || lpad(gs::text, 4, '0')
  FROM generate_series(1, 90) AS gs
) AS roster_seed
ON CONFLICT DO NOTHING;
