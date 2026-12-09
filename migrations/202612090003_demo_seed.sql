-- ============================================================================
-- Sample Demonstration Data (Clearly Marked with is_demo = true)
-- ============================================================================

-- Default App Settings
INSERT INTO public.app_settings (
  id,
  institution_name,
  portal_title,
  max_roster_capacity,
  require_student_otp,
  default_duration_minutes,
  default_per_question_seconds,
  default_marks_per_question,
  default_negative_marks,
  default_warning_threshold,
  default_max_violations
) VALUES (
  1,
  'Hindustan Institute of Technology & Science',
  'University Online Examination Portal',
  92,
  false,
  10,
  60,
  1.00,
  0.00,
  2,
  3
)
ON CONFLICT (id) DO NOTHING;

-- Sample Demo Students (clearly marked is_demo = true)
INSERT INTO public.student_roster (register_number, full_name, email, department, is_eligible, is_blocked, is_demo)
VALUES
  ('21113001', 'Aarav Sharma (Demo)', 'aarav.sharma@student.edu', 'Computer Science & Engineering', true, false, true),
  ('21113002', 'Priya Nair (Demo)', 'priya.nair@student.edu', 'Computer Science & Engineering', true, false, true),
  ('21113003', 'Rohan Verma (Demo)', 'rohan.verma@student.edu', 'Artificial Intelligence & Data Science', true, false, true),
  ('21113004', 'Meera Krishnan (Demo)', 'meera.krishnan@student.edu', 'Cybersecurity', true, false, true),
  ('21113005', 'Vikram Patel (Demo)', 'vikram.patel@student.edu', 'Computer Science & Engineering', true, true, true)
ON CONFLICT DO NOTHING;

UPDATE public.student_roster
SET block_reason = 'Demo blocked student for testing access denial'
WHERE register_number = '21113005' AND is_demo = true;

-- Sample Demo Examination: Machine Learning Assessment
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
  'CS-ML-101',
  'Machine Learning Assessment (Demo)',
  'Comprehensive assessment covering supervised learning, evaluation metrics, regularization, and neural networks.',
  'Read every question carefully. Each question has a 60-second countdown and the overall exam lasts 10 minutes. Exiting fullscreen or switching tabs records a violation.',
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
  2,
  3,
  true,
  'grade_submitted',
  true,
  true,
  true,
  true,
  true,
  false,
  false,
  true
),
(
  '11111111-1111-4111-8111-111111111102',
  'CS-PY-102',
  'Python Programming Assessment (Demo)',
  'Core Python data structures, OOP, decorators, generators, and algorithmic complexity.',
  'Complete all 10 questions within 10 minutes. Copy, paste, and tab switching are monitored.',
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
  2,
  3,
  true,
  'grade_submitted',
  true,
  true,
  true,
  true,
  true,
  false,
  false,
  true
)
ON CONFLICT (code) DO NOTHING;

