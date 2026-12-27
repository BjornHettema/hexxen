import * as THREE from 'three';
import type { DiePose, ThrowFrame } from '@hexxen/room';

export const FRAME_INTERVAL_MS = 52;
export const PLAYOUT_DELAY_MS = 65;
export const CATCHUP_BUFFER_MS = 160;
export const CATCHUP_RATE = 1.35;

export interface DecodedPose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
}

export interface SampledStream {
  playerId: string;
  throwId: number;
  seq: number;
  dice: [DecodedPose | null, DecodedPose | null];
  ended: boolean;
  finished: boolean;
}

export interface StreamPeek {
  playerId: string;
  throwId: number;
  seq: number;
  ended: boolean;
  finished: boolean;
  bufferMs: number;
}

interface BufferedFrame {
  at: number;
  dice: [DecodedPose | null, DecodedPose | null];
  end: boolean;
}

interface ActiveStream {
  playerId: string;
  throwId: number;
  seq: number;
  frames: BufferedFrame[];
  head: number;
  basePoses: [DecodedPose | null, DecodedPose | null];
  playhead: number;
  latestAt: number;
  waitedMs: number;
  primed: boolean;
  catchingUp: boolean;
  ended: boolean;
}

function clampInt(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return v === Infinity ? max : v === -Infinity ? min : 0;
  const n = Math.round(v);
  return n < min ? min : n > max ? max : n;
}

function clonePose(src: DecodedPose): DecodedPose {
  return { p: src.p.clone(), q: src.q.clone() };
}

export function encodePose(
  pos: { x: number; y: number; z: number },
  quat: { x: number; y: number; z: number; w: number },
): DiePose {
  return [
    clampInt(pos.x * 1000, -100000, 100000),
    clampInt(pos.y * 1000, -100000, 100000),
    clampInt(pos.z * 1000, -100000, 100000),
    clampInt(quat.x * 1000, -1000, 1000),
    clampInt(quat.y * 1000, -1000, 1000),
    clampInt(quat.z * 1000, -1000, 1000),
    clampInt(quat.w * 1000, -1000, 1000),
  ];
}

