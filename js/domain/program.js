// Daily Lift v3 program data and progression rules.
// Plain JS, no dependencies, no DOM. Every existing exercise id from v2 is kept unchanged.
// Sources and reasoning: see GYM_NOTES.md in this folder.

/* ---------------- equipment ----------------
 entry: how the weight is entered in the UI
   'rack'   pick the number printed on the dumbbell or fixed bar
   'stack'  the number printed on the plate where the pin goes, never converted
   'plates' plates loaded on one side (or one arm), bar or arm weight not counted
   'none'   no weight (mat, treadmill)
 store: what the saved number means
   'each' per dumbbell, one in each hand | 'one' one dumbbell | 'printed' number at the pin
   'perSide' plate weight on one side | 'total' whole bar including the bar itself
 base: weight added to plates to make the stored total (barbell only)
 step: default jump; min: lowest sensible value; emptyStart: first value when the field is blank
 volMult: multiplier for the volume number (reps x weight x volMult)
*/
export const EQUIP = {
  db:    {label:'Dumbbells', unit:'lb each hand', entry:'rack', store:'each', step:5, min:5, emptyStart:10, volMult:2,
          rack:[5,7.5,10,12.5,15,17.5,20,22.5,25,27.5,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100,105,110,115,120]},
  db1:   {label:'One dumbbell', unit:'lb, one dumbbell', entry:'rack', store:'one', step:5, min:5, emptyStart:20, volMult:1,
          rack:[5,7.5,10,12.5,15,17.5,20,22.5,25,27.5,30,35,40,45,50,55,60,65,70,75,80]},
  // v3.0.2: the number at the pin is the whole stack (it is printed once on each side of the pin hole), so it counts once.
  stack: {label:'Cable or machine', unit:'at the pin', entry:'stack', store:'printed', step:5, min:2.5, emptyStart:15, volMult:1,
          stepChoices:[5,7.5,10,12.5,15,20], addOns:[2.5,5]},
  plates:{label:'Plate-loaded machine', unit:'lb per side', entry:'plates', store:'perSide', step:5, min:0, emptyStart:25, volMult:2,
          plateSet:[45,35,25,10,5,2.5]},
  smith: {label:'Smith machine', unit:'lb per side', entry:'plates', store:'perSide', step:2.5, min:0, emptyStart:25, volMult:2,
          plateSet:[45,35,25,10,5,2.5]},
  bar:   {label:'Barbell', unit:'lb total, bar included', entry:'plates', store:'total', base:45, step:5, min:45, emptyStart:45, volMult:1,
          plateSet:[45,35,25,10,5,2.5]},
  ezbar: {label:'EZ bar', unit:'lb, whole bar', entry:'rack', store:'total', step:10, min:20, emptyStart:40, volMult:1,
          rack:[20,30,40,50,60,70,80,90,100,110]},
  none:  {label:'Mat', unit:'', entry:'none', store:'none', step:0, min:0, emptyStart:null, volMult:0}
};