-- 10 Demo Questions + Answer Keys for Machine Learning Assessment
WITH q_data (qid, qtext, opts, correct_id, expl, topic, ord) AS (
  VALUES
    ('22222222-2222-4222-8222-222222222001'::uuid,
     'Which regularization technique adds an L1 penalty proportional to the absolute value of model weights, encouraging sparsity?',
     '[{"id":"a","text":"Ridge Regression"},{"id":"b","text":"Lasso Regression"},{"id":"c","text":"Elastic Net without L1"},{"id":"d","text":"Batch Normalization"}]'::jsonb,
     'b', 'Lasso Regression applies an L1 penalty (lambda * sum(|w|)), driving irrelevant feature weights to zero.', 'Regularization', 1),
    ('22222222-2222-4222-8222-222222222002'::uuid,
     'In a highly imbalanced binary classification problem (1% positive class), which metric is generally most informative for minority class detection?',
     '[{"id":"a","text":"Overall Accuracy"},{"id":"b","text":"Precision-Recall AUC (PR-AUC)"},{"id":"c","text":"Mean Squared Error"},{"id":"d","text":"R-Squared"}]'::jsonb,
     'b', 'PR-AUC focuses directly on precision and recall of the minority positive class without being inflated by true negatives.', 'Evaluation Metrics', 2),
    ('22222222-2222-4222-8222-222222222003'::uuid,
     'What does the kernel trick in Support Vector Machines (SVMs) allow the algorithm to do?',
     '[{"id":"a","text":"Compute inner products in a high-dimensional feature space without explicitly transforming data"},{"id":"b","text":"Eliminate the need for labeled training samples"},{"id":"c","text":"Replace gradient descent with k-means clustering"},{"id":"d","text":"Guarantee zero training error on noisy datasets"}]'::jsonb,
     'a', 'Kernel functions evaluate dot products in a transformed feature space implicitly, saving computation and memory.', 'SVM', 3),
    ('22222222-2222-4222-8222-222222222004'::uuid,
     'Which ensemble method trains decision trees sequentially, where each tree fits the residual errors (negative gradients) of prior trees?',
     '[{"id":"a","text":"Random Forest"},{"id":"b","text":"Bagging Classifier"},{"id":"c","text":"Gradient Boosting"},{"id":"d","text":"K-Nearest Neighbors"}]'::jsonb,
     'c', 'Gradient Boosting builds additive weak learners sequentially to minimize the loss via pseudo-residuals.', 'Ensemble Learning', 4),
    ('22222222-2222-4222-8222-222222222005'::uuid,
     'During training of a deep neural network, what problem does Batch Normalization primarily mitigate?',
     '[{"id":"a","text":"Internal covariate shift and unstable layer activation distributions"},{"id":"b","text":"Insufficient disk storage for checkpoints"},{"id":"c","text":"Label leakage in test splits"},{"id":"d","text":"Tokenization errors in text corpora"}]'::jsonb,
     'a', 'Batch Normalization normalizes layer inputs per mini-batch, stabilizing gradients and accelerating convergence.', 'Deep Learning', 5),
    ('22222222-2222-4222-8222-222222222006'::uuid,
     'In Principal Component Analysis (PCA), the first principal component corresponds to:',
     '[{"id":"a","text":"The direction of minimum variance in the dataset"},{"id":"b","text":"The eigenvector of the covariance matrix with the largest eigenvalue"},{"id":"c","text":"The mean vector of all standardized features"},{"id":"d","text":"A randomly sampled orthogonal basis vector"}]'::jsonb,
     'b', 'PCA projects data onto orthogonal eigenvectors sorted by descending eigenvalues, maximizing captured variance.', 'Dimensionality Reduction', 6),
    ('22222222-2222-4222-8222-222222222007'::uuid,
     'Which symptom indicates that a supervised machine learning model is suffering from high variance (overfitting)?',
     '[{"id":"a","text":"Both training error and validation error are equally high"},{"id":"b","text":"Training accuracy is very high, while validation accuracy is significantly lower"},{"id":"c","text":"Validation accuracy exceeds training accuracy by a wide margin"},{"id":"d","text":"Training loss fails to decrease from epoch 1"}]'::jsonb,
     'b', 'A large generalization gap (low training error, high validation error) is the hallmark of overfitting/high variance.', 'Model Selection', 7),
    ('22222222-2222-4222-8222-222222222008'::uuid,
     'Why is stratified k-fold cross-validation preferred over standard k-fold for classification tasks?',
     '[{"id":"a","text":"It reduces the number of folds from k to 2"},{"id":"b","text":"It preserves the class distribution across every fold"},{"id":"c","text":"It trains k models in a single backward pass"},{"id":"d","text":"It automatically tunes learning rate schedules"}]'::jsonb,
     'b', 'Stratification keeps class proportions consistent in each fold, preventing skewed splits on imbalanced datasets.', 'Validation', 8),
    ('22222222-2222-4222-8222-222222222009'::uuid,
     'What is the output range of the standard logistic sigmoid activation function sigma(z) = 1 / (1 + e^-z)?',
     '[{"id":"a","text":"(-1, 1)"},{"id":"b","text":"[0, infinity)"},{"id":"c","text":"(0, 1)"},{"id":"d","text":"(-infinity, infinity)"}]'::jsonb,
     'c', 'The sigmoid function maps any real-valued input smoothly into the open interval (0, 1).', 'Neural Networks', 9),
    ('22222222-2222-4222-8222-222222222010'::uuid,
     'In K-Means clustering, what does the Elbow Method evaluate to help choose the number of clusters K?',
     '[{"id":"a","text":"Within-Cluster Sum of Squares (inertia) as a function of K"},{"id":"b","text":"Softmax cross-entropy loss across epochs"},{"id":"c","text":"Pearson correlation between centroids"},{"id":"d","text":"The determinant of the confusion matrix"}]'::jsonb,
     'a', 'The Elbow Method plots WCSS/inertia across K values to locate where marginal improvement diminishes.', 'Unsupervised Learning', 10)
),
ins_q AS (
  INSERT INTO public.questions (id, exam_id, question_text, options, marks, topic, difficulty, is_active, display_order)
  SELECT qid, '11111111-1111-4111-8111-111111111101', qtext, opts, 1.00, topic, 'medium', true, ord
  FROM q_data
  ON CONFLICT (id) DO NOTHING
  RETURNING id
)
INSERT INTO public.question_answer_keys (question_id, correct_option_id, explanation)
SELECT qid, correct_id, expl
FROM q_data
ON CONFLICT (question_id) DO NOTHING;

