// The part of load3d.js the dashboard uses: the dancing couple (founders in three/worlds.js), the day and voice worlds, the seat planner
export type Couple = {
  size(w: number, h: number, dpr: number): void;
  recast(a: object | null, b: object | null): void;
  enter(ms: number): void;
  tap(x: number, y: number, ms: number): void;
  draw(ms: number, px?: number, py?: number): void;
};
export function build3(name: 'founders', canvas: HTMLCanvasElement, arg: { still: () => boolean }, gone: () => void): Promise<Couple>;
export function build3(name: 'worlds' | 'seating', canvas: HTMLCanvasElement, arg: object, gone: () => void): Promise<any>;
export function pieces(g: Generator): Promise<unknown>;
