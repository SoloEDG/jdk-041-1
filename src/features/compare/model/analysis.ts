import { drive } from '../../drive/model/step';
import { traction } from '../../surface/model/traction';
import type { Surface, Track } from '../../../shared/race';

export type SurfaceKind = Surface;

export interface SegmentInfo {
  index: number;
  start: number;
  length: number;
  direction: number;
  surface: SurfaceKind;
}

export interface Corner {
  index: number;
  s: number;
  turn: number;
  turnDeg: number;
  directionIn: number;
  directionOut: number;
  inSegment: number;
  outSegment: number;
  inSurface: SurfaceKind;
  outSurface: SurfaceKind;
}

export interface TrackInfo {
  track: Track;
  segments: SegmentInfo[];
  corners: Corner[];
  perimeter: number;
}

export interface SpeedBand {
  low: number;
  high: number;
  lowSurface: SurfaceKind;
  highSurface: SurfaceKind;
}

export interface CornerInfo {
  corner: Corner;
  radiusSafe: number;
  radiusFull: number;
  tangentSafe: number;
  tangentFull: number;
  arcSafe: number;
  arcFull: number;
  speed: SpeedBand;
  /** 入弯侧路面能承受的速度上限（车辆在该速度进入弯时不会因路面骤降被 drive 直接钳速） */
  entryCap: number;
  /** 出弯侧路面能承受的速度上限（出弯可用的最高速度） */
  exitCap: number;
  straddles: boolean;
  floorMs: number;
}

export interface CouplingInfo {
  from: CornerInfo;
  to: CornerInfo;
  gap: number;
  tangentSum: number;
  link: number;
  overlap: number;
  exitHigh: number;
  entryLow: number;
  brakeSurface: SurfaceKind;
  brakeDistance: number;
  brakeFrames: number;
  latestBrakeS: number;
  latestBrakeBefore: number;
  margin: number;
  feasible: boolean;
  merged: boolean;
  safeExit: number;
  excess: number;
}

export interface CornerPair {
  a: CornerInfo;
  b: CornerInfo;
  turnDeltaDeg: number;
  headingDeltaDeg: number;
  positionDelta: number;
}

export interface Alignment {
  pairs: CornerPair[];
  onlyA: CornerInfo[];
  onlyB: CornerInfo[];
}

export interface SectorInfo {
  from: CornerInfo;
  to: CornerInfo;
  length: number;
  surfaces: SurfaceKind[];
  /** 段末弯可保持的入弯速度区间 */
  entrySpeed: SpeedBand;
  /** 段末弯最晚制动点：在该弯安全切线起点之前多少像素（大于段长说明要提前到上一段） */
  latestBrakeBefore: number;
  latestBrakeS: number;
  brakeDistance: number;
  brakeSurface: SurfaceKind;
  brakeFeasible: boolean;
  merged: boolean;
  floorMs: number;
  safeMs: number;
  attackMs: number;
}

export interface LapSample { s: number; speed: number; surface: SurfaceKind; target: number; braking: boolean }

export interface LapCornerStat {
  corner: CornerInfo;
  timeMs: number;
  entrySpeed: number;
  exitSpeed: number;
  minSpeed: number;
  latestBrakeS: number | null;
  brakeDistance: number;
  overCap: boolean;
}

export interface LapRun {
  mode: 'safe' | 'attack';
  frames: number;
  timeMs: number;
  trace: LapSample[];
  corners: LapCornerStat[];
  overCap: number[];
  maxSpeed: number;
}

export interface RouteAnalysis {
  info: TrackInfo;
  corners: CornerInfo[];
  couplings: CouplingInfo[];
  sectors: SectorInfo[];
  gravelShare: number;
  totalTurnAbsDeg: number;
  tightestRadius: number;
  difficulty: number;
  difficultyParts: { turns: number; surface: number; braking: number; chaining: number };
  attackLap: LapRun;
  safeLap: LapRun;
  timeBand: { lowMs: number; highMs: number };
}

export interface BoundaryCheck {
  corner: CornerInfo;
  /** 较滑一侧（碎石），作为“湿面”下界 */
  wet: SurfaceKind;
  /** 较干一侧（柏油），作为“湿面”上界 */
  dry: SurfaceKind;
  direction: 'dry→wet' | 'wet→dry';
  /** 同一几何半径下两侧的速度上限 */
  capWet: number;
  capDry: number;
  /** drive() 跨入较慢路面时会把速度直接钳到该面上限，因此实际生效的过弯速度是两侧较小值 */
  effective: number;
  /** 被钳掉的落差；为 0 表示边界方向对速度没有额外惩罚 */
  clampDelta: number;
  /** 出弯后在较干一侧能恢复速度的空间：needed 为达到该半径柏油上限的加速距离 */
  recoveryNeeded: number;
  recoveryAvailable: number;
  recoveryMargin: number;
  recoveryFrames: number;
  recoveryFeasible: boolean | null;
  nextCorner: CornerInfo | null;
  note: string;
}

