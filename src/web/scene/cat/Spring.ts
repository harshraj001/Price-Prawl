/** A value that chases its target. With little damping it overshoots a bit, which looks alive. */
export class Spring {
  private speed = 0;
  constructor(
    public at = 0,
    private readonly pull = 90,
    private readonly damping = 14,
  ) {}
  /** Moves on by `dt` seconds, in steps small enough to stay calm on slow screens. */
  to(target: number, dt: number): number {
    const steps = Math.max(1, Math.ceil(dt / 0.012)),
      step = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.speed += ((target - this.at) * this.pull - this.speed * this.damping) * step;
      this.at += this.speed * step;
    }
    return this.at;
  }
  jump(to: number): void {
    this.at = to;
    this.speed = 0;
  }
  kick(speed: number): void {
    this.speed = speed;
  }
}
