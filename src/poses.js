// Pose definitions in degrees. Keys without L/R apply to both sides (mirrored).
// Keys ending in L or R are written in the same "left side" convention and mirrored for R.
// x: bend (arms/legs forward = negative, knees positive, spine forward = positive)
// z: side (arms/legs outward = positive)
export const BODY_POSES = [
  { id: 'apose', ja: 'Aポーズ', en: 'A-pose', joints: { shoulder: { z: 14 }, elbow: { x: -6 }, hip: { z: 4 } }, hands: 'relaxed' },
  { id: 'tpose', ja: 'Tポーズ', en: 'T-pose', joints: { shoulder: { z: 90 } }, hands: 'open' },
  { id: 'stand', ja: '立ち（楽に）', en: 'Relaxed stand', joints: { shoulder: { z: 7, x: 4 }, elbow: { x: -14 }, hip: { z: 2 }, spine: { x: 2 }, head: { x: 3 } }, hands: 'relaxed' },
  {
    id: 'walk', ja: '歩く', en: 'Walk',
    joints: {
      hipL: { x: -28, z: 2 }, hipR: { x: 18, z: 2 }, kneeL: { x: 10 }, kneeR: { x: 36 },
      ankleL: { x: -8 }, ankleR: { x: 22 }, toeR: { x: -35 },
      shoulderL: { x: 22, z: 6 }, shoulderR: { x: -26, z: 6 }, elbowL: { x: -18 }, elbowR: { x: -34 },
      spine: { y: -6 }, chest: { y: 8 }, hips: { y: 3 },
    }, hands: 'relaxed',
  },
  {
    id: 'run', ja: '走る', en: 'Run',
    joints: {
      spine: { x: 12 }, chest: { x: 6 }, head: { x: -8 },
      hipL: { x: -75, z: 3 }, hipR: { x: 28, z: 3 }, kneeL: { x: 85 }, kneeR: { x: 75 },
      ankleL: { x: 10 }, ankleR: { x: 30 },
      shoulderL: { x: 40, z: 8 }, shoulderR: { x: -55, z: 8 }, elbowL: { x: -85 }, elbowR: { x: -95 },
    }, hands: 'fist',
  },
  {
    id: 'sit', ja: '座る（いす）', en: 'Sit (chair)',
    joints: {
      hip: { x: -90, z: 3 }, knee: { x: 90 }, shoulder: { x: -20, z: 8 }, elbow: { x: -45 }, spine: { x: 2 },
    }, hands: 'relaxed',
  },
  {
    id: 'sitfloor', ja: '座る（床）', en: 'Sit on floor',
    joints: {
      hip: { x: -88, z: 12 }, knee: { x: 8 }, spine: { x: 6 }, head: { x: 4 },
      shoulder: { x: -10, z: 10 }, elbow: { x: -30 },
    }, hands: 'relaxed',
  },
  {
    id: 'kneel', ja: 'ひざ立ち', en: 'Half kneel',
    joints: {
      hipL: { x: -90, z: 3 }, kneeL: { x: 90 }, hipR: { x: 8, z: 3 }, kneeR: { x: 95 }, ankleR: { x: 40 },
      spine: { x: 6 }, shoulder: { x: -15, z: 8 }, elbow: { x: -40 },
    }, hands: 'relaxed',
  },
  {
    id: 'crouch', ja: 'しゃがむ', en: 'Crouch',
    joints: {
      hip: { x: -105, z: 14 }, knee: { x: 128 }, ankle: { x: -20 }, spine: { x: 22 }, head: { x: -12 },
      shoulder: { x: -35, z: 8 }, elbow: { x: -40 },
    }, hands: 'relaxed',
  },
  {
    id: 'hips', ja: '手を腰に', en: 'Hands on hips',
    joints: {
      shoulder: { z: 40, x: 5, y: -75 }, elbow: { x: -105 }, wrist: { z: 10 }, hip: { z: 3 },
    }, hands: 'open',
  },
  {
    id: 'cross', ja: '腕組み', en: 'Arms crossed',
    joints: {
      shoulder: { x: -30, y: -90 }, elbow: { x: -130 }, hip: { z: 3 },
    }, hands: 'relaxed',
  },
  {
    id: 'point', ja: '指さし', en: 'Pointing',
    joints: {
      shoulderL: { x: -85, z: 6 }, elbowL: { x: -6 }, shoulderR: { z: 8 }, elbowR: { x: -15 }, spine: { y: 5 },
      hip: { z: 3 },
    }, handL: 'point', handR: 'relaxed',
  },
  {
    id: 'wave', ja: '手を振る', en: 'Wave',
    joints: {
      shoulderL: { z: 75, y: 90 }, elbowL: { x: -100 }, shoulderR: { z: 8 }, elbowR: { x: -12 }, hip: { z: 3 }, head: { z: -4 },
    }, handL: 'open', handR: 'relaxed',
  },
  {
    id: 'guard', ja: '構え（格闘）', en: 'Fighting stance',
    joints: {
      hips: { y: 25 }, spine: { x: 8, y: -12 }, head: { y: -15 },
      hipL: { x: -28, z: 3 }, hipR: { x: 14, z: 14 }, kneeL: { x: 40 }, kneeR: { x: 38 },
      ankleL: { x: -5 }, ankleR: { x: 8 },
      shoulderL: { x: -40, z: 8 }, elbowL: { x: -115 }, shoulderR: { x: -30, z: 14 }, elbowR: { x: -120 },
    }, hands: 'fist',
  },
  {
    id: 'jump', ja: 'ジャンプ', en: 'Jump',
    joints: {
      hipL: { x: -50, z: 12 }, hipR: { x: -30, z: 12 }, kneeL: { x: 90 }, kneeR: { x: 60 },
      ankleL: { x: 30 }, ankleR: { x: 30 }, spine: { x: 3 },
      shoulder: { x: -150, z: 25 }, elbow: { x: -10 }, head: { x: -12 },
    }, hands: 'open',
  },
  {
    id: 'reach', ja: '手を伸ばす', en: 'Reach up',
    joints: {
      shoulderL: { x: -165, z: 8 }, elbowL: { x: -4 }, shoulderR: { z: 6 }, elbowR: { x: -14 },
      spine: { x: -8, z: 4 }, chest: { x: -8 }, head: { x: -20 },
      hipL: { x: 2 }, ankleL: { x: 30 }, ankleR: { x: 10 },
    }, handL: 'open', handR: 'relaxed',
  },
  {
    id: 'elder', ja: '高齢者の立ち姿', en: 'Elderly stand',
    joints: {
      spine: { x: 16 }, chest: { x: 14 }, neck: { x: 12 }, head: { x: -6 },
      hip: { x: -8, z: 4 }, knee: { x: 14 }, shoulder: { x: 10, z: 6 }, elbow: { x: -28 },
    }, hands: 'relaxed',
  },
  // poses after the photographs in Simblet, The Body and Balance / Poses
  {
    id: 'contra', ja: '片足重心', en: 'Weight on one leg',
    joints: {
      hips: { z: -6 }, spine: { z: 3 }, chest: { z: 7 }, head: { z: -4 },
      hipL: { z: -2 }, hipR: { x: -12, z: 10 }, kneeR: { x: 22 }, ankleR: { x: 12 },
      shoulderL: { z: 6 }, shoulderR: { z: 10, x: 4 }, elbow: { x: -12 },
    }, hands: 'relaxed',
  },
  {
    id: 'hugknees', ja: 'ひざを抱える', en: 'Hug knees',
    joints: {
      hip: { x: -135, z: 6 }, knee: { x: 132 }, ankle: { x: 5 }, spine: { x: 24 }, chest: { x: 16 }, neck: { x: 20 }, head: { x: 24 },
      shoulder: { x: -68, z: -4, y: -35 }, elbow: { x: -95 }, wrist: { x: 10 },
    }, hands: 'relaxed',
  },
  {
    id: 'foldfwd', ja: '前に伏せる', en: 'Fold forward (kneel)',
    joints: {
      hips: { x: 85 }, hip: { x: -130, z: 8 }, knee: { x: 145 }, ankle: { x: 45 }, spine: { x: 20 }, chest: { x: 10 }, head: { x: -5 },
      shoulder: { x: -175, z: 8 }, elbow: { x: -2 },
    }, hands: 'open',
  },
  {
    id: 'prone', ja: 'うつ伏せ（ひじ）', en: 'Lie face down (elbows)',
    joints: {
      hips: { x: 88 }, spine: { x: -18 }, chest: { x: -18 }, neck: { x: -15 }, head: { x: -20 },
      shoulder: { x: -30, z: 12 }, elbow: { x: -95 }, ankle: { x: 40 },
    }, hands: 'relaxed',
  },
  {
    id: 'supine', ja: '仰向け', en: 'Lie on back',
    joints: {
      hips: { x: -88 }, head: { y: 20, x: 4 }, shoulder: { z: 14 }, elbow: { x: -14 },
      hipL: { x: -45, z: 4 }, kneeL: { x: 85 }, ankleL: { x: 10 }, hipR: { z: 6 }, ankleR: { x: 25 },
    }, hands: 'relaxed',
  },
  {
    id: 'armsup', ja: '両手を上げる', en: 'Both arms up',
    joints: {
      shoulder: { x: -170, z: 10 }, elbow: { x: -6 }, chest: { x: -6 }, head: { x: -25 },
      hipR: { x: -40 }, kneeR: { x: 70 }, ankle: { x: 35 },
    }, hands: 'grip',
  },
];