/* ---------------- exercises ----------------
 slot, name, group, kind 'comp'|'iso', equip, start (null = he picks), step, cue (one short sentence),
 look (optional, brand-neutral description of the machine so he can find it on the floor),
 gym:false (not at his gym: hidden from swap and add lists, history still renders), assist:true (lower number is progress)
*/
export const EX = {
  // Chest press
  dbPress:      {slot:'chestPress', name:'DB chest press', group:'Chest', kind:'comp', equip:'db', start:40, step:5, cue:'Elbows about 45 degrees out, lower with control, no bounce.'},
  inclinePress: {slot:'chestPress', name:'Incline DB press', group:'Chest', kind:'comp', equip:'db', start:35, step:5, cue:'Bench at about 30 degrees, lower to your upper chest with control.'},
  machinePress: {slot:'chestPress', name:'Chest press machine', group:'Chest', kind:'comp', equip:'stack', start:null, step:5, cue:'Handles at mid-chest, press out smoothly and return slowly.', look:'Seated, back pad, two handles in front of your chest, weight stack with a pin.'},
  bbBench:      {slot:'chestPress', name:'Barbell bench press', group:'Chest', kind:'comp', equip:'bar', start:95, step:5, cue:'Shoulder blades pinched, touch mid-chest, use the safeties.'},
  inclineMachinePress:{gym:false, slot:'chestPress', name:'Incline chest press machine', group:'Chest', kind:'comp', equip:'stack', start:null, step:5, cue:'Handles at upper chest, press up and out without locking hard.', look:'Like the chest press machine, but the seat is reclined and the handles press up at an angle.'},
  plateChestPress:{gym:false, slot:'chestPress', name:'Plate-loaded chest press', group:'Chest', kind:'comp', equip:'plates', start:null, step:5, cue:'Load both arms the same, press together, lower slowly.', look:'Two separate arms with plate horns on the sides, no weight stack.'},
  plateInclinePress:{gym:false, slot:'chestPress', name:'Plate-loaded incline press', group:'Chest', kind:'comp', equip:'plates', start:null, step:5, cue:'Load both arms the same, press up to the top of your chest.', look:'Reclined seat, two separate arms that press up at an angle, plate horns on the sides.'},
  smithBench:   {gym:false, slot:'chestPress', name:'Smith machine bench press', group:'Chest', kind:'comp', equip:'smith', start:null, step:2.5, cue:'Bench under the bar so it touches mid-chest, set the hooks to rack.', look:'Barbell fixed on vertical rails, twist the bar to hook or unhook it.'},

  // Chest fly
  flyMachine:   {slot:'chestFly', name:'Chest fly machine', group:'Chest', kind:'iso', equip:'stack', start:null, step:5, cue:'Soft elbows, squeeze in the middle, stop at a stretch.', look:'Seated pec deck, two handles or pads that swing together in front of you.'},
  dbFly:        {slot:'chestFly', name:'DB chest fly', group:'Chest', kind:'iso', equip:'db', start:15, step:5, cue:'Slight bend in the elbows, open to a stretch, hug back up.'},
  cableFly:     {slot:'chestFly', name:'Cable fly', group:'Chest', kind:'iso', equip:'stack', start:null, step:5, cue:'Pulleys at shoulder height, soft elbows, bring your hands together.', look:'Two tall cable towers with adjustable pulleys, one handle on each side.'},
  lowCableFly:  {slot:'chestFly', name:'Low to high cable fly', group:'Chest', kind:'iso', equip:'stack', start:null, step:5, cue:'Pulleys low, sweep your hands up and together to chin height.', look:'Same cable towers, pulleys set at the bottom.'},

  // Shoulder press
  shPress:      {slot:'shPress', name:'Seated DB shoulder press', group:'Shoulders', kind:'comp', equip:'db', start:30, step:5, cue:'Back flat on the pad, press up and slightly in, stop short of lockout.'},
  machineShPress:{slot:'shPress', name:'Shoulder press machine', group:'Shoulders', kind:'comp', equip:'stack', start:null, step:5, cue:'Seat so the handles start at shoulder height, press up smoothly.', look:'Seated, handles beside your shoulders that press overhead, weight stack with a pin.'},
  arnold:       {slot:'shPress', name:'Seated Arnold press', group:'Shoulders', kind:'comp', equip:'db', start:25, step:5, cue:'Start palms facing you, rotate them forward as you press.'},
  plateShPress: {gym:false, slot:'shPress', name:'Plate-loaded shoulder press', group:'Shoulders', kind:'comp', equip:'plates', start:null, step:5, cue:'Load both arms the same, press up together, lower to shoulder height.', look:'Seated, two separate overhead arms with plate horns, no weight stack.'},
  smithShPress: {gym:false, slot:'shPress', name:'Smith machine shoulder press', group:'Shoulders', kind:'comp', equip:'smith', start:null, step:2.5, cue:'Upright bench under the bar, lower to chin height, press up.', look:'Barbell fixed on vertical rails with an upright bench set inside.'},

  // Side delts
  latRaise:     {slot:'sideDelt', name:'Lateral raise', group:'Side delts', kind:'iso', equip:'db', start:10, step:2.5, cue:'Lead with your elbows and stop at shoulder height.'},
  cableLatRaise:{slot:'sideDelt', name:'Cable lateral raise', group:'Side delts', kind:'iso', equip:'stack', start:null, step:5, cue:'Low pulley, cable across your body, raise to shoulder height.', look:'Single cable tower, pulley at the bottom, one handle.'},
  machineLatRaise:{gym:false, slot:'sideDelt', name:'Lateral raise machine', group:'Side delts', kind:'iso', equip:'stack', start:null, step:5, cue:'Pads on the outside of your arms, raise to shoulder height.', look:'Seated, chest against a pad or back to a pad, two arm pads that lift out to the sides.'},
  seatedLatRaise:{slot:'sideDelt', name:'Seated lateral raise', group:'Side delts', kind:'iso', equip:'db', start:10, step:2.5, cue:'Sit tall on the bench end, raise to shoulder height without swinging.'},

  // Rear delts
  rearDelt:     {slot:'rearDelt', name:'Rear delt raise on incline bench', group:'Rear delts', kind:'iso', equip:'db', start:10, step:2.5, cue:'Chest on a low incline, raise out to the sides, thumbs slightly down.'},
  reverseFly:   {slot:'rearDelt', name:'Reverse fly machine', group:'Rear delts', kind:'iso', equip:'stack', start:null, step:5, cue:'Face the pad, sweep your arms out wide, squeeze your shoulder blades.', look:'The pec deck used facing the pad, handles set to the back position.'},
  facePull:     {slot:'rearDelt', name:'Rope face pull', group:'Rear delts', kind:'iso', equip:'stack', start:null, step:5, cue:'Pulley at face height, pull the rope to your eyes, elbows high.', look:'Cable tower with a rope attachment, pulley at head height.'},
  cableRearFly: {slot:'rearDelt', name:'Cable rear delt fly', group:'Rear delts', kind:'iso', equip:'stack', start:null, step:5, cue:'Cross the cables, pull your arms out wide at shoulder height.', look:'Both cable towers, pulleys at shoulder height, grab the cables without handles or with single handles.'},

  // Triceps
  ropePush:     {slot:'triceps', name:'Rope tricep pushdown', group:'Triceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Elbows pinned to your sides, spread the rope at the bottom.', look:'Cable tower, high pulley, rope attachment.'},
  barPush:      {slot:'triceps', name:'Straight bar pushdown', group:'Triceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Elbows pinned, full lockout, slow on the way up.', look:'Cable tower, high pulley, short straight bar.'},
  overheadRope: {slot:'triceps', name:'Overhead rope extension', group:'Triceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Face away from the pulley, elbows forward, extend overhead.', look:'Cable tower with a rope, pulley set low or at chest height.'},
  dbOverhead:   {slot:'triceps', name:'DB overhead tricep extension', group:'Triceps', kind:'iso', equip:'db1', start:25, step:5, cue:'Seated, one dumbbell in both hands, lower behind your head, elbows in.'},
  vBarPush:     {slot:'triceps', name:'V-bar pushdown', group:'Triceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Elbows pinned, push the V-bar down to full lockout.', look:'Cable tower, high pulley, bent V-shaped handle.'},
  tricepMachine:{slot:'triceps', name:'Tricep extension machine', group:'Triceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Elbows on the pad, extend fully, return slowly.', look:'Seated, upper arms rest on an angled pad, handles that push down and out.'},
  assistDip:    {slot:'triceps', name:'Assisted dip', group:'Triceps', kind:'comp', equip:'stack', assist:true, start:null, step:5, cue:'Knees on the pad, lower until your upper arms are level, press back up.', look:'Kneeling pad on a lever, dip bars in front, pull-up handles on top.'},
  dipMachine:   {gym:false, slot:'triceps', name:'Seated dip machine', group:'Triceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Sit tall, push the handles down to your sides until your arms lock.', look:'Seated, handles beside your hips that you press straight down.'},

  // Lats
  latPull:      {slot:'lats', name:'Lat pulldown, wide grip', group:'Lats', kind:'comp', equip:'stack', start:null, step:5, cue:'Pull the bar to your upper chest, chest up, no swinging.', look:'Seated, thigh pads, long bar hanging from a high cable.'},
  closePull:    {slot:'lats', name:'Lat pulldown, close grip', group:'Lats', kind:'comp', equip:'stack', start:null, step:5, cue:'Neutral grip, drive your elbows down to your ribs.', look:'Same pulldown seat with a V-handle or close grip bar.'},
  underPull:    {slot:'lats', name:'Lat pulldown, underhand grip', group:'Lats', kind:'comp', equip:'stack', start:null, step:5, cue:'Palms facing you, pull to your upper chest, elbows down.', look:'Same pulldown seat and long bar.'},
  assistPull:   {slot:'lats', name:'Assisted pull-up', group:'Lats', kind:'comp', equip:'stack', assist:true, start:null, step:5, cue:'Knees on the pad, pull your chest to the handles, lower all the way.', look:'Kneeling pad on a lever, pull-up handles on top, dip bars in front.'},
  platePulldown:{gym:false, slot:'lats', name:'Plate-loaded pulldown', group:'Lats', kind:'comp', equip:'plates', start:null, step:5, cue:'Load both arms the same, pull the handles down to your shoulders.', look:'Seated, thigh pads, two separate overhead arms with plate horns.'},
  oneArmPull:   {slot:'lats', name:'One-arm cable pulldown', group:'Lats', kind:'comp', equip:'stack', start:null, step:5, cue:'Single handle, pull your elbow down to your hip, then switch arms.', look:'Pulldown seat or cable tower, high pulley, single handle.'},
  straightArmPull:{slot:'lats', name:'Straight-arm pulldown', group:'Lats', kind:'iso', equip:'stack', start:null, step:5, cue:'Arms nearly straight, sweep the bar or rope down to your thighs.', look:'Cable tower, high pulley, straight bar or rope, standing.'},

  // Upper back (rows)
  row:          {slot:'row', name:'Seated cable row', group:'Upper back', kind:'comp', equip:'stack', start:null, step:5, cue:'Sit tall, pull to your belly button, squeeze your shoulder blades.', look:'Low seat, foot plate, cable at the bottom with a V-handle.'},
  machineRow:   {slot:'row', name:'Seated row machine', group:'Upper back', kind:'comp', equip:'stack', start:null, step:5, cue:'Chest on the pad, pull the handles back, squeeze your shoulder blades.', look:'Seated with a chest pad, handles in front, weight stack with a pin.'},
  dbRow:        {slot:'row', name:'One-arm DB row', group:'Upper back', kind:'comp', equip:'db', start:35, step:5, cue:'Knee and hand on a bench, pull the dumbbell to your hip.'},
  plateRow:     {gym:false, slot:'row', name:'Plate-loaded row', group:'Upper back', kind:'comp', equip:'plates', start:null, step:5, cue:'Chest on the pad, load both arms the same, pull to your ribs.', look:'Chest pad, two separate arms with handles in front and plate horns on the sides.'},
  plateLowRow:  {gym:false, slot:'row', name:'Plate-loaded low row', group:'Upper back', kind:'comp', equip:'plates', start:null, step:5, cue:'Sit tall, pull the low handles back to your hips.', look:'Seated with a chest pad, handles low and in front, plate horns on the sides.'},
  wideRow:      {slot:'row', name:'Wide-grip cable row', group:'Upper back', kind:'comp', equip:'stack', start:null, step:5, cue:'Wide bar, pull to your lower chest, elbows out.', look:'Seated cable row station with a long bar instead of the V-handle.'},

  // Biceps
  dbCurl:       {slot:'biceps', name:'DB bicep curl', group:'Biceps', kind:'iso', equip:'db', start:20, step:5, cue:'Elbows at your sides, no swinging, slow on the way down.'},
  cableCurl:    {slot:'biceps', name:'Cable bicep curl', group:'Biceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Low pulley, elbows still, squeeze at the top.', look:'Cable tower, low pulley, short bar or rope.'},
  hammer:       {slot:'biceps', name:'Hammer curl', group:'Biceps', kind:'iso', equip:'db', start:20, step:5, cue:'Palms facing each other, elbows still, slow on the way down.'},
  ezCurl:       {slot:'biceps', name:'EZ bar curl', group:'Biceps', kind:'iso', equip:'ezbar', start:40, step:10, cue:'Grip the angled part, elbows at your sides, no swinging.', look:'Short wavy bar, often on a rack with the total weight printed on the end.'},
  preacher:     {slot:'biceps', name:'Biceps curl machine', group:'Biceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Armpits snug on the pad, full stretch at the bottom, no bounce.', look:'Seated, upper arms on an angled pad, handles that curl up.'},
  inclineCurl:  {slot:'biceps', name:'Incline DB curl', group:'Biceps', kind:'iso', equip:'db', start:15, step:5, cue:'Bench at about 60 degrees, arms hang straight, curl without moving your elbows.'},
  ropeHammer:   {slot:'biceps', name:'Rope hammer curl', group:'Biceps', kind:'iso', equip:'stack', start:null, step:5, cue:'Low pulley, palms facing in, curl the rope to your chest.', look:'Cable tower, low pulley, rope attachment.'}
};