export interface ProbeCorner { radius: number; arc: number; surface: SurfaceKind }
export interface ProbeLeg { label: string; corners: [ProbeCorner, ProbeCorner] }
export interface ProbeSample { f: number; s: number; speed: number; braking: boolean }

export interface ProbeRun {
  label: string;
  frames: number;
  timeMs: number;
  trace: ProbeSample[];
  firstExitSpeed: number;
  secondEntrySpeed: number;
  secondCap: number;
  overshoot: number;
  feasible: boolean;
}

export interface ProbeResult {
  wide: ProbeCorner;
  tight: ProbeCorner;
  link: number;
  capWide: number;
  capTight: number;
  isolatedFrames: number;
  isolatedMs: number;
  brakeDistance: number;
  brakeFrames: number;
  safeExit: number;
  fast: ProbeRun;
  reverse: ProbeRun;
  capped: ProbeRun;
  note: string;
}

export const FRAME_MS = 1000 / 60;
export const SAFE_MARGIN = 6;
export const OVERSHOOT_TOLERANCE = 0.15;
const EPS = 1e-9;
const TAU = Math.PI * 2;
const RANK: Record<SurfaceKind, number> = { grass: 0, gravel: 1, tarmac: 2 };

export const normalize = (a: number) => {
  const t = (a + Math.PI) % TAU;
  return (t < 0 ? t + TAU : t) - Math.PI;
};
export const wrapS = (s: number, total: number) => ((s % total) + total) % total;
export const bestSurface = (a: SurfaceKind, b: SurfaceKind) => (RANK[a] >= RANK[b] ? a : b);
export const worstSurface = (a: SurfaceKind, b: SurfaceKind) => (RANK[a] <= RANK[b] ? a : b);

