/*GEAR 11
made by Andrew F and Kayla F

w game

*/

// scene obj
let backgrounds, player, keyboard, npcType, laneMarkers;
let scoreText, bestScoreText, titleText, startButton;

// sound
let audioObj, audioCtx, ambienceSource = null;
const sounds = {};
const sfxNames = ["small", "medium", "large", "screech", "ambience"];
const ambienceVolume = 20; //file quiet

// menu home pos
const playerHome = { x: 539, y: 941 };
const menuHome = { best: 0, title: 0, start: 0 };

// CARRRSS!!!
const cars = [
    { name: "small",  width: 75,  height: 160, laneForce: 5,  angleForce: 5,  defaultSpeed: 16 },
    { name: "medium", width: 80,  height: 190, laneForce: 6,  angleForce: 6,  defaultSpeed: 15.75 },
    { name: "truck",  width: 110, height: 560, laneForce: 10, angleForce: 10, defaultSpeed: 15.5 }
];
const carColors = [1, 2, 3, 4];

// lane backup, overwrite in init
let lanes = [155, 245, 412, 540, 669, 797, 925].map((x, i) => ({ num: i + 1, x }));

// spawn
const spawnDelayMin = 0.1;
const spawnDelayMax = 0.4;
const spawnRetryDelay = 0.1;
const maxCars = 25;
const spawnGap = 200;
const spawnSpeedGap = 500; // extra room for speed diff
const spawnLayer = 2;
let spawnTimer = 0;
let spawnDelay = 0.5;

// npc tune
const lanePull = 2;
const lanePullMax = 500;
const steerPower = 80;
const turnDamping = 15;
const turnMax = 500;
const turnMultiplier = 5;
const followDist = 120;
const laneDetectDist = 350;
const safeGap = 70;
const sameSpeedGap = 130;
const speedTolerance = 0.05;
const laneRecheckMargin = 0.5;
const laneTurnAngle = 8;

// lane change mov
const laneChangeSpeed = 140;
const laneChangeGain = 4;
const laneChangeResponse = 8;
const laneChangeTimeout = 4;
const laneChangeCooldown = 1.5;

// lane change state
const laneState = { idle: 0, waiting: 1, signaling: 2, moving: 3 };

// crash/spin
const playerSpinAngle = 50;
const npcSpinAngle = 30;
const spinEndDelay = 3;
const offscreenEndDelay = 1.6;
const screechVolume = 0.35;
const bumpMinImpact = 250;
const bumpVolume = 0.6;
const bumpPadding = 2;
const topKillDistance = 800;
let touchingPairs = new Set();

// gearometer or watever its called
let gearLine, gearTween, gearTarget;
let shakeTime = 0;
const gearAngles = [279.7, 291.6, 305.8, 321.5, 339.5, 354.6, 370.9, 388.3, 406.6, 421.8, 439.9]; // dont ask

// score
let score = 0;
const passPoints = 10;
const gear11Bonus = 3;
const passMargin = 40; //no flicker

// hit sfx
let playerVelBefore = [0, 0];
const npcVelBefore = new Map();
let lastHitUid = -1;

// state
let isPlaying = false;
let isEnding = false;
let resetTimer = 0;
let gameOverTimer = -1; // Timer behavior event never fired, manual
let playerLinearDamping, playerAngularDamping;
let offscreenHandled = false;
let bestValue = 0;
let storage;
const bestKey = "bestScore";

runOnStartup(async runtime => {
    runtime.addEventListener("beforeprojectstart", () => init(runtime));
});

// setup ----

async function init(runtime) {
    backgrounds = runtime.objects.Background;
    npcType = runtime.objects.NPC;
    player = runtime.objects.Player.getFirstInstance();
    laneMarkers = runtime.objects.CenterLanes;
    keyboard = runtime.keyboard;

    setupPlayerPhysics();
    setupLanes();
    setupGearNeedle(runtime);
    setupHud(runtime);
    setupMenu(runtime);
    setupInput(runtime);
    setupStorage(runtime);

    runtime.addEventListener("pretick", saveVelocities);
    runtime.addEventListener("tick", () => tick(runtime));

    await loadSounds(runtime);
    startAmbience();
}

function setupPlayerPhysics() {
    const physics = player.behaviors.Physics;
    physics.behavior.steppingMode = "variable"; // dt step
    physics.behavior.worldGravity = 0; // top down
    playerLinearDamping = physics.linearDamping;
    playerAngularDamping = physics.angularDamping;
}

// lane x from centerlanes, merge close one
function setupLanes() {
    const markers = laneMarkers.getAllInstances();
    const xs = markers.map(marker => marker.x).sort((a, b) => a - b);
    const merged = [];

    for (const x of xs) {
        const isNewLane = !merged.length || x - merged.at(-1) > 10;
        if (isNewLane) merged.push(x);
    }

    if (merged.length) lanes = merged.map((x, i) => ({ num: i + 1, x }));
    markers.forEach(marker => { marker.isVisible = false; }); // hide
}

