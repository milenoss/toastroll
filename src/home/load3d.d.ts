// The part of load3d.js the dashboard uses: the dancing couple (founders in three/worlds.js)
export type Couple = {
  size(w: number, h: number, dpr: number): void;
  recast(a: object | null, b: object | null): void;
  enter(ms: number): void;
  tap(x: number, y: number, ms: number): void;
  draw(ms: number, px?: number, py?: number): void;
};
export function build3(name: 'founders', canvas: HTMLCanvasElement, arg: { still: () => boolean }, gone: () => void): Promise<Couple>;
