-- Corrige los ejercicios del seed que se cargaron con IDs inventados (no existen en ExerciseDB:
-- su GIF devolvía 404 y el PDF salía sin imagen). Reemplaza cada ID falso por el real.
--
-- Es idempotente y solo actúa si la base todavía tiene el ID falso: en una base nueva (o ya
-- corregida) no hace nada.
--   1. Crea la fila con el ID real (si todavía no existe) con los datos reales de ExerciseDB.
--   2. Pasa las rutinas que usaban el ID falso al ID real.
--   3. Borra la fila del ID falso.

CREATE TEMPORARY TABLE "_fix_exercise_ids" (
  "oldId" TEXT PRIMARY KEY,
  "newId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "gifUrl" TEXT NOT NULL,
  "targetMuscles" TEXT[] NOT NULL,
  "bodyParts" TEXT[] NOT NULL,
  "equipments" TEXT[] NOT NULL,
  "secondaryMuscles" TEXT[] NOT NULL,
  "instructions" JSONB NOT NULL
);

INSERT INTO "_fix_exercise_ids"
  ("oldId", "newId", "name", "gifUrl", "targetMuscles", "bodyParts", "equipments", "secondaryMuscles", "instructions")
VALUES
  ('4dF3kQp', 'LEprlgG', 'cable lat pulldown full range of motion', 'https://static.exercisedb.dev/media/LEprlgG.gif', ARRAY['latissimus dorsi']::text[], ARRAY['back']::text[], ARRAY['cable']::text[], ARRAY['biceps', 'rhomboids', 'rear deltoids']::text[], '["Step:1 Take a seat on the lat pulldown machine with your knees positioned under the pads.", "Step:2 Hold the cable bar with palms facing down, just beyond shoulder width.", "Step:3 Sit tall and set the shoulders before drawing the handle down.", "Step:4 Pull the handle down by driving your elbows toward your ribs; keep your torso steady.", "Step:5 Pull with the elbows rather than leaning far back to move the handle.", "Step:6 Let the handle rise steadily until the arms are long, then reset the shoulders."]'::jsonb),
  ('1gF7hJk', 'qXTaZnJ', 'barbell full squat', 'https://static.exercisedb.dev/media/qXTaZnJ.gif', ARRAY['glutes']::text[], ARRAY['upper legs']::text[], ARRAY['barbell']::text[], ARRAY['quadriceps', 'hamstrings', 'calves', 'core']::text[], '["Step:1 Stand and set your feet about shoulder width, toes slightly turned out.", "Step:2 Rest the bar across the upper back and take a secure grip.", "Step:3 Brace the abdomen and spread pressure across the whole foot.", "Step:4 Bend at the hips and knees to lower, keeping your feet grounded and knees tracking with the toes.", "Step:5 Drive upward with the chest and hips rising together; keep the knees from collapsing inward.", "Step:6 Stand fully, reset your footing and breathing, then begin the next descent."]'::jsonb),
  ('8wR2tYu', 'wQ2c4XD', 'barbell romanian deadlift', 'https://static.exercisedb.dev/media/wQ2c4XD.gif', ARRAY['glutes']::text[], ARRAY['upper legs']::text[], ARRAY['barbell']::text[], ARRAY['hamstrings', 'erector spinae']::text[], '["Step:1 Stand and set your feet about shoulder width and your toes pointing forward.", "Step:2 Take hold of the barbell with palms facing down, hands just beyond shoulder width.", "Step:3 Unlock the knees and brace the abdomen before moving the hips back.", "Step:4 Send your hips back with a soft knee bend, lowering the load close to your legs until the hamstrings stretch.", "Step:5 Keep the weight close to the legs and stop when the back would begin to round.", "Step:6 Drive the hips forward to stand tall without leaning back at the top."]'::jsonb),
  ('6mN9pLk', 'znQUdHY', 'dumbbell seated shoulder press', 'https://static.exercisedb.dev/media/znQUdHY.gif', ARRAY['deltoids']::text[], ARRAY['shoulders']::text[], ARRAY['dumbbell']::text[], ARRAY['triceps', 'upper back']::text[], '["Step:1 Take a seat on a bench with a dumbbell in each hand, resting on your thighs.", "Step:2 Before moving, raise the dumbbells to shoulder height, palms facing forward.", "Step:3 Brace the torso and align the wrists with the forearms.", "Step:4 Press the weight or handles away while keeping your trunk braced.", "Step:5 Keep the wrists stacked and use a shoulder path that feels natural.", "Step:6 Lower the weight to its starting height under control before pressing again."]'::jsonb),
  ('2zX5cVb', 'slDvUAU', 'dumbbell hammer curl', 'https://static.exercisedb.dev/media/slDvUAU.gif', ARRAY['biceps']::text[], ARRAY['upper arms']::text[], ARRAY['dumbbell']::text[], ARRAY['forearms']::text[], '["Step:1 Stand tall with a dumbbell in each hand, palms facing your torso.", "Step:2 Hold your elbows near your torso and rotate the palms of your hands until they are facing forward.", "Step:3 Set the shoulders and upper arms before bending the elbows.", "Step:4 Curl with palms facing each other and elbows near your sides; avoid rocking back.", "Step:5 Keep the palms facing each other and the wrists straight.", "Step:6 Lower until the elbows are nearly straight, keeping the upper arms still."]'::jsonb),
  ('9qW4eRt', '3ZflifB', 'cable pushdown', 'https://static.exercisedb.dev/media/3ZflifB.gif', ARRAY['triceps']::text[], ARRAY['upper arms']::text[], ARRAY['cable']::text[], ARRAY['forearms']::text[], '["Step:1 Connect a straight bar to a high pulley cable machine.", "Step:2 Face the machine with your feet about shoulder width and a slight bend in your knees.", "Step:3 Stand far enough from the stack for the cable to stay taut.", "Step:4 Keep your elbows near your ribs and straighten your arms against the cable.", "Step:5 Keep the elbows close to the body instead of letting the shoulders swing.", "Step:6 Ease back to the start before repeating."]'::jsonb),
  ('3vB8nMq', 'VBAWRPG', 'weighted front plank', 'https://static.exercisedb.dev/media/VBAWRPG.gif', ARRAY['abdominals']::text[], ARRAY['waist']::text[], ARRAY['weighted']::text[], ARRAY['deltoids', 'erector spinae']::text[], '["Step:1 Begin by lying face down on the floor.", "Step:2 Set your forearms on the ground, with your elbows directly under your shoulders.", "Step:3 Brace the abdomen and find a position you can maintain without holding your breath.", "Step:4 Brace your midsection and hold the position while breathing normally.", "Step:5 Keep breathing steadily as you maintain the same body line.", "Step:6 Keep the shape for the planned time, then come out of it with control."]'::jsonb);

INSERT INTO "ExerciseCache"
  ("externalId", "name", "gifUrl", "targetMuscles", "bodyParts", "equipments", "secondaryMuscles", "instructions")
SELECT f."newId", f."name", f."gifUrl", f."targetMuscles", f."bodyParts", f."equipments", f."secondaryMuscles", f."instructions"
FROM "_fix_exercise_ids" f
WHERE EXISTS (SELECT 1 FROM "ExerciseCache" c WHERE c."externalId" = f."oldId")
ON CONFLICT ("externalId") DO NOTHING;

UPDATE "RoutineExercise" r
SET "exerciseExternalId" = f."newId"
FROM "_fix_exercise_ids" f
WHERE r."exerciseExternalId" = f."oldId"
  AND EXISTS (SELECT 1 FROM "ExerciseCache" c WHERE c."externalId" = f."newId");

DELETE FROM "ExerciseCache" c
USING "_fix_exercise_ids" f
WHERE c."externalId" = f."oldId"
  AND NOT EXISTS (SELECT 1 FROM "RoutineExercise" r WHERE r."exerciseExternalId" = f."oldId");

DROP TABLE "_fix_exercise_ids";