-- 10 Demo Questions + Answer Keys for Python Programming Assessment
WITH py_data (qid, qtext, opts, correct_id, expl, topic, ord) AS (
  VALUES
    ('33333333-3333-4333-8333-333333333001'::uuid,
     'What is the average-case time complexity of looking up a key in a Python dict?',
     '[{"id":"a","text":"O(1)"},{"id":"b","text":"O(log n)"},{"id":"c","text":"O(n)"},{"id":"d","text":"O(n log n)"}]'::jsonb,
     'a', 'Python dicts use hash tables, giving O(1) average-case lookup.', 'Data Structures', 1),
    ('33333333-3333-4333-8333-333333333002'::uuid,
     'Which built-in Python keyword is used inside a function to turn it into a generator?',
     '[{"id":"a","text":"return"},{"id":"b","text":"yield"},{"id":"c","text":"async"},{"id":"d","text":"lambda"}]'::jsonb,
     'b', 'Functions containing yield return generator iterators that produce values lazily.', 'Generators', 2),
    ('33333333-3333-4333-8333-333333333003'::uuid,
     'Which of the following Python data types is immutable?',
     '[{"id":"a","text":"list"},{"id":"b","text":"dict"},{"id":"c","text":"set"},{"id":"d","text":"tuple"}]'::jsonb,
     'd', 'Tuples cannot be modified in place after creation, unlike lists, dicts, and sets.', 'Core Types', 3),
    ('33333333-3333-4333-8333-333333333004'::uuid,
     'What does the @staticmethod decorator do in a Python class?',
     '[{"id":"a","text":"Passes the class cls as the first argument"},{"id":"b","text":"Passes the instance self as the first argument"},{"id":"c","text":"Defines a method on the class namespace without implicit self or cls"},{"id":"d","text":"Prevents subclasses from overriding the method"}]'::jsonb,
     'c', '@staticmethod binds a plain function onto the class without receiving self or cls.', 'OOP', 4),
    ('33333333-3333-4333-8333-333333333005'::uuid,
     'What is the result of bool([]) and bool([0]) in Python?',
     '[{"id":"a","text":"True and True"},{"id":"b","text":"False and True"},{"id":"c","text":"False and False"},{"id":"d","text":"True and False"}]'::jsonb,
     'b', 'Empty containers are falsy, whereas any non-empty list such as [0] is truthy.', 'Truthiness', 5),
    ('33333333-3333-4333-8333-333333333006'::uuid,
     'Which protocol methods must an object implement to be used in a Python `with` context manager?',
     '[{"id":"a","text":"__init__ and __del__"},{"id":"b","text":"__enter__ and __exit__"},{"id":"c","text":"__iter__ and __next__"},{"id":"d","text":"__call__ and __repr__"}]'::jsonb,
     'b', 'Context managers implement __enter__ and __exit__.', 'Context Managers', 6),
    ('33333333-3333-4333-8333-333333333007'::uuid,
     'In Python, what does `functools.wraps(func)` preserve when writing a decorator?',
     '[{"id":"a","text":"Only the return value type"},{"id":"b","text":"Original function metadata such as __name__ and __doc__"},{"id":"c","text":"Thread-local locks on the wrapped function"},{"id":"d","text":"Bytecode optimization flags"}]'::jsonb,
     'b', 'functools.wraps copies __name__, __doc__, __module__, and annotations onto the wrapper.', 'Decorators', 7),
    ('33333333-3333-4333-8333-333333333008'::uuid,
     'Which module in the Python standard library provides `deque` for O(1) appends and pops from both ends?',
     '[{"id":"a","text":"itertools"},{"id":"b","text":"collections"},{"id":"c","text":"heapq"},{"id":"d","text":"array"}]'::jsonb,
     'b', 'collections.deque implements a double-ended queue with O(1) append/popleft.', 'Standard Library', 8),
    ('33333333-3333-4333-8333-333333333009'::uuid,
     'What happens when you mutate a default mutable list argument like `def add(x, buf=[]):` across calls?',
     '[{"id":"a","text":"A fresh empty list is created on every call"},{"id":"b","text":"A SyntaxError is raised at compile time"},{"id":"c","text":"The same list object is shared across calls where buf is omitted"},{"id":"d","text":"Python copies the list automatically via copy-on-write"}]'::jsonb,
     'c', 'Default argument expressions are evaluated once at function definition time.', 'Functions', 9),
    ('33333333-3333-4333-8333-333333333010'::uuid,
     'Which exception is raised when accessing a missing key using `d[key]` on a standard dict?',
     '[{"id":"a","text":"IndexError"},{"id":"b","text":"ValueError"},{"id":"c","text":"KeyError"},{"id":"d","text":"AttributeError"}]'::jsonb,
     'c', 'Indexing a dict with a non-existent key raises KeyError.', 'Exceptions', 10)
),
ins_py AS (
  INSERT INTO public.questions (id, exam_id, question_text, options, marks, topic, difficulty, is_active, display_order)
  SELECT qid, '11111111-1111-4111-8111-111111111102', qtext, opts, 1.00, topic, 'medium', true, ord
  FROM py_data
  ON CONFLICT (id) DO NOTHING
  RETURNING id
)
INSERT INTO public.question_answer_keys (question_id, correct_option_id, explanation)
SELECT qid, correct_id, expl
FROM py_data
ON CONFLICT (question_id) DO NOTHING;