export const SLOT_LABEL = {chestPress:'Chest press', chestFly:'Chest fly', shPress:'Shoulder press', sideDelt:'Side delts', rearDelt:'Rear delts', triceps:'Triceps', lats:'Lats', row:'Upper back', biceps:'Biceps'};
export const TYPE_SLOTS = {A:['chestPress','chestFly','shPress','sideDelt','triceps'], B:['lats','row','biceps','rearDelt']};

export const WARMUP = {id:'tread', name:'Treadmill incline walk', group:'Warm-up', minsShort:5, minsLong:10};

// Mat only, no equipment. Ids from v2 kept; three added at the end.
export const ABS = [
  {id:'deadbug', name:'Dead bug', presc:'10 per side', cue:'Low back pressed into the mat, reach the opposite arm and leg out slowly.'},
  {id:'crunch', name:'Crunch', presc:'15 reps', cue:'Hands lightly behind your head, ribs toward hips, no neck pulling.'},
  {id:'plank', name:'Plank', presc:'30 to 45 sec', cue:'Elbows under shoulders, squeeze your glutes, keep a straight line.'},
  {id:'revcrunch', name:'Reverse crunch', presc:'12 reps', cue:'Knees bent, curl your hips off the mat, lower slowly.'},
  {id:'legRaise', name:'Lying leg raise', presc:'10 reps', cue:'Hands under your hips, lower your legs only as far as your back stays flat.'},
  {id:'sidePlank', name:'Side plank', presc:'20 to 30 sec per side', cue:'Elbow under shoulder, hips high, body in a straight line.'},
  {id:'bicycle', name:'Bicycle crunch', presc:'12 per side', cue:'Slow and controlled, elbow toward the opposite knee.'}
];

