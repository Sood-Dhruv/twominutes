// imu.ts — disabled, stubs kept so any residual imports don't crash

export type IMUDelta = { dx: number; dy: number; confidence: number };

export function setFocalLength(_canvasWidth: number) {}
export async function startIMU(): Promise<boolean> { return false; }
export function getIMUDelta(_W: number, _H: number): IMUDelta | null { return null; }