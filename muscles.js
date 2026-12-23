// How much each exercise trains each muscle.
// 1 = as good as a set aimed straight at that muscle, 0.75 = most of one, 0.5 = half, 0.25 = a little.
// Ratings do NOT add up to 1. They are estimates in quarter steps; the evidence does not support finer ones.
// Muscles that only steady the lift are left out unless the load on them is large.
// Not loaded by index.html yet.

// id: [label, weekly target in full sets]. Each id is one tappable region on the body.
window.MUSCLE_INFO = {
  chest: ['Chest', 10], frontDelt: ['Front delts', 10], sideDelt: ['Side delts', 10], rearDelt: ['Rear delts', 10],
  biceps: ['Biceps', 10], triceps: ['Triceps', 10], forearms: ['Forearms', 5],
  lats: ['Lats', 10], upperBack: ['Upper back', 10], traps: ['Upper traps', 5], lowerBack: ['Lower back', 5],
  abs: ['Abs', 10], obliques: ['Obliques', 5],
  glutes: ['Glutes', 10], sideGlutes: ['Side glutes', 5], quads: ['Quads', 10], hamstrings: ['Hamstrings', 10],
  adductors: ['Inner thighs', 5], calves: ['Calves', 10],
};

// Keyed by starter exercise name. Cardio is left out on purpose: it is not counted in sets.
window.MUSCLE_RATINGS = {
  // Chest
  'Bench Press (Barbell)': { chest: 1, triceps: 0.5, frontDelt: 0.5 },
  'Incline Bench Press (Barbell)': { chest: 1, frontDelt: 0.75, triceps: 0.5 },
  'Decline Bench Press (Barbell)': { chest: 1, triceps: 0.5, frontDelt: 0.25 },
  'Bench Press (Dumbbell)': { chest: 1, triceps: 0.5, frontDelt: 0.5 },
  'Incline Bench Press (Dumbbell)': { chest: 1, frontDelt: 0.75, triceps: 0.5 },
  'Decline Bench Press (Dumbbell)': { chest: 1, triceps: 0.5, frontDelt: 0.25 },
  'Chest Press Machine': { chest: 1, triceps: 0.5, frontDelt: 0.5 },
  'Pec Deck / Chest Fly Machine': { chest: 1, frontDelt: 0.25 },
  'Dumbbell Fly': { chest: 1, frontDelt: 0.25 },
  'Cable Crossover': { chest: 1, frontDelt: 0.25 },
  'Push-up': { chest: 1, triceps: 0.5, frontDelt: 0.5, abs: 0.25 },
  'Dip': { chest: 0.75, triceps: 0.75, frontDelt: 0.5 },
  'Assisted Dip': { chest: 0.75, triceps: 0.75, frontDelt: 0.5 },
  // Back
  'Deadlift (Barbell)': { glutes: 1, lowerBack: 1, hamstrings: 0.5, quads: 0.5, adductors: 0.5, traps: 0.5, upperBack: 0.25, forearms: 0.5 },
  'Lat Pulldown': { lats: 1, biceps: 0.5, upperBack: 0.5, rearDelt: 0.25, forearms: 0.25 },
  'Close-Grip Lat Pulldown': { lats: 1, biceps: 0.5, upperBack: 0.5, rearDelt: 0.25, forearms: 0.25 },
  'Seated Cable Row': { upperBack: 1, lats: 0.75, biceps: 0.5, rearDelt: 0.5, forearms: 0.25 },
  'Bent-Over Row (Barbell)': { upperBack: 1, lats: 0.75, biceps: 0.5, rearDelt: 0.5, lowerBack: 0.5, forearms: 0.25 },
  'One-Arm Row (Dumbbell)': { lats: 1, upperBack: 0.75, biceps: 0.5, rearDelt: 0.5, forearms: 0.25 },
  'T-Bar Row': { upperBack: 1, lats: 0.75, biceps: 0.5, rearDelt: 0.5, lowerBack: 0.5, forearms: 0.25 },
  'Row Machine (Chest-Supported)': { upperBack: 1, lats: 0.75, biceps: 0.5, rearDelt: 0.5, forearms: 0.25 },
  'Pull-up': { lats: 1, biceps: 0.5, upperBack: 0.5, rearDelt: 0.25, forearms: 0.25 },
  'Chin-up': { lats: 1, biceps: 0.75, upperBack: 0.5, rearDelt: 0.25, forearms: 0.25 },
  'Assisted Pull-up': { lats: 1, biceps: 0.5, upperBack: 0.5, rearDelt: 0.25, forearms: 0.25 },
  'Back Extension': { lowerBack: 1, glutes: 0.5, hamstrings: 0.5 },
  'Shrug (Dumbbell)': { traps: 1, forearms: 0.5 },
  // Shoulders
  'Overhead Press (Barbell)': { frontDelt: 1, sideDelt: 0.5, triceps: 0.5, traps: 0.25 },
  'Shoulder Press (Dumbbell)': { frontDelt: 1, sideDelt: 0.5, triceps: 0.5, traps: 0.25 },
  'Shoulder Press Machine': { frontDelt: 1, sideDelt: 0.5, triceps: 0.5 },
  'Lateral Raise (Dumbbell)': { sideDelt: 1, frontDelt: 0.25, rearDelt: 0.25, traps: 0.25 },
  'Lateral Raise (Cable)': { sideDelt: 1, frontDelt: 0.25, rearDelt: 0.25, traps: 0.25 },
  'Front Raise (Dumbbell)': { frontDelt: 1, sideDelt: 0.25 },
  'Rear Delt Fly Machine': { rearDelt: 1, upperBack: 0.5, sideDelt: 0.25 },
  'Face Pull': { rearDelt: 1, upperBack: 0.5, sideDelt: 0.25, biceps: 0.25 },
  'Upright Row': { sideDelt: 1, traps: 0.75, frontDelt: 0.25, biceps: 0.25, forearms: 0.25 },
  // Arms
  'Bicep Curl (Dumbbell)': { biceps: 1, forearms: 0.25 },
  'Bicep Curl (Barbell)': { biceps: 1, forearms: 0.25 },
  'EZ-Bar Curl': { biceps: 1, forearms: 0.25 },
  'Hammer Curl': { biceps: 0.75, forearms: 0.75 },
  'Preacher Curl': { biceps: 1, forearms: 0.25 },
  'Cable Curl': { biceps: 1, forearms: 0.25 },
  'Tricep Pushdown (Cable)': { triceps: 1 },
  'Overhead Tricep Extension': { triceps: 1 },
  'Skull Crusher': { triceps: 1 },
  'Close-Grip Bench Press': { triceps: 0.75, chest: 0.75, frontDelt: 0.5 },
  'Tricep Dip Machine': { triceps: 1, chest: 0.5, frontDelt: 0.25 },
  // Legs
  'Squat (Barbell)': { quads: 1, glutes: 0.75, adductors: 0.75, lowerBack: 0.25 },
  'Front Squat': { quads: 1, glutes: 0.5, adductors: 0.5, lowerBack: 0.25, upperBack: 0.25 },
  'Goblet Squat': { quads: 1, glutes: 0.5, adductors: 0.5 },
  'Leg Press': { quads: 1, glutes: 0.5, adductors: 0.5 },
  'Hack Squat': { quads: 1, glutes: 0.5, adductors: 0.5 },
  'Romanian Deadlift': { hamstrings: 1, glutes: 0.75, lowerBack: 0.5, adductors: 0.5, forearms: 0.25 },
  'Bulgarian Split Squat': { quads: 1, glutes: 0.75, adductors: 0.5, sideGlutes: 0.25 },
  'Walking Lunge': { quads: 1, glutes: 0.75, adductors: 0.5, sideGlutes: 0.25 },
  'Leg Extension': { quads: 1 },
  'Leg Curl (Seated)': { hamstrings: 1 },
  'Leg Curl (Lying)': { hamstrings: 1 },
  'Hip Thrust': { glutes: 1, sideGlutes: 0.25, adductors: 0.25, quads: 0.25 },
  'Hip Abductor Machine': { sideGlutes: 1, glutes: 0.25 },
  'Hip Adductor Machine': { adductors: 1 },
  'Calf Raise (Standing)': { calves: 1 },
  'Calf Raise (Seated)': { calves: 0.75 },
  // Core
  'Plank': { abs: 0.5, obliques: 0.25 },
  'Side Plank': { obliques: 0.5, abs: 0.25, sideGlutes: 0.25 },
  'Wall Sit': { quads: 0.5 },
  'Crunch': { abs: 1, obliques: 0.25 },
  'Hanging Leg Raise': { abs: 1, obliques: 0.25 },
  'Cable Crunch': { abs: 1, obliques: 0.25 },
  'Ab Crunch Machine': { abs: 1, obliques: 0.25 },
  'Russian Twist': { obliques: 1, abs: 0.5 },
  'Ab Wheel Rollout': { abs: 1, obliques: 0.25, lats: 0.25 },
};

// Adds up a list of sets. ratingsFor(set) returns that exercise's ratings, or nothing if it has none.
// Result per muscle: sets (rated total), target, pct of target, and from (rated sets by exercise id).
window.muscleWeek = function (sets, ratingsFor) {
  const out = {};
  for (const [m, [label, target]] of Object.entries(window.MUSCLE_INFO)) out[m] = { label, target, sets: 0, pct: 0, from: {} };
  for (const s of sets) {
    for (const [m, r] of Object.entries(ratingsFor(s) || {})) {
      if (!out[m]) continue;
      out[m].sets += r;
      out[m].from[s.eid] = (out[m].from[s.eid] || 0) + r;
    }
  }
  for (const o of Object.values(out)) o.pct = Math.round(o.sets / o.target * 100);
  return out;
};