function setupGearNeedle(runtime) {
    gearLine = runtime.objects.gearLine.getFirstInstance();
    if (!gearLine) return;
    gearTarget = gearAngles[10] * Math.PI / 180;
    gearLine.angle = gearTarget;
}

function setupHud(runtime) {
    const scoreObj = runtime.objects.Score;
    scoreText = scoreObj ? scoreObj.getFirstInstance() : null;

    audioObj = runtime.objects.Audio;
    audioCtx = audioObj ? audioObj.audioContext : null;
}

function setupMenu(runtime) {
    bestScoreText = runtime.objects.bestScore.getFirstInstance();
    titleText = runtime.objects.Title.getFirstInstance();
    startButton = runtime.objects.startButton.getFirstInstance();
    // save start y, slide back later
    menuHome.best = bestScoreText.y;
    menuHome.title = titleText.y;
    menuHome.start = startButton.y;
}

function setupStorage(runtime) {
    storage = runtime.storage;
    showBest();
    loadBest();
}

function setupInput(runtime) {
    runtime.addEventListener("keydown", onGearKey);
    runtime.addEventListener("pointerdown", onStartClick);

    // browser block audio till click/key
    const resumeAudio = () => {
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    };
    runtime.addEventListener("pointerdown", resumeAudio);
    runtime.addEventListener("keydown", resumeAudio);
}

function onGearKey(e) {
    if (e.repeat || !isPlaying || player.instVars.spunOut) return; // no shift in spin
    if (!shiftGear(e.code)) return;
    updateGearNeedleTarget();
}

// true if gear change
function shiftGear(code) {
    const iv = player.instVars;
    if (code === "KeyQ" && iv.gear > 3) {
        iv.gear--;
        return true;
    }
    if (code === "KeyE" && iv.gear < 11) {
        iv.gear++;
        return true;
    }
    return false;
}

function onStartClick(e) {
    if (!startButton || !startButton.isVisible || isPlaying || isEnding) return;
    const [x, y] = startButton.layer.cssPxToLayer(e.clientX, e.clientY);
    if (startButton.containsPoint(x, y)) startGame();
}

async function loadSounds(runtime) {
    for (const name of sfxNames) {
        const url = runtime.assets.getMediaFileUrl(name + ".webm");
        const data = await runtime.assets.fetchArrayBuffer(url);
        sounds[name] = await audioCtx.decodeAudioData(data);
    }
}

// main loop ----

function tick(runtime) {
    tickGameOverTimer(runtime.dt);
    moveBackground(runtime);
    movePlayer(runtime);
    moveNpcs(runtime);
    spawnCar(runtime);
    updateGearNeedle(runtime);
    updateScore();
    checkHits();
    npcHits();
    checkBounds();
    if (!isPlaying && !isEnding) player.instVars.gear = 11; // menu, max gear cool
    if (resetTimer > 0) tickReset(runtime.dt);
}

function tickGameOverTimer(dt) {
    if (gameOverTimer <= 0) return;
    gameOverTimer -= dt;
    if (gameOverTimer > 0) return;
    gameOverTimer = -1;
    endGame();
}

function tickReset(dt) {
    resetTimer -= dt;
    if (resetTimer > 0) return;

    // player back to normal after crash
    const physics = player.behaviors.Physics;
    player.angle = 0;
    physics.isEnabled = true;
    physics.setVelocity(0, 0);
    physics.angularVelocity = 0;
    physics.linearDamping = playerLinearDamping;
    physics.angularDamping = playerAngularDamping;
    isEnding = false;
}

function moveBackground(runtime) {
    for (const bg of backgrounds.getAllInstances()) {
        bg.y += player.instVars.speed * runtime.dt;
        const box = bg.getBoundingBox();
        // loop, bg 2 tile tall so shift half
        if (box.top >= bg.layer.getViewport().top) bg.y -= (box.bottom - box.top) / 2;
    }
}

// helper ----

function wrapAngle(deg) {
    return ((deg + 180) % 360 + 360) % 360 - 180;
}

function tweenProp(obj, prop, value, time, ease) {
    obj.behaviors.Tween.startTween(prop, value, time, ease);
}

// old one-liner unreadable, same logic
function boxesApart(a, b, pad) {
    if (a.right + pad < b.left) return true;
    if (b.right + pad < a.left) return true;
    if (a.bottom + pad < b.top) return true;
    return b.bottom + pad < a.top;
}

// split, no giant condition
function isFullyOffscreen(box, viewport) {
    if (box.right < viewport.left) return true;
    if (box.left > viewport.right) return true;
    if (box.bottom < viewport.top) return true;
    return box.top > viewport.bottom;
}