// Unchanged from v2: Push A / Pull B, short weekday (S) and long weekend (L).
export const TEMPLATES = {
  AS:['tread','dbPress','shPress','latRaise','ropePush','abs'],
  AL:['tread','dbPress','shPress','flyMachine','latRaise','ropePush','barPush','abs','abs'],
  BS:['tread','latPull','row','dbCurl','rearDelt','abs'],
  BL:['tread','latPull','closePull','row','dbCurl','cableCurl','rearDelt','abs','abs']
};

export const TYPE = {A:{name:'Push day', short:'push', groups:'Chest, shoulders and triceps'}, B:{name:'Pull day', short:'pull', groups:'Back, biceps and rear delts'}};

export const PEAKS = {
  shPress:{label:'Seated DB shoulder press', kind:'work', unit:'lb dumbbells', short:'Shoulder press'},
  dbCurl:{label:'DB bicep curl', kind:'work', unit:'lb dumbbells', short:'Curl'},
  bbBench:{label:'Barbell bench press', kind:'e1', unit:'lb estimated max', short:'Bench', hint:'Swap DB chest press for barbell bench to start tracking this one.'}
};

// n = workouts finished so far. 6 workouts make a week.
// bottom/top are the rep range ends per kind. bottom null means no drop rule (recovery week).
export function phaseFor(n){
  const week = Math.floor(n/6)+1;
  if (week<=2) return {week, label:'Ramp-up', sets:2, reps:{comp:'12-15',iso:'12-15'}, bottom:{comp:12,iso:12}, top:{comp:15,iso:15}, rir:'Stop every set with 3 to 4 reps left in the tank.'};
  if (week<=4) return {week, label:'Build', sets:3, reps:{comp:'10-12',iso:'10-12'}, bottom:{comp:10,iso:10}, top:{comp:12,iso:12}, rir:'Stop every set with 2 reps left in the tank.'};
  if (week>=9 && (week-9)%7===0) return {week, label:'Recovery week', sets:2, reps:{comp:'8-12',iso:'12-15'}, bottom:{comp:null,iso:null}, top:{comp:99,iso:99}, rir:'Easy week. Same weights, fewer sets, 3 reps left in the tank.'};
  return {week, label:'Progress', sets:3, reps:{comp:'8-12',iso:'12-15'}, bottom:{comp:8,iso:12}, top:{comp:12,iso:15}, rir:'On the last set of each exercise, stop with 1 rep left.'};
}