export function measureTrack(track: Track): TrackInfo {
  const segments: SegmentInfo[] = [];
  let start = 0;
  for (let i = 0; i < track.marks.length; i += 1) {
    const a = track.marks[i];
    const b = track.marks[(i + 1) % track.marks.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    segments.push({
      index: i, start, length,
      direction: Math.atan2(b.y - a.y, b.x - a.x),
      surface: track.gravel.includes(i) ? 'gravel' : 'tarmac',
    });
    start += length;
  }
  const corners: Corner[] = track.marks.map((_, j) => {
    const inSegment = (j - 1 + track.marks.length) % track.marks.length;
    const turn = normalize(segments[j].direction - segments[inSegment].direction);
    return {
      index: j,
      s: segments[j].start,
      turn,
      turnDeg: turn * 180 / Math.PI,
      directionIn: segments[inSegment].direction,
      directionOut: segments[j].direction,
      inSegment, outSegment: j,
      inSurface: segments[inSegment].surface,
      outSurface: segments[j].surface,
    };
  });
  return { track, segments, corners, perimeter: start };
}

export function surfaceAtS(info: TrackInfo, s: number): SurfaceKind {
  const x = wrapS(s, info.perimeter);
  for (const segment of info.segments) {
    if (x >= segment.start - EPS && x < segment.start + segment.length - EPS) return segment.surface;
  }
  return info.segments[info.segments.length - 1].surface;
}

export function radiusLimit(halfWidth: number, turnAbs: number): number {
  const half = Math.sin(turnAbs / 2);
  return half >= 1 - EPS ? Number.POSITIVE_INFINITY : halfWidth / (1 - half);
}

/**
 * 车辆在抓地 grip 下保持稳态所需的最小转弯半径 R = v / ((0.012 + 0.011v)·grip)：
 * 每帧最多转 (0.012+0.011v)·grip 弧度，半径 v/ω 就是能画出的最紧圆弧。
 * 反解得速度上限 v ≤ 0.012·grip·R / (1 − 0.011·grip·R)。
 */
export function speedForRadius(radius: number, surface: SurfaceKind): number {
  const { grip, limit } = traction[surface];
  const denom = 1 - 0.011 * grip * radius;
  if (!Number.isFinite(radius) || denom <= EPS) return limit;
  return Math.min(limit, (0.012 * grip * radius) / denom);
}

/** 速度 v、抓地 grip 下能画出的最紧半径（speedForRadius 的反函数）。 */
export function radiusForSpeed(speed: number, surface: SurfaceKind): number {
  const { grip } = traction[surface];
  const omega = (0.012 + 0.011 * speed) * grip;
  return omega > EPS ? speed / omega : 0;
}

/**
 * 弯道几何：把路线当作与两条直道相切的圆弧。
 *   radiusLimit = 走廊允许的最大半径（外侧入、内侧贴弯心、外侧出的三点线）。
 *   radiusForSpeed(v) = 该速度下车辆能画出的最紧半径，也就是实际会用的半径（路径最短）。
 * 实际半径取两者较小值：限速时用走廊上限，未限速时用最紧弧。
 */
export function cornerInfo(track: Track, corner: Corner, margin = SAFE_MARGIN): CornerInfo {
  const turnAbs = Math.abs(corner.turn);
  const radiusSafe = radiusLimit(Math.max(1, track.width - margin), turnAbs);
  const radiusFull = radiusLimit(track.width, turnAbs);
  const lowSurface = worstSurface(corner.inSurface, corner.outSurface);
  const highSurface = bestSurface(corner.inSurface, corner.outSurface);
  const speed: SpeedBand = {
    low: Math.min(speedForRadius(radiusSafe, lowSurface), traction[lowSurface].limit),
    high: Math.min(speedForRadius(radiusFull, highSurface), traction[highSurface].limit),
    lowSurface, highSurface,
  };
  // 下界速度用最紧弧，arc/tangent 因此是“最晚开始转向”的位置
  const radiusLow = Math.min(radiusSafe, radiusForSpeed(speed.low, lowSurface));
  const radiusHigh = Math.min(radiusFull, radiusForSpeed(speed.high, highSurface));
  const entryCap = Math.min(speedForRadius(radiusSafe, corner.inSurface), traction[corner.inSurface].limit);
  const exitCap = Math.min(speedForRadius(radiusSafe, corner.outSurface), traction[corner.outSurface].limit);
  return {
    corner,
    radiusSafe, radiusFull,
    tangentSafe: radiusLow * Math.tan(turnAbs / 2),
    tangentFull: radiusHigh * Math.tan(turnAbs / 2),
    arcSafe: radiusLow * turnAbs,
    arcFull: radiusHigh * turnAbs,
    speed,
    entryCap,
    exitCap,
    straddles: corner.inSurface !== corner.outSurface,
    floorMs: (radiusHigh * turnAbs / speed.high) * FRAME_MS,
  };
}

export function brakeDistance(surface: SurfaceKind, from: number, to: number): { distance: number; frames: number } {
  const limit = traction[surface].limit;
  let speed = Math.min(from, limit);
  const target = Math.min(to, limit);
  let distance = 0;
  let frames = 0;
  while (speed > target + 1e-7 && frames < 4000) {
    speed = drive({ x: 0, y: 0, angle: 0, speed }, { throttle: false, brake: true, left: false, right: false }, surface, 1).speed;
    distance += speed;
    frames += 1;
  }
  return { distance, frames };
}

/** 在 distance 像素内全刹，末端速度能够降到 target 的最大初速度（逐帧模拟，口径与 drive 完全一致）。 */
export function maxExitSpeed(surface: SurfaceKind, target: number, distance: number): number {
  if (!(distance > 0)) return Math.min(target, traction[surface].limit);
  const ceiling = traction[surface].limit;
  const endSpeed = (v: number) => {
    let speed = v;
    let traveled = 0;
    let guard = 0;
    while (traveled < distance - 1e-9 && guard < 4000) {
      speed = drive({ x: 0, y: 0, angle: 0, speed }, { throttle: false, brake: true, left: false, right: false }, surface, 1).speed;
      traveled += speed;
      guard += 1;
    }
    return speed;
  };
  if (endSpeed(ceiling) <= target + 1e-9) return ceiling;
  let lo = target;
  let hi = ceiling;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (endSpeed(mid) <= target) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function forwardGap(info: TrackInfo, fromS: number, toS: number): number {
  return wrapS(toS - fromS, info.perimeter) || info.perimeter;
}

/**
 * 相邻两弯的耦合：前一弯按上限出弯后，在连接段内能否降到后一弯的下界入弯速度。
 */
export function coupling(info: TrackInfo, from: CornerInfo, to: CornerInfo): CouplingInfo {
  const gap = forwardGap(info, from.corner.s, to.corner.s);
  const tangentSum = from.tangentSafe + to.tangentSafe;
  const link = gap - tangentSum;
  const brakeSurface = worstSurface(
    surfaceAtS(info, from.corner.s + from.tangentSafe),
    surfaceAtS(info, to.corner.s - to.tangentSafe),
  );
  // drive() 跨入更慢路面时会把速度直接钳到该面上限；因此真正需要主动处理的是
  // 前弯出弯侧上限 → 后弯入弯侧上限 的落差。
  const exitHigh = from.exitCap;
  const entryLow = to.entryCap;
  const brake = exitHigh > entryLow ? brakeDistance(brakeSurface, exitHigh, entryLow) : { distance: 0, frames: 0 };
  const room = Math.max(0, link);
  const safeExit = maxExitSpeed(brakeSurface, entryLow, room);
  const excess = Math.max(0, exitHigh - safeExit);
  return {
    from, to, gap, tangentSum, link,
    overlap: Math.max(0, -link),
    exitHigh, entryLow, brakeSurface,
    brakeDistance: brake.distance,
    brakeFrames: brake.frames,
    latestBrakeS: to.corner.s - to.tangentSafe - brake.distance,
    latestBrakeBefore: to.tangentSafe + brake.distance,
    margin: room - brake.distance,
    feasible: link > 0 && brake.distance <= room + 1e-6,
    merged: link < 0,
    safeExit,
    excess,
  };
}

export function alignRoutes(a: RouteAnalysis, b: RouteAnalysis): Alignment {
  const candidates: { a: CornerInfo; b: CornerInfo; cost: number; turn: number; heading: number; pos: number }[] = [];
  for (const x of a.corners) {
    for (const y of b.corners) {
      if (Math.sign(x.corner.turn) !== Math.sign(y.corner.turn)) continue;
      const turn = Math.abs(x.corner.turn - y.corner.turn) * 180 / Math.PI;
      if (turn > 22) continue;
      const heading = Math.abs(normalize(x.corner.directionOut - y.corner.directionOut)) * 180 / Math.PI;
      if (heading > 22) continue;
      const pos = Math.abs(x.corner.s / a.info.perimeter - y.corner.s / b.info.perimeter);
      if (pos > 0.15) continue;
      candidates.push({ a: x, b: y, cost: turn * 2 + heading + pos * 160, turn, heading, pos });
    }
  }
  candidates.sort((p, q) => p.cost - q.cost);
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const pairs: CornerPair[] = [];
  for (const c of candidates) {
    if (usedA.has(c.a.corner.index) || usedB.has(c.b.corner.index)) continue;
    usedA.add(c.a.corner.index);
    usedB.add(c.b.corner.index);
    pairs.push({ a: c.a, b: c.b, turnDeltaDeg: c.turn, headingDeltaDeg: c.heading, positionDelta: c.pos });
  }
  pairs.sort((x, y) => x.a.corner.s - y.a.corner.s);
  return { pairs, onlyA: a.corners.filter((c) => !usedA.has(c.corner.index)), onlyB: b.corners.filter((c) => !usedB.has(c.corner.index)) };
}

interface Zone { start: number; end: number; speed: number; corner: CornerInfo; mode: 'safe' | 'attack' }

function zonesFor(info: TrackInfo, corners: CornerInfo[], mode: 'safe' | 'attack'): Zone[] {
  const base = corners.map((ci) => {
    // 直线车无法精确锁速，目标收紧一点，避免每帧 ±(0.11 / 0.22·grip) 的抖动越过弯道极限
    const raw = mode === 'safe' ? ci.speed.low : ci.speed.high;
    const speed = mode === 'safe' ? Math.max(0.05, raw - 0.14) : raw;
    const entrySite = surfaceAtS(info, ci.corner.s - ci.tangentSafe * 0.5);
    const brake = brakeDistance(entrySite, Math.max(traction[entrySite].limit, speed), speed).distance;
    const half = Math.max(ci.tangentSafe, ci.arcSafe / 2);
    return { start: ci.corner.s - half - brake, end: ci.corner.s + half, speed, corner: ci, mode };
  });
  const P = info.perimeter;
  const out: Zone[] = [];
  for (const z of base) for (const shift of [-P, 0, P]) out.push({ ...z, start: z.start + shift, end: z.end + shift });
  return out;
}

function targetAt(info: TrackInfo, zones: Zone[], s: number): { target: number; zone?: Zone } {
  let target = traction[surfaceAtS(info, s)].limit;
  let zone: Zone | undefined;
  for (const z of zones) {
    if (s >= z.start - EPS && s <= z.end + EPS && z.speed < target) { target = z.speed; zone = z; }
  }
  return { target, zone };
}

export function simulateLap(info: TrackInfo, corners: CornerInfo[], mode: 'safe' | 'attack'): LapRun {
  const zones = zonesFor(info, corners, mode);
  const P = info.perimeter;
  const samples: { s: number; t: number; speed: number; surface: SurfaceKind; target: number; braking: boolean }[] = [];
  const brakeRuns: { startS: number; startT: number }[] = [];
  let s = 0;
  let speed = 0;
  let frames = 0;
  let maxSpeed = 0;
  let openRun: { startS: number; startT: number } | null = null;

  while (s < P - 1e-6 && frames < 30000) {
    const surface = surfaceAtS(info, s);
    const { target } = targetAt(info, zones, s);
    const braking = speed > target + 1e-9;
    const throttle = speed < target - 1e-9;
    if (braking) {
      if (!openRun) openRun = { startS: s, startT: frames * FRAME_MS };
    } else if (openRun) {
      brakeRuns.push(openRun);
      openRun = null;
    }
    maxSpeed = Math.max(maxSpeed, speed);
    samples.push({ s, t: frames * FRAME_MS, speed, surface, target, braking });
    speed = drive({ x: 0, y: 0, angle: 0, speed }, { throttle, brake: braking, left: false, right: false }, surface, 1).speed;
    s += speed;
    frames += 1;
  }
  samples.push({ s, t: frames * FRAME_MS, speed, surface: surfaceAtS(info, s), target: 0, braking: false });
  if (openRun) brakeRuns.push(openRun);

  const trace: LapSample[] = [];
  for (let i = 0; i < samples.length; i += 2) {
    trace.push({ s: samples[i].s, speed: samples[i].speed, surface: samples[i].surface, target: samples[i].target, braking: samples[i].braking });
  }

  const overCap: number[] = [];
  const stats: LapCornerStat[] = corners.map((ci) => {
    const half = Math.max(ci.tangentSafe, ci.arcSafe / 2);
    const capSpeed = ci.speed.low;
    // 本圈从 s=0 单调递增到 P，直接比较未回绕的弧长即可
    const window = samples.filter((sample) => sample.s >= ci.corner.s - 1e-9 && sample.s - ci.corner.s < half);
    const after = samples.find((sample) => sample.s >= ci.corner.s + half * 0.2) ?? samples[samples.length - 1];
    const before = samples.find((sample) => sample.s >= ci.corner.s + half * 1.6) ?? samples[samples.length - 1];
    // 速度在 [v−0.22·grip, v+0.11] 内无法精确锁定；安全目标取带余量的上限
    const over = window.some((sample) => sample.speed > capSpeed + 0.12);
    if (over && mode === 'safe') overCap.push(ci.corner.index);
    const relevant = brakeRuns.filter((run) => run.startS < ci.corner.s && run.startS > ci.corner.s - Math.max(ci.tangentSafe, ci.arcSafe) * 2.2);
    const lastRun = relevant.length ? relevant[relevant.length - 1] : null;
    return {
      corner: ci,
      timeMs: after.t,
      entrySpeed: after.speed,
      exitSpeed: before.speed,
      minSpeed: window.length ? Math.min(...window.map((w) => w.speed)) : after.speed,
      latestBrakeS: lastRun ? lastRun.startS : null,
      brakeDistance: lastRun ? Math.max(0, ci.corner.s - lastRun.startS) : 0,
      overCap: over,
    };
  });

  return { mode, frames, timeMs: frames * FRAME_MS, trace, corners: stats, overCap, maxSpeed };
}

export function buildSectors(info: TrackInfo, corners: CornerInfo[], attack: LapRun, safe: LapRun): SectorInfo[] {
  const timeOf = (lap: LapRun, index: number, asEnd: boolean) => {
    if (asEnd && index === 0) return lap.timeMs;
    return lap.corners.find((c) => c.corner.corner.index === index)?.timeMs ?? lap.timeMs;
  };
  return corners.map((from, i) => {
    const to = corners[(i + 1) % corners.length];
    const length = forwardGap(info, from.corner.s, to.corner.s);
    const surfaces: SurfaceKind[] = [];
    for (let d = 0; d < length; d += 0.5) {
      const surface = surfaceAtS(info, from.corner.s + d);
      if (!surfaces.includes(surface)) surfaces.push(surface);
    }
    const span = (lap: LapRun) => {
      const start = timeOf(lap, from.corner.index, false);
      const end = timeOf(lap, to.corner.index, true);
      return Math.max(0, end - start);
    };
    const bridgeSurface = surfaces.reduce(worstSurface, 'tarmac');
    const straight = Math.max(0, length - from.tangentFull - to.tangentFull);
    const floor = (from.arcFull / from.speed.high) * FRAME_MS + (straight / traction[bridgeSurface].limit) * FRAME_MS;
    const pair = coupling(info, from, to);
    return {
      from, to, length, surfaces,
      entrySpeed: to.speed,
      latestBrakeBefore: pair.latestBrakeBefore,
      latestBrakeS: pair.latestBrakeS,
      brakeDistance: pair.brakeDistance,
      brakeSurface: pair.brakeSurface,
      brakeFeasible: pair.feasible,
      merged: pair.merged,
      floorMs: floor,
      safeMs: span(safe),
      attackMs: span(attack),
    };
  });
}

export function analyseRoute(track: Track): RouteAnalysis {
  const info = measureTrack(track);
  const corners = info.corners.map((c) => cornerInfo(track, c));
  const couplings = corners.map((c, i) => coupling(info, c, corners[(i + 1) % corners.length]));
  const attackLap = simulateLap(info, corners, 'attack');
  const safeLap = simulateLap(info, corners, 'safe');
  const sectors = buildSectors(info, corners, attackLap, safeLap);
  let gravelLength = 0;
  for (const segment of info.segments) if (segment.surface === 'gravel') gravelLength += segment.length;
  const gravelShare = gravelLength / info.perimeter;
  const totalTurnAbsDeg = corners.reduce((sum, c) => sum + Math.abs(c.corner.turnDeg), 0);
  const tightestRadius = Math.min(...corners.map((c) => c.radiusSafe));
  const broken = couplings.filter((c) => c.merged).length;
  const blocked = couplings.filter((c) => !c.merged && c.excess > 0).length;
  const straddles = corners.filter((c) => c.straddles).length;
  // 四个分项相加即为总分，便于核对口径；每项都只由公开参数推出
  const parts = {
    turns: Math.round(Math.min(24, totalTurnAbsDeg / 20)),
    surface: Math.round(gravelShare * 40 + straddles * 1.5),
    braking: Math.round(couplings.reduce((sum, c) => sum + Math.min(4, c.excess / 1.5), 0) * 2),
    chaining: Math.round(broken * 4 + blocked * 2),
  };
  const difficultyParts = parts;
  const difficulty = Math.min(100, parts.turns + parts.surface + parts.braking + parts.chaining);
  return {
    info, corners, couplings, sectors, gravelShare, totalTurnAbsDeg, tightestRadius,
    difficulty, difficultyParts,
    attackLap, safeLap,
    timeBand: { lowMs: sectors.reduce((sum, s) => sum + s.floorMs, 0), highMs: safeLap.timeMs },
  };
}

/**
 * 柏油/碎石边界检查。关键事实：drive() 每帧按当前位置的路面计算，并把速度钳到该面上限，
 * 所以跨入更慢路面不会产生“必须提前制动”的要求——速度是被直接钳掉的。
 * 因此这里报告：两侧上限、实际生效速度（较小值）、被钳掉的落差，
 * 以及“湿滑入弯后恢复柏油”这一组合真正能拿到的东西——出弯后兑现柏油加速还需要多少距离。
 * 游戏没有独立湿滑抓地参数，湿面按碎石 0.68 取下界、柏油 1.00 取上界，未给的系数不插值。
 */
export function boundaryChecks(analysis: RouteAnalysis): BoundaryCheck[] {
  const out: BoundaryCheck[] = [];
  const corners = analysis.corners;
  for (let i = 0; i < corners.length; i += 1) {
    const ci = corners[i];
    if (!ci.straddles) continue;
    const wet: SurfaceKind = 'gravel';
    const dry: SurfaceKind = 'tarmac';
    const direction: BoundaryCheck['direction'] = ci.corner.inSurface === 'gravel' ? 'wet→dry' : 'dry→wet';
    const capWet = speedForRadius(ci.radiusSafe, wet);
    const capDry = speedForRadius(ci.radiusSafe, dry);
    const effective = Math.min(capWet, capDry);
    const clampDelta = Math.max(0, Math.max(capWet, capDry) - effective);
    const next = analysis.couplings[i];

    let recoveryNeeded = 0;
    let recoveryFrames = 0;
    let speed = effective;
    if (direction === 'wet→dry') {
      let distance = 0;
      while (speed < capDry - 1e-4 && recoveryFrames < 4000) {
        speed = drive({ x: 0, y: 0, angle: 0, speed }, { throttle: true, brake: false, left: false, right: false }, dry, 1).speed;
        distance += speed;
        recoveryFrames += 1;
      }
      recoveryNeeded = distance;
    }
    const recoveryAvailable = Math.max(0, next.link);
    const recoveryFeasible = direction !== 'wet→dry' || next.link <= 0
      ? null
      : recoveryNeeded <= recoveryAvailable + 1e-6;
    out.push({
      corner: ci,
      wet, dry, direction,
      capWet, capDry,
      effective,
      clampDelta,
      recoveryNeeded,
      recoveryAvailable,
      recoveryMargin: recoveryAvailable - recoveryNeeded,
      recoveryFrames,
      recoveryFeasible,
      nextCorner: next.to,
      note: direction === 'dry→wet'
        ? '入弯在柏油、出弯在碎石：跨过边界时 drive() 直接把速度钳到碎石上限，不需要也不能在柏油段多带速度。两侧上限之差就是湿滑带来的落差。'
        : '入弯在碎石、出弯恢复柏油：过弯速度受碎石上限限制，出弯后可按柏油抓地加速；这里给出兑现这段加速所需的距离。',
    });
  }
  return out;
}

export interface SharedBoundary {
  pair: CornerPair;
  a: BoundaryCheck | null;
  b: BoundaryCheck | null;
  sameDirection: boolean;
  /** 湿面（碎石）速度上限之差，B − A，单位 px/帧 */
  capDelta: number | null;
  note: string;
}

/**
 * 核对两条路线在“公共弯道”上的共享边界：对齐后的同一弯，各自是否跨越柏油/碎石、方向是否一致、
 * 湿面与干面的速度上限差多少。只有至少一侧跨边界时才列出。
 */
export function sharedBoundaries(a: RouteAnalysis, b: RouteAnalysis): SharedBoundary[] {
  const alignment = alignRoutes(a, b);
  const checksA = boundaryChecks(a);
  const checksB = boundaryChecks(b);
  const out: SharedBoundary[] = [];
  for (const pair of alignment.pairs) {
    const ca = checksA.find((c) => c.corner.corner.index === pair.a.corner.index) ?? null;
    const cb = checksB.find((c) => c.corner.corner.index === pair.b.corner.index) ?? null;
    if (!ca && !cb) continue;
    const sameDirection = !!ca && !!cb && ca.direction === cb.direction;
    const capDelta = ca && cb ? cb.capWet - ca.capWet : null;
    out.push({
      pair, a: ca, b: cb, sameDirection, capDelta,
      note: !ca || !cb
        ? '只有一侧跨边界，另一侧同弯落在单一路面内'
        : sameDirection
          ? '两侧边界方向一致，可共用同一套湿/干速度上下界'
          : '两侧边界方向相反：一侧出弯才湿滑、另一侧入弯即湿滑，不能共用同一条落速曲线',
    });
  }
  return out;
}

export interface WetDryShare {
  left: BoundaryCheck | null;
  right: BoundaryCheck | null;
  turnDeltaDeg: number | null;
  sharedVerdict: 'both-fit' | 'one-short' | 'both-short' | 'left-only' | 'right-only';
}

/**
 * “湿滑入弯、随后恢复柏油”（wet→dry）这一组合在两条路线上的对照：
 * 各自取所有 wet→dry 的边界弯，按转向角差 ≤26° 贪心配对，比较出弯后兑现柏油加速所需距离
 * 与到下一弯的连接段是否够用。配对不上的一侧保留单侧结论。
 */
export function wetDryShares(a: RouteAnalysis, b: RouteAnalysis): WetDryShare[] {
  const left = boundaryChecks(a).filter((c) => c.direction === 'wet→dry');
  const right = boundaryChecks(b).filter((c) => c.direction === 'wet→dry');
  const candidates: { l: BoundaryCheck; r: BoundaryCheck; delta: number }[] = [];
  for (const ca of left) {
    for (const cb of right) {
      const delta = Math.abs(ca.corner.corner.turnDeg - cb.corner.corner.turnDeg);
      if (delta <= 26) candidates.push({ l: ca, r: cb, delta });
    }
  }
  candidates.sort((x, y) => x.delta - y.delta);
  const usedL = new Set<number>();
  const usedR = new Set<number>();
  const out: WetDryShare[] = [];
  for (const c of candidates) {
    if (usedL.has(c.l.corner.corner.index) || usedR.has(c.r.corner.corner.index)) continue;
    usedL.add(c.l.corner.corner.index);
    usedR.add(c.r.corner.corner.index);
    const fitsL = c.l.recoveryFeasible === true;
    const fitsR = c.r.recoveryFeasible === true;
    out.push({
      left: c.l, right: c.r, turnDeltaDeg: c.delta,
      sharedVerdict: fitsL && fitsR ? 'both-fit' : fitsL || fitsR ? 'one-short' : 'both-short',
    });
  }
  for (const ca of left) if (!usedL.has(ca.corner.corner.index)) out.push({ left: ca, right: null, turnDeltaDeg: null, sharedVerdict: 'left-only' });
  for (const cb of right) if (!usedR.has(cb.corner.corner.index)) out.push({ left: null, right: cb, turnDeltaDeg: null, sharedVerdict: 'right-only' });
  return out;
}

function probeRoute(leg: ProbeLeg, link: number, firstExitHold: number, label: string): ProbeRun {
  const trace: ProbeSample[] = [];
  const [first, second] = leg.corners;
  const capFirst = speedForRadius(first.radius, first.surface);
  const capSecond = speedForRadius(second.radius, second.surface);
  const firstEnd = first.arc;
  const secondStart = firstEnd + link;
  const secondEnd = secondStart + second.arc;
  let s = 0;
  // 入第一弯时已处于该弯上限速度（假设前一段直道给足加速距离）
  let speed = firstExitHold < capFirst ? Math.min(capFirst, firstExitHold + 0.35) : capFirst;
  let frames = 0;
  let firstExitSpeed = 0;
  let secondEntrySpeed = 0;
  let overshoot = 0;

  while (frames < 8000 && s < secondEnd - 1e-6) {
    let target: number;
    if (s < firstEnd - 1e-9) {
      // 宽弯内把目标速度直接设成计划的出口速度：入弯时超出的部分在弯内就开始消化
      target = firstExitHold;
    } else if (s < secondStart) {
      target = capSecond;
    } else {
      target = capSecond;
      if (secondEntrySpeed === 0) secondEntrySpeed = speed;
    }
    const braking = speed > target + 1e-6;
    const nextSpeed = drive({ x: 0, y: 0, angle: 0, speed }, { throttle: !braking, brake: braking, left: false, right: false }, second.surface, 1).speed;
    const crossedExit = s < firstEnd - 1e-9 && s + nextSpeed >= firstEnd;
    if (crossedExit) firstExitSpeed = speed;
    speed = nextSpeed;
    s += speed;
    frames += 1;
    if (secondEntrySpeed === 0 && s >= secondStart) secondEntrySpeed = speed;
    if (s > secondStart) overshoot = Math.max(overshoot, speed - capSecond);
    if (frames % 2 === 0) trace.push({ f: frames, s, speed, braking });
  }
  return {
    label, frames, timeMs: frames * FRAME_MS, trace,
    firstExitSpeed,
    secondEntrySpeed: secondEntrySpeed || speed,
    secondCap: capSecond,
    overshoot: Math.max(0, overshoot),
    feasible: overshoot <= OVERSHOOT_TOLERANCE,
  };
}

/**
 * 两个等弧长的连续弯：宽弯 R=74（上限 4.77）与窄弯 R=34（上限 0.65）。
 * 各自按上限跑的孤立最短时间对两种排序完全相同：
 * 36/4.77 + 36/0.65 ≈ 62.9 帧 ≈ 1.05 s。差别只在顺序带来的出弯/入弯速度能否衔接。
 */
export function equalCornerProbe(link = 26): ProbeResult {
  const wide: ProbeCorner = { radius: 74, arc: 36, surface: 'tarmac' };
  const tight: ProbeCorner = { radius: 34, arc: 36, surface: 'tarmac' };
  const capWide = speedForRadius(wide.radius, 'tarmac');
  const capTight = speedForRadius(tight.radius, 'tarmac');
  const brake = brakeDistance('tarmac', capWide, capTight);
  const safeExit = maxExitSpeed('tarmac', capTight, link);
  const legFast: ProbeLeg = { label: 'A 宽→窄：宽弯保持上限出弯', corners: [wide, tight] };
  const legReverse: ProbeLeg = { label: 'B 窄→宽：宽弯在后', corners: [tight, wide] };
  const fast = probeRoute(legFast, link, capWide, legFast.label);
  const reverse = probeRoute(legReverse, link, capTight, legReverse.label);
  const capped = probeRoute(legFast, link, Math.min(capWide, safeExit), 'A′ 宽→窄：出弯压到安全值');
  const isolatedFrames = wide.arc / capWide + tight.arc / capTight;
  return {
    wide, tight, link, capWide, capTight,
    isolatedFrames,
    isolatedMs: isolatedFrames * FRAME_MS,
    brakeDistance: brake.distance,
    brakeFrames: brake.frames,
    safeExit,
    fast, reverse, capped,
    note: `两段弧长相同，孤立最优时间对两种排序都是 36/v宽 + 36/v窄 ≈ ${(isolatedFrames * FRAME_MS / 1000).toFixed(2)} s，所以“单看最短圈速”无法区分。宽弯在前时合法出口速度是 ${(capWide * 26).toFixed(0)} km/h，而窄弯入口上限只有 ${(capTight * 26).toFixed(0)} km/h；${link} px 连接段内全刹只能从 ${(capWide * 26).toFixed(0)} 降到 ${(maxExitSpeed('tarmac', capTight, link) * 26).toFixed(0)} km/h 附近。必须提前把宽弯出口压到 ${(safeExit * 26).toFixed(0)} km/h 以下，否则窄弯入口超速。`,
  };
}

export function formatMs(ms: number | null, digits = 2): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  const minutes = Math.floor(ms / 60000);
  const seconds = (ms % 60000) / 1000;
  return `${minutes}:${seconds.toFixed(digits).padStart(digits + 3, '0')}`;
}

export function pct(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}
