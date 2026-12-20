import type { Params } from '../sim/params.ts';
import type { RiderView } from './scene.ts';

/**
 * The speed check, drawn: on the snow with L2 held the back foot pushes the tail round under
 * the body — the board pivots on the front binding, the upper body stays facing down the line
 * — and brakes on the uphill edge: a frontside shift on the heels, a backside shift on the
 * toes, whichever edge you were on as it starts (heels if flat). Spray comes off that edge,
 * and the tail comes back in line as you let go. Only the drawn rider changes; the sim's
 * brake is the same with or without it.
 * Front and back are by the travel, not the board: riding switch the tail-side foot leads, so
 * that is the binding the board pivots on, and the nose is the end that swings.
 */
export type Skid = { apply(view: RiderView, params: Params, dt: number): void };

export function createSkid(): Skid {
  let amount = 0; // 0..1, eased
  let side = 1; // +1 frontside shift, on the heels (trailing end pushed toward the toes); −1 backside, on the toes
  // A slash lands in the skid with the board still drawn as the air shifty had it: turned
  // about its centre, the hips part of the way round with it. 0 there, eased to 1 — the pivot
  // forward to the front binding, the body back down the line — at `rig.slashSettle`.
  let settled = 1;
  let airShifty = 0; // the shifty as last drawn in the air
  // The end of the board that leads the travel: +1 the nose, −1 the tail (riding switch).
  // Coming round to the other stance with a skid still drawn, it crosses at `rig.slashSettle`
  // rather than jumping the board a stance width; with none drawn there is nothing to jump.
  let lead = 1;
  let drawn = false; // a skid was drawn last frame
  return {
    apply(view, params, dt) {
      const r = params.rig;
      const want = view.switchRide ? -1 : 1;
      lead = !drawn || r.slashSettle <= 0 || Math.abs(want - lead) < 1e-3 ? want : lead + (want - lead) * (1 - Math.exp(-r.slashSettle * dt));
      drawn = false;
      // Two sticks with `ground.skidAngle` on: the swing is the sim's own eased number, by
      // posture — a small tail push tucked, across neutral, nearly square stood back — drawn
      // the same way: the tail round the front binding, onto the uphill edge, snow thrown.
      if (params.input.scheme > 0 && params.ground.skidAngle > 0) {
        if (view.mode === 'airborne') {
          airShifty = view.shifty;
          return;
        }
        if (airShifty !== 0) {
          // First frame down from an air with a shifty in it.
          settled = r.slashSettle > 0 ? 0 : 1;
          airShifty = 0;
        } else if (settled < 1) settled = settled > 0.999 ? 1 : settled + (1 - settled) * (1 - Math.exp(-r.slashSettle * dt));
        if (view.mode !== 'grounded' || view.skidOffset === 0) return;
        const swung = Math.min(1, Math.abs(view.skidOffset) / Math.max(params.ground.skidAngle, 1e-3));
        view.shifty += view.skidOffset;
        view.shiftPivot = settled;
        view.shiftFoot = lead;
        // The uphill edge is the one trailing the travel. Nose first, a board swung toward its
        // heels (+) travels toward its toes and brakes on the heels; tail first it is the toes.
        view.edge = view.edge * (1 - swung) + (view.skidOffset > 0 ? -1 : 1) * lead * r.skidEdge * swung;
        view.scrub = Math.max(view.scrub, r.skidSpray * view.speed * swung);
        drawn = true;
        return;
      }
      const on = view.mode === 'grounded' && view.speed > 2 && r.skidYaw > 0;
      // Two sticks: the right stick's skid, signed — pushed toward the toes, the tail goes
      // toward the toes (a frontside shift, on the heels). LT has no side; it takes the edge's.
      const two = params.input.scheme > 0;
      const target = on ? Math.abs(view.brake) : 0;
      amount += (target - amount) * (1 - Math.exp(-r.skidRate * dt));
      if (amount < 1e-3) {
        // Pick the side afresh for the next check: the edge you're on when it starts.
        side = view.edge > 0.15 ? -1 : 1;
        return;
      }
      // The brake's sign is the way the board turns; which edge that is depends on the end leading.
      if (two && view.brake !== 0) side = view.brake > 0 === want > 0 ? 1 : -1;
      // On the heels the leading end swings toward the heels: the nose (+), or riding switch the tail.
      view.shifty += side * lead * r.skidYaw * amount;
      view.shiftPivot = 1;
      view.shiftFoot = lead;
      view.edge = view.edge * (1 - amount) + -side * r.skidEdge * amount;
      view.scrub = Math.max(view.scrub, r.skidSpray * view.speed * amount);
      drawn = true;
    },
  };
}