export function decodePose(pose: DiePose, out?: DecodedPose): DecodedPose {
  const target: DecodedPose = out ?? { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  target.p.set(pose[0] / 1000, pose[1] / 1000, pose[2] / 1000);
  target.q.set(pose[3] / 1000, pose[4] / 1000, pose[5] / 1000, pose[6] / 1000);
  if (target.q.lengthSq() > 1e-8) target.q.normalize();
  else target.q.set(0, 0, 0, 1);
  return target;
}

export class StreamPlayer {
  private expectedPlayerId: string | null | undefined = undefined;
  private active: ActiveStream | null = null;
  private nextSeq = 0;
  private outPoses: [DecodedPose, DecodedPose] = [
    { p: new THREE.Vector3(), q: new THREE.Quaternion() },
    { p: new THREE.Vector3(), q: new THREE.Quaternion() },
  ];
  private tanA = new THREE.Vector3();
  private tanB = new THREE.Vector3();

  setPlayer(playerId: string | null): void {
    this.expectedPlayerId = playerId;
    if (this.active && this.active.playerId !== playerId) {
      this.active = null;
    }
  }

  syncPlayer(playerId: string): void {
    if (this.expectedPlayerId !== playerId) this.setPlayer(playerId);
  }

  clear(): void {
    this.active = null;
  }

  push(playerId: string, frame: ThrowFrame, expectedPlayerId?: string | null): boolean {
    const expected = expectedPlayerId !== undefined ? expectedPlayerId : this.expectedPlayerId;
    if (expected === null || (expected !== undefined && playerId !== expected)) return false;
    if (!Number.isInteger(frame.throwId) || frame.throwId < 1 || !Number.isInteger(frame.at) || frame.at < 0 || frame.at > 10000) {
      return false;
    }

    const cur = this.active;
    if (cur && cur.playerId === playerId && cur.throwId === frame.throwId && !(cur.ended && frame.at === 0)) {
      if (cur.ended) return false;
      if (cur.frames.length > cur.head) {
        const lastAt = cur.frames[cur.frames.length - 1]!.at;
        if (frame.end ? frame.at < lastAt : frame.at <= lastAt) return false;
      }
    } else if (cur && cur.playerId === playerId && frame.throwId !== cur.throwId) {
      if (frame.throwId < cur.throwId && frame.at !== 0) return false;
      this.active = null;
    } else if (cur) {
      this.active = null;
    }

    const d0 = frame.dice[0] ? decodePose(frame.dice[0]) : null;
    const d1 = frame.dice[1] ? decodePose(frame.dice[1]) : null;
    if (!d0 && !d1 && !frame.end) return false;

    if (!this.active) {
      this.nextSeq += 1;
      this.active = {
        playerId,
        throwId: frame.throwId,
        seq: this.nextSeq,
        frames: [],
        head: 0,
        basePoses: [null, null],
        playhead: frame.at,
        latestAt: frame.at,
        waitedMs: 0,
        primed: !!frame.end,
        catchingUp: false,
        ended: false,
      };
    }

    const stream = this.active;
    if (frame.at === 0) {
      if (d0) stream.basePoses[0] = clonePose(d0);
      if (d1) stream.basePoses[1] = clonePose(d1);
    }
    stream.frames.push({ at: frame.at, dice: [d0, d1], end: !!frame.end });
    stream.latestAt = frame.at;
    if (frame.end) stream.ended = true;
    return true;
  }

  peek(): StreamPeek | null {
    const a = this.active;
    if (!a) return null;
    return {
      playerId: a.playerId,
      throwId: a.throwId,
      seq: a.seq,
      ended: a.ended,
      finished: a.ended && a.playhead >= a.latestAt,
      bufferMs: Math.max(0, a.latestAt - a.playhead),
    };
  }

  step(dtSeconds: number): void {
    const a = this.active;
    if (!a || !Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    const dtMs = dtSeconds * 1000;
    if (!a.primed) {
      if (a.ended || a.latestAt - a.playhead >= PLAYOUT_DELAY_MS) {
        a.primed = true;
      } else {
        a.waitedMs += dtMs;
        if (a.waitedMs >= PLAYOUT_DELAY_MS) a.primed = true;
        return;
      }
    }
    const buffer = a.latestAt - a.playhead;
    if (buffer > CATCHUP_BUFFER_MS) a.catchingUp = true;
    else if (buffer <= PLAYOUT_DELAY_MS) a.catchingUp = false;
    const rate = a.catchingUp ? CATCHUP_RATE : 1;
    a.playhead = Math.min(a.latestAt, a.playhead + dtMs * rate);
    while (a.frames.length - a.head >= 2 && a.frames[a.head + 1]!.at <= a.playhead) {
      a.head += 1;
    }
    if (a.head >= 32) {
      a.frames = a.frames.slice(a.head);
      a.head = 0;
    }
  }

  sample(): SampledStream | null {
    const a = this.active;
    if (!a || a.head >= a.frames.length) return null;
    let idx = a.head;
    while (idx + 1 < a.frames.length && a.frames[idx + 1]!.at <= a.playhead) {
      idx += 1;
    }
    const fa = a.frames[idx]!;
    const fb = a.frames[idx + 1] ?? fa;
    const span = fb.at - fa.at;
    const alpha = span > 0 ? Math.max(0, Math.min(1, (a.playhead - fa.at) / span)) : 0;

    const dice: [DecodedPose | null, DecodedPose | null] = [null, null];
    for (const i of [0, 1] as const) {
      const pa = fa.dice[i] ?? a.basePoses[i];
      const pb = fb.dice[i] ?? pa;
      if (!pa) {
        dice[i] = null;
      } else if (!pb || alpha === 0 || pa === pb) {
        this.outPoses[i].p.copy(pa.p);
        this.outPoses[i].q.copy(pa.q);
        dice[i] = this.outPoses[i];
      } else {
        const fPrev = idx > 0 ? a.frames[idx - 1]! : null;
        const pPrev = fPrev ? (fPrev.dice[i] ?? a.basePoses[i]) : null;
        const fNext = idx + 2 < a.frames.length ? a.frames[idx + 2]! : null;
        const pNext = fNext ? (fNext.dice[i] ?? pb) : null;
        const hasPrev = !!(fPrev && pPrev && fPrev.at < fa.at);
        const hasNext = !!(fNext && pNext && fNext.at > fb.at);

        if (span > 0 && (hasPrev || hasNext)) {
          if (hasPrev && fPrev && pPrev) {
            const dtPrev = fb.at - fPrev.at;
            this.tanA.subVectors(pb.p, pPrev.p).multiplyScalar(span / dtPrev);
          } else {
            this.tanA.subVectors(pb.p, pa.p);
          }
          if (hasNext && fNext && pNext) {
            const dtNext = fNext.at - fa.at;
            this.tanB.subVectors(pNext.p, pa.p).multiplyScalar(span / dtNext);
          } else {
            this.tanB.subVectors(pb.p, pa.p);
          }
          const t2 = alpha * alpha;
          const t3 = t2 * alpha;
          const h00 = 2 * t3 - 3 * t2 + 1;
          const h10 = t3 - 2 * t2 + alpha;
          const h01 = -2 * t3 + 3 * t2;
          const h11 = t3 - t2;
          const outP = this.outPoses[i].p;
          outP.set(
            h00 * pa.p.x + h10 * this.tanA.x + h01 * pb.p.x + h11 * this.tanB.x,
            h00 * pa.p.y + h10 * this.tanA.y + h01 * pb.p.y + h11 * this.tanB.y,
            h00 * pa.p.z + h10 * this.tanA.z + h01 * pb.p.z + h11 * this.tanB.z,
          );
          const minY = Math.min(pa.p.y, pb.p.y);
          if (outP.y < minY) outP.y = minY;
        } else {
          this.outPoses[i].p.lerpVectors(pa.p, pb.p, alpha);
        }
        this.outPoses[i].q.slerpQuaternions(pa.q, pb.q, alpha).normalize();
        dice[i] = this.outPoses[i];
      }
    }

    return {
      playerId: a.playerId,
      throwId: a.throwId,
      seq: a.seq,
      dice,
      ended: a.ended,
      finished: a.ended && a.playhead >= a.latestAt,
    };
  }
}