function isOnScreen(inst) {
    const viewport = inst.layer.getViewport();
    const box = inst.getBoundingBox();
    return box.bottom > viewport.top && box.top < viewport.bottom;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

// player ----

function movePlayer(runtime) {
    const physics = player.behaviors.Physics;
    if (!physics.isEnabled) return; // physics off after crash

    if (!isPlaying) {
        physics.setVelocity(0, 0);
        physics.angularVelocity = 0;
        return;
    }

    const angle = wrapAngle(player.angleDegrees);
    if (Math.abs(angle) > playerSpinAngle) spinOut();

    if (player.instVars.spunOut) {
        applySpinPhysics(physics);
        return;
    }

    applyPlayerControls(physics, angle);
    applyPlayerSpeed(physics);

    // kill side drift, dt scale
    const damp = Math.pow(0.25, runtime.dt * 60);
    physics.setVelocity(physics.getVelocityX() * damp, physics.getVelocityY());
}

function applySpinPhysics(physics) {
    // slide around, low damp = slippery
    physics.applyForce(0, player.instVars.speed * 1.5);
    physics.linearDamping = 0.3;
    physics.angularDamping = 0.3;
}

function applyPlayerControls(physics, angle) {
    const iv = player.instVars;
    // less turn when straight, more when already angled, feel better
    const turnScale = 0.2 + Math.min(Math.abs(angle) / 10, 1) * 0.8;
    const isDown = (a, b) => keyboard.isKeyDown(a) || keyboard.isKeyDown(b);

    if (isDown("ArrowLeft", "KeyA")) physics.applyTorque(-iv.turnTorque * turnScale);
    if (isDown("ArrowRight", "KeyD")) physics.applyTorque(iv.turnTorque * turnScale);
    if (isDown("ArrowUp", "KeyW")) physics.applyForce(0, -iv.VerticalSpeed * Math.cos(player.angle));
    if (isDown("ArrowDown", "KeyS")) physics.applyForce(0, 0.5 * iv.VerticalSpeed * Math.cos(player.angle));
}

function applyPlayerSpeed(physics) {
    const iv = player.instVars;
    // gear 11 = over the top one
    iv.speed = iv.gear < 11 ? 1500 + (iv.gear - 3) * 75 : 2500;
    physics.applyForce(iv.moveSpeed * Math.sin(player.angle), 0);
}

// npc state + lookup ----

function ensureNpcState(npc) {
    // custom prop on instance, ??= set once
    npc.laneState ??= laneState.idle;
    npc.laneRetry ??= 0;
    npc.laneTimer ??= 0;
    npc.laneMoveTimer ??= 0;
    npc.targetLane ??= 0;
    npc.laneStartX ??= npc.x;
    npc.signalFrame ??= 0;
    npc.signalOn ??= false;
    npc.signalActive ??= false;
    npc.blinkTimer ??= 0;
    npc.signalOffTimer ??= 0;
    npc.passed ??= false;
    npc.passPointsGiven ??= 0;
}

function speedOf(npc) {
    return npc.instVars.spunOut ? 0 : (npc.instVars.speed ?? 0);
}

function closestLane(x) {
    return lanes.reduce((best, lane) => {
        return Math.abs(lane.x - x) < Math.abs(best.x - x) ? lane : best;
    });
}

// in lane OR heading in
function occupiesLane(other, laneNum) {
    if (closestLane(other.x).num === laneNum) return true;
    return other.laneState >= laneState.signaling && other.targetLane === laneNum;
}

// car right ahead
function frontInfo(npc) {
    const box = npc.getBoundingBox();
    const laneNum = closestLane(npc.x).num;
    let front = null;
    let gap = Infinity;

    for (const other of npcType.getAllInstances()) {
        if (other === npc || other.y >= npc.y) continue;
        if (!occupiesLane(other, laneNum)) continue;

        const dist = box.top - other.getBoundingBox().bottom;
        if (dist >= gap) continue;
        gap = dist;
        front = other;
    }
    return { front, gap };
}

// nearest ahead + behind in lane
function neighborsInLane(npc, lane) {
    const box = npc.getBoundingBox();
    const result = { front: null, back: null, frontGap: Infinity, backGap: Infinity };

    for (const other of npcType.getAllInstances()) {
        if (other === npc || !occupiesLane(other, lane.num)) continue;

        const otherBox = other.getBoundingBox();
        const isAhead = other.y < npc.y;
        const dist = isAhead ? box.top - otherBox.bottom : otherBox.top - box.bottom;

        if (isAhead && dist < result.frontGap) {
            result.frontGap = dist;
            result.front = other;
        }
        if (!isAhead && dist < result.backGap) {
            result.backGap = dist;
            result.back = other;
        }
    }
    return result;
}

function frontIsBlocking(near, speed, margin) {
    if (!near.front) return false;

    const frontSpeed = speedOf(near.front);
    if (near.frontGap < safeGap * margin) return true;
    if (frontSpeed < speed - speedTolerance) return true; // slower, get stuck

    const sameSpeed = Math.abs(frontSpeed - speed) <= speedTolerance;
    return sameSpeed && near.frontGap < sameSpeedGap * margin;
}

function backIsBlocking(near, speed, margin) {
    if (!near.back) return false;

    const gap = safeGap * margin;
    if (near.backGap < gap) return true;

    // faster car behind, dont cut off
    const backSpeed = speedOf(near.back);
    return backSpeed > speed + speedTolerance && near.backGap < gap * 1.5;
}

// margin < 1 = less strict. -1 = no room
function laneRoom(npc, lane, speed, margin = 1) {
    const near = neighborsInLane(npc, lane);
    if (frontIsBlocking(near, speed, margin)) return -1;
    if (backIsBlocking(near, speed, margin)) return -1;
    return Math.min(near.frontGap, near.backGap);
}

function findOpenLane(npc, speed) {
    const current = closestLane(npc.x);
    const options = lanes
        .filter(lane => Math.abs(lane.num - current.num) === 1)
        .map(lane => ({ lane, room: laneRoom(npc, lane, speed) }))
        .filter(option => option.room >= 0);
    if (!options.length) return null;

    // roomiest, chance if same
    const bestRoom = Math.max(...options.map(option => option.room));
    const best = options.filter(option => option.room === bestRoom);
    return best[Math.floor(Math.random() * best.length)].lane;
}

// npc smart

function steer(npc, physics, targetAngle, scale) {
    const error = wrapAngle(targetAngle - npc.angleDegrees) * Math.PI / 180;
    const force = (error * steerPower - physics.angularVelocity * turnDamping) * scale;
    const max = turnMax * scale;
    physics.applyTorque(clamp(force, -max, max) * turnMultiplier);
}

function cancelLaneChange(npc) {
    // reset all lane change stuff
    npc.laneState = laneState.idle;
    npc.laneTimer = 0;
    npc.laneMoveTimer = 0;
    npc.blinkTimer = 0;
    npc.signalOffTimer = 0;
    npc.instVars.canChangeLane = 0;
    npc.instVars.changingLanes = 0;
    npc.signalActive = false;
    npc.signalOn = false;
    npc.animationFrame = 0;
}

function spinNpc(npc) {
    if (npc.instVars.spunOut) return;
    npc.instVars.spunOut = true;
    if (npc.laneState !== laneState.idle) cancelLaneChange(npc);
    if (isOnScreen(npc)) playSfx(sounds.screech, screechVolume); // screech only if visible
}

// slow behind slower car, check want pass
function followSpeed(npc, baseSpeed) {
    const { front, gap } = frontInfo(npc);
    if (!front) return { speed: baseSpeed, wantsPass: false };

    const frontSpeed = speedOf(front);
    const isSlower = frontSpeed < baseSpeed - speedTolerance;
    const isClose = gap < followDist;
    const speed = isSlower && isClose
        ? frontSpeed * clamp(gap / followDist, 0, 1)
        : baseSpeed;

    return { speed, wantsPass: isSlower && gap < laneDetectDist };
}

function tryStartLaneChange(npc, baseSpeed) {
    const canStart = npc.laneState === laneState.idle
        && npc.laneRetry <= 0
        && !npc.instVars.spunOut;
    if (!canStart) return;

    npc.laneRetry = 0.5; // retry in 0.5s
    // 50% normal, 1 = more car move = better? idk i liek signal so yah
    if (Math.random() >= 1) return;

    const target = findOpenLane(npc, baseSpeed);
    if (!target) return;

    npc.instVars.canChangeLane = 1;
    npc.targetLane = target.num;
    npc.laneState = laneState.waiting;
    npc.laneTimer = Math.random() * 3; // wait 0-3s
}

// wait signal movee
function stepLaneChange(npc, dt, baseSpeed) {
    const target = lanes.find(lane => lane.num === npc.targetLane);
    const hasNoRoom = () => !target || laneRoom(npc, target, baseSpeed, laneRecheckMargin) < 0;

    const isPreparing = npc.laneState === laneState.waiting || npc.laneState === laneState.signaling;
    if (isPreparing && hasNoRoom()) cancelLaneChange(npc); // 

    if (npc.laneState === laneState.waiting) tickWaiting(npc, dt, target);
    else if (npc.laneState === laneState.signaling) npc.laneTimer -= dt;

    if (npc.signalActive) tickBlinker(npc, dt);
    if (npc.laneState === laneState.signaling && npc.laneTimer <= 0) beginMoving(npc, hasNoRoom());
    tickSignalOff(npc, dt);
}

function tickWaiting(npc, dt, target) {
    npc.laneTimer -= dt;
    if (npc.laneTimer > 0) return;

    npc.laneState = laneState.signaling;
    npc.signalFrame = target.x < npc.x ? 1 : 2; // 1 left, 2 right
    npc.signalActive = true;
    npc.signalOn = true;
    npc.animationFrame = npc.signalFrame;
    npc.blinkTimer = 0.33;
    npc.laneTimer = 1 + Math.random() * 0.5; // blink 1-1.5s
}

function tickBlinker(npc, dt) {
    npc.blinkTimer -= dt;
    if (npc.blinkTimer > 0) return;

    npc.signalOn = !npc.signalOn;
    npc.blinkTimer += 0.33;
    npc.animationFrame = npc.signalOn ? npc.signalFrame : 0;
}

function beginMoving(npc, hasNoRoom) {
    if (hasNoRoom) {
        cancelLaneChange(npc);
        return;
    }
    npc.laneState = laneState.moving;
    npc.laneMoveTimer = 0;
    npc.instVars.changingLanes = 1;
    npc.laneStartX = npc.x;
    npc.signalOffTimer = 0.5; // blinker 
}

function tickSignalOff(npc, dt) {
    if (npc.signalOffTimer <= 0) return;
    npc.signalOffTimer -= dt;
    if (npc.signalOffTimer > 0) return;

    npc.signalActive = false;
    npc.signalOn = false;
    npc.animationFrame = 0;
}

function moveToLane(npc, physics, dt, angleScale) {
    const target = lanes.find(lane => lane.num === npc.targetLane);
    npc.laneMoveTimer += dt;
    if (!target || npc.laneMoveTimer > laneChangeTimeout) {
        cancelLaneChange(npc); // too slow, bail
        return;
    }

    // ease sideway to targ
    const dx = target.x - npc.x;
    const desiredVx = Math.sign(dx) * Math.min(laneChangeSpeed, Math.abs(dx) * laneChangeGain);
    const vx = physics.getVelocityX();
    physics.setVelocity(vx + (desiredVx - vx) * Math.min(1, laneChangeResponse * dt), physics.getVelocityY());
    steer(npc, physics, Math.sign(target.x - npc.laneStartX) * laneTurnAngle, angleScale);

    const totalDist = Math.abs(target.x - npc.laneStartX);
    const stillMoving = totalDist > 0 && Math.abs(dx) > Math.max(8, totalDist * 0.12);
    if (stillMoving) return; // nothere yet

    finishLaneChange(npc, physics, target);
}

function finishLaneChange(npc, physics, target) {
    physics.setVelocity(physics.getVelocityX() * 0.25, physics.getVelocityY()); // kill side speed
    npc.instVars.currentLane = target.num;
    npc.instVars.changingLanes = 0;
    npc.instVars.canChangeLane = 0;
    npc.laneState = laneState.idle;
    npc.laneMoveTimer = 0;
    npc.laneRetry = laneChangeCooldown; // no instant re-switch
}

function pullToLaneCenter(npc, physics, laneScale) {
    if (npc.instVars.changingLanes || npc.instVars.spunOut) return;

    const diff = closestLane(npc.x).x - npc.x;
    const max = lanePullMax * laneScale;
    physics.applyForce(clamp(diff * lanePull * laneScale, -max, max), 0);
}

// kill da cars
function destroyIfFar(npc) {
    const box = npc.getBoundingBox();
    const viewport = npc.layer.getViewport();
    const isBelow = box.top > viewport.bottom;
    const isTooFarAbove = box.bottom < viewport.top - topKillDistance;
    if (isBelow || isTooFarAbove) npc.destroy();
}

function updateNpc(npc, dt) {
    ensureNpcState(npc);
    const physics = npc.behaviors.Physics;
    const laneScale = npc.instVars.laneForceScale ?? 1;
    const angleScale = npc.instVars.angleForceScale ?? 1;
    if (Math.abs(wrapAngle(npc.angleDegrees)) > npcSpinAngle) spinNpc(npc);

    const baseSpeed = speedOf(npc);
    const { speed, wantsPass } = followSpeed(npc, baseSpeed);

    npc.laneRetry = Math.max(0, npc.laneRetry - dt);
    if (wantsPass) {
        tryStartLaneChange(npc, baseSpeed);
    } else {
        // nothing to pass, drop half-start change
        npc.laneRetry = 0;
        const isPreparing = npc.laneState === laneState.waiting || npc.laneState === laneState.signaling;
        if (isPreparing) cancelLaneChange(npc);
    }

    stepLaneChange(npc, dt, baseSpeed);

    // fake road scroll + npc forward won speedd push
    physics.applyForce(0, ((player.instVars.speed ?? 0) / 1000) * physics.mass);
    physics.applyForce(0, -(speed / 10) * physics.mass);

    if (npc.laneState === laneState.moving) moveToLane(npc, physics, dt, angleScale);
    else if (!npc.instVars.spunOut) steer(npc, physics, 0, angleScale);

    pullToLaneCenter(npc, physics, laneScale);
    destroyIfFar(npc);
}

function moveNpcs(runtime) {
    for (const npc of npcType.getAllInstances()) updateNpc(npc, runtime.dt);
}

// gear needle

function updateGearNeedleTarget() {
    if (!gearLine) return;
    const target = gearAngles[player.instVars.gear - 1] * Math.PI / 180;
    let from = gearTarget;

    // mid-tween start from current, else jump
    if (gearTween && !gearTween.isReleased) {
        from = gearTween.value;
        gearTween.stop();
    }
    gearTarget = target;
    gearTween = gearLine.behaviors.Tween.startTween("value", target, 0.35, "out-sine", {
        startValue: from,
        tags: "gear"
    });
}

function updateGearNeedle(runtime) {
    if (!gearLine) return;
    const gear = player.instVars.gear;
    shakeTime += runtime.dt;
    const base = gearTween && !gearTween.isReleased ? gearTween.value : gearTarget;

    // shake more at high gear, 2 sine so not reg
    let amplitude = 0;
    let frequency = 0;
    if (gear === 11) {
        amplitude = 5.5;
        frequency = 65;
    } else if (gear >= 7) {
        amplitude = 0.35 + (gear - 7) * 0.4;
        frequency = 34 + (gear - 7) * 5;
    }

    const wobble = Math.sin(shakeTime * frequency) + Math.sin(shakeTime * frequency * 1.7 + 1.3) * 0.35;
    gearLine.angle = base + wobble * amplitude * Math.PI / 180;
}

// car spawn
function spawnCar(runtime) {
    spawnTimer += runtime.dt;
    if (spawnTimer < spawnDelay) return;
    spawnTimer = 0;
    if (npcType.getAllInstances().length >= maxCars) return;

    // fail = restart
    const spawned = trySpawn();
    spawnDelay = spawned
        ? spawnDelayMin + Math.random() * (spawnDelayMax - spawnDelayMin)
        : spawnRetryDelay;
}

function spawnBlocked(lane, car, speed, spawnY) {
    for (const other of npcType.getAllInstances()) {
        const xGap = (car.width + other.width) / 2;
        const otherSpeed = other.instVars.speed ?? 0;
        const closing = spawnY < other.y ? otherSpeed - speed : speed - otherSpeed;
        const yGap = (car.height + other.height) / 2 + spawnGap + Math.max(0, closing) * spawnSpeedGap;

        const sameColumn = Math.abs(lane.x - other.x) < xGap;
        const sameRow = Math.abs(spawnY - other.y) < yGap;
        if (sameColumn && sameRow) return true;
    }
    return false;
}

function pickCar() {
    // 1 in 11 truck so no crowd
    if (Math.random() < 1 / 11) return cars[2];
    return cars[Math.floor(Math.random() * 2)];
}

// fisher-yates, stackoverflow thing
function shuffled(list) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function spawnLaneOptions() {
    if (isPlaying) return [...lanes];
    // middle lane empty, title visible
    const middleNum = lanes[Math.floor(lanes.length / 2)].num;
    return lanes.filter(lane => lane.num !== middleNum);
}

function trySpawn() {
    const car = pickCar();
    // not -0.15 oops, works bettr tho ;-;
    const speed = car.defaultSpeed + (Math.random() * 0.3 - 1);
    const animation = car.name + carColors[Math.floor(Math.random() * carColors.length)];

    // spawn above screen
    const spawnY = player.layer.getViewport().top - car.height - 8;

    const lane = shuffled(spawnLaneOptions()).find(l => !spawnBlocked(l, car, speed, spawnY));
    if (!lane) return false;

    const npc = npcType.createInstance(spawnLayer, lane.x, spawnY);
    npc.setAnimation(animation);
    npc.stopAnimation();
    npc.animationFrame = 0;
    npc.width = car.width;
    npc.height = car.height;
    npc.angle = 0;

    const iv = npc.instVars;
    iv.laneForceScale = car.laneForce;
    iv.angleForceScale = car.angleForce;
    iv.currentLane = lane.num;
    iv.spunOut = false;
    iv.changingLanes = 0;
    iv.canChangeLane = 0;
    iv.speed = speed;

    ensureNpcState(npc);
    return true;
}

// score 

function gearMultiplier() {
    const gear = player.instVars.gear;
    return gear >= 11 ? gear * gear11Bonus : gear;
}

function boxCenterY(box) {
    return (box.top + box.bottom) / 2;
}

function scoreNpc(npc, playerCenter) {
    ensureNpcState(npc);
    const dy = boxCenterY(npc.getBoundingBox()) - playerCenter; // + = behind

    const justPassed = !npc.passed && dy > passMargin && !player.instVars.spunOut; // no pts in spin
    if (justPassed) {
        npc.passed = true;
        npc.passPointsGiven = Math.round(passPoints * gearMultiplier());
        score += npc.passPointsGiven;
        return;
    }

    const backInFront = npc.passed && dy < -passMargin;
    if (!backInFront) return;

    // back ahead, take pts back
    score = Math.max(0, score - npc.passPointsGiven);
    npc.passed = false;
    npc.passPointsGiven = 0;
}

function updateScore() {
    if (!isPlaying) return;
    const playerCenter = boxCenterY(player.getBoundingBox());

    for (const npc of npcType.getAllInstances()) scoreNpc(npc, playerCenter);

    if (scoreText) scoreText.text = Math.floor(score).toString().padStart(5, "0");
}

// hit + impact sfx

function saveVelocities() {
    // BEFORE physics, speed before hit
    const physics = player.behaviors.Physics;
    playerVelBefore = [physics.getVelocityX(), physics.getVelocityY()];

    npcVelBefore.clear();
    for (const npc of npcType.getAllInstances()) {
        const npcPhysics = npc.behaviors.Physics;
        npcVelBefore.set(npc.uid, [npcPhysics.getVelocityX(), npcPhysics.getVelocityY()]);
    }
}

function distanceSqToBox(box, x, y) {
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    return dx * dx + dy * dy;
}

function closestNpcTo(x, y, npcs) {
    let closest = null;
    let bestDist = Infinity;

    for (const npc of npcs) {
        const dist = distanceSqToBox(npc.getBoundingBox(), x, y);
        if (dist >= bestDist) continue;
        bestDist = dist;
        closest = npc;
    }
    return { npc: closest, dist: bestDist };
}

// npc closest to any contact pt
function findContactNpc(physics) {
    const npcs = npcType.getAllInstances();
    let hit = null;
    let bestDist = Infinity;

    for (let i = 0; i < physics.getContactCount(); i++) {
        const [cx, cy] = physics.getContact(i);
        const { npc, dist } = closestNpcTo(cx, cy, npcs);
        if (dist >= bestDist) continue;
        bestDist = dist;
        hit = npc;
    }
    return bestDist > 20 * 20 ? null : hit; // too far
}

function checkHits() {
    const physics = player.behaviors.Physics;
    if (!isPlaying || !physics.isEnabled) return;

    const hitNpc = findContactNpc(physics);
    if (!hitNpc) {
        lastHitUid = -1;
        return;
    }

    const npcVel = npcVelBefore.get(hitNpc.uid) ?? [0, 0];
    const [nx, ny] = hitNormal(hitNpc, player);
    // rel vel along hit dir
    const relX = playerVelBefore[0] - npcVel[0];
    const relY = playerVelBefore[1] - npcVel[1];
    const impact = Math.max(0, -(relX * nx + relY * ny));

    if (impact < 250 || hitNpc.uid === lastHitUid) return; // too soft 
    lastHitUid = hitNpc.uid;
    playImpact(impact);
}

// truck side wrong w/ center to center, use box size
function hitNormal(from, to) {
    const fromBox = from.getBoundingBox();
    const toBox = to.getBoundingBox();
    const dx = (toBox.left + toBox.right) / 2 - (fromBox.left + fromBox.right) / 2;
    const dy = boxCenterY(toBox) - boxCenterY(fromBox);
    const halfW = ((fromBox.right - fromBox.left) + (toBox.right - toBox.left)) / 2;
    const halfH = ((fromBox.bottom - fromBox.top) + (toBox.bottom - toBox.top)) / 2;

    if (Math.abs(dx) / halfW > Math.abs(dy) / halfH) return [dx >= 0 ? 1 : -1, 0];
    return [0, dy >= 0 ? 1 : -1];
}

function playImpact(impact, volumeScale = 1) {
    if (impact < 600) playSfx(sounds.small, 1 * volumeScale);
    else if (impact < 1000) playSfx(sounds.medium, 1.5 * volumeScale);
    else playSfx(sounds.large, 2.0 * volumeScale);
}

function pairKey(a, b) {
    return a.uid < b.uid ? a.uid + "_" + b.uid : b.uid + "_" + a.uid;
}

function bumpNpcPair(a, b) {
    const aVel = npcVelBefore.get(a.uid);
    const bVel = npcVelBefore.get(b.uid);
    if (!aVel || !bVel) return;

    const [nx, ny] = hitNormal(a, b);
    const impact = Math.max(0, -((bVel[0] - aVel[0]) * nx + (bVel[1] - aVel[1]) * ny));

    if (impact < bumpMinImpact) return;
    if (!isOnScreen(a) && !isOnScreen(b)) return; // no sound offscreen
    playImpact(impact, bumpVolume);
}

function checkNpcPair(a, b, touching) {
    if (boxesApart(a.getBoundingBox(), b.getBoundingBox(), bumpPadding)) return;

    const key = pairKey(a, b);
    touching.add(key);
    if (touchingPairs.has(key)) return; // touching last frame, no repeat

    bumpNpcPair(a, b);
}

function npcHits() {
    const npcs = npcType.getAllInstances();
    const touching = new Set();

    for (let i = 0; i < npcs.length; i++) {
        for (let j = i + 1; j < npcs.length; j++) checkNpcPair(npcs[i], npcs[j], touching);
    }
    touchingPairs = touching;
}

// audio

function startAmbience() {
    if (ambienceSource) return;
    const source = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    source.buffer = sounds.ambience;
    source.loop = true;
    gain.gain.value = ambienceVolume;
    source.connect(gain);
    gain.connect(audioObj.destinationNode);
    source.start();
    ambienceSource = source;
}

function playSfx(sound, volume = 1) {
    if (!sound) return; // not loaded
    const source = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    source.buffer = sound;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(audioObj.destinationNode);
    source.start();
}

// best

async function loadBest() {
    const saved = parseInt(await storage.getItem(bestKey), 10);
    bestValue = Math.max(bestValue, saved || 0);
    showBest();
}

async function saveBest() {
    await storage.setItem(bestKey, bestValue);
}

function showBest() {
    bestScoreText.text = "Best:\n" + bestValue.toString().padStart(5, "0");
}

// game flo

function markExistingNpcsPassed() {
    // no free pts from menu
    const playerCenter = boxCenterY(player.getBoundingBox());

    for (const npc of npcType.getAllInstances()) {
        ensureNpcState(npc);
        npc.passed = boxCenterY(npc.getBoundingBox()) > playerCenter;
        npc.passPointsGiven = 0;
    }
}

function startGame() {
    if (isPlaying || isEnding) return; // no start mid reset

    isPlaying = true;
    offscreenHandled = false;
    player.instVars.gear = 3;
    updateGearNeedleTarget();
    score = 0;

    markExistingNpcsPassed();

    // menu anims
    if (scoreText) tweenProp(scoreText, "opacity", 1, 0.6, "out-sine");
    tweenProp(bestScoreText, "y", menuHome.best - 600, 0.5, "in-sine");
    tweenProp(titleText, "y", menuHome.title - 600, 0.5, "in-sine");
    tweenProp(startButton, "y", menuHome.start + 650, 0.5, "in-sine");

    gameOverTimer = -1;
    player.instVars.spunOut = false;
}

function endGame() {
    if (!isPlaying || isEnding) return;
    isPlaying = false;
    isEnding = true;

    saveIfBest();
    npcType.getAllInstances().forEach(npc => npc.destroy());

    spawnTimer = 0;
    spawnDelay = 0.5;
    lastHitUid = -1;

    resetPlayerForMenu();
    showMenu();

    resetTimer = 0.55; // tickReset re-enable physics after
}

function saveIfBest() {
    if (Math.floor(score) <= bestValue) return;
    bestValue = Math.floor(score);
    showBest();
    saveBest();
}

function resetPlayerForMenu() {
    const physics = player.behaviors.Physics;
    physics.setVelocity(0, 0);
    physics.angularVelocity = 0;
    physics.isEnabled = false;

    gameOverTimer = -1;
    player.instVars.spunOut = false;
    player.instVars.gear = 11;
    player.instVars.speed = 2500;

    player.x = playerHome.x;
    player.y = playerHome.y;
    player.opacity = 0;
    player.angleDegrees = wrapAngle(player.angleDegrees); // wrap, else unwind spin

    tweenProp(player, "angle", 0, 0.5, "out-sine");
    tweenProp(player, "opacity", 1, 0.5, "out-sine");
    updateGearNeedleTarget();
}

function showMenu() {
    tweenProp(bestScoreText, "y", menuHome.best, 0.5, "out-sine");
    tweenProp(titleText, "y", menuHome.title, 0.5, "out-sine");
    tweenProp(startButton, "y", menuHome.start, 0.5, "out-sine");
    if (scoreText) tweenProp(scoreText, "opacity", 0, 0.6, "in-sine");
}

function spinOut(delay = spinEndDelay) {
    if (!isPlaying || player.instVars.spunOut) return;
    player.instVars.spunOut = true;
    gameOverTimer = delay;
    playSfx(sounds.screech, 1);
}

function checkBounds() {
    if (!isPlaying) return;
    if (!isFullyOffscreen(player.getBoundingBox(), player.layer.getViewport())) return;

    if (!player.instVars.spunOut) {
        spinOut(offscreenEndDelay); // off screen = DIEE
        return;
    }
    if (offscreenHandled) return;

    //cut timer short
    offscreenHandled = true;
    gameOverTimer = Math.min(gameOverTimer, offscreenEndDelay);
}