export const EASE_RIR = 'Welcome back. Keep it easy: 3 to 4 reps left on every set.';

/* ---------------- progression ---------------- */

const r1 = x => Math.round(x*100)/100;
const floorTo = (x, s) => r1(Math.floor(x/s + 1e-9)*s);
const ceilTo  = (x, s) => r1(Math.ceil(x/s - 1e-9)*s);
const fmt = x => String(r1(x));
export const e1rm = (w, r) => w*(1+r/30); // Epley estimate, same formula v2 uses

// Real jump for this exercise. A stack can carry its own plate size (stackStep) once he confirms it.
export function stepFor(ex){
  const q = EQUIP[ex.equip] || EQUIP.stack;
  return Number(ex.stackStep) > 0 ? Number(ex.stackStep) : (Number(ex.step) > 0 ? Number(ex.step) : q.step);
}

// Assisted sets count 0: the stack helps, it does not load.
export function setVolume(ex, w, r){ if (ex.assist) return 0; const q = EQUIP[ex.equip]; const m = Number(ex.countsAs) > 0 ? Number(ex.countsAs) : (q ? q.volMult : 1); return m * w * r; }

/*
 nextWeight(exercise, sessionSets, phaseTop, phaseBottom, currentWeight)
 exercise: an EX entry (optionally with stackStep for a confirmed stack plate size)
 sessionSets: [{w, r, done}] for this exercise today. Sets with done:false count as unfinished.
 phaseTop / phaseBottom: rep range ends for this exercise's kind (phaseFor(n).top[kind], .bottom[kind]).
 currentWeight: the weight used today, in the exercise's stored unit.
 Rules (coaching practice built on ACSM 2009, see GYM_NOTES.md):
  1. Up: every planned set finished and every set at or above the top of the range.
     Jump one step. Two steps only if every set beat the top by 3 or more and two steps is no more than 10% of the weight.
  2. Down: more than half of the finished sets fell below the bottom of the range.
     New weight aims for the bottom of the range from today's best set (Epley), at least one step down,
     never more than about 20% down in one go, never below the equipment minimum.
  3. Otherwise hold. Recovery week (top 99 or bottom null) never moves the weight.
*/
export function nextWeight(exercise, sessionSets, phaseTop, phaseBottom, currentWeight){
  const ex = exercise || {};
  const q = EQUIP[ex.equip] || EQUIP.stack;
  const step = stepFor(ex);
  const cur = Number(currentWeight);
  const hold = reason => ({action:'hold', weight: isFinite(cur) ? cur : currentWeight, reason});

  if (currentWeight === '' || currentWeight == null || !isFinite(cur)) return hold('No weight logged.');
  const all = Array.isArray(sessionSets) ? sessionSets : [];
  const done = all.filter(s => s && s.done !== false && Number(s.r) > 0)
                  .filter(s => s.w == null || s.w === '' || Number(s.w) === cur);
  if (!done.length) return hold('No finished sets.');
  const reps = done.map(s => Number(s.r));
  const list = reps.length < 3 ? reps.join(' and ') : reps.slice(0,-1).join(', ')+' and '+reps[reps.length-1];

  if (!(phaseTop < 99) || phaseBottom == null) return hold('Recovery week. Same weight.');

  const finishedAll = all.length > 0 && all.every(s => s && s.done !== false && Number(s.r) > 0);
  if (finishedAll && reps.every(r => r >= phaseTop)) {
    let jump = step;
    if (Math.min(...reps) >= phaseTop + 3 && 2*step <= cur*0.10) jump = 2*step;
    const w = r1(cur + jump);
    return {action:'up', weight:w, reason:`${list} reps, top of the range. Up to ${fmt(w)}.`};
  }

  const short = reps.filter(r => r < phaseBottom).length;
  if (short*2 > reps.length) {
    const best = Math.max(...done.map(s => e1rm(cur, Number(s.r))));
    const aim = floorTo(best/(1+phaseBottom/30), step);
    const floorCap = ceilTo(cur*0.8, step);
    let w = Math.min(Math.max(aim, floorCap), r1(cur - step));
    w = Math.max(w, q.min);
    if (!(w < cur)) return hold(`${list} reps, under ${phaseBottom}. Already at the lightest setting.`);
    return {action:'down', weight:r1(w), reason:`${list} reps, under ${phaseBottom}. Drop to ${fmt(w)} and own the range.`};
  }

  return hold(`Same weight. Get ${phaseTop} on every set to move up.`);
}