// curl angles per finger [MCP, PIP, DIP] in degrees
export const HAND_POSES = [
  { id: 'open', ja: '開く', en: 'Open', spread: 7, index: [0, 0, 0], middle: [0, 0, 0], ring: [0, 0, 0], pinky: [0, 0, 0], thumb: [0, 0, 0], thumbSpread: 18 },
  { id: 'relaxed', ja: 'ゆるく', en: 'Relaxed', spread: 3, index: [16, 22, 12], middle: [20, 26, 14], ring: [26, 30, 16], pinky: [30, 32, 18], thumb: [-5, 12, 12], thumbSpread: -22, thumbTwist: 0 },
  { id: 'fist', ja: 'こぶし', en: 'Fist', spread: 0, index: [88, 98, 62], middle: [90, 100, 64], ring: [92, 100, 64], pinky: [92, 98, 62], thumb: [-29, 80, 26], thumbSpread: -6, thumbTwist: -30 },
  { id: 'point', ja: '指さし', en: 'Point', spread: 0, index: [4, 2, 2], middle: [90, 100, 64], ring: [92, 100, 64], pinky: [92, 98, 62], thumb: [-4, 34, 74], thumbSpread: -28, thumbTwist: -30 },
  { id: 'peace', ja: 'ピース', en: 'Peace', spread: 14, index: [2, 2, 2], middle: [2, 2, 2], ring: [92, 100, 64], pinky: [92, 98, 62], thumb: [-5, 29, 59], thumbSpread: -45, thumbTwist: -30 },
  { id: 'grip', ja: 'つかむ', en: 'Grip', spread: 0, index: [52, 60, 38], middle: [56, 62, 40], ring: [60, 64, 40], pinky: [64, 66, 40], thumb: [15, 8, 8], thumbSpread: -30, thumbTwist: 16 },
];
