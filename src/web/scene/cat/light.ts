import { Color, type ShaderMaterial, Vector3 } from 'three';

/** How the cat is lit, so that it belongs to the sky behind it. */
export interface Light {
  /** The sun, or the moon. */
  key: string;
  keyDir: [number, number, number];
  keyAmt: number;
  /** What comes down from above and back up from below. */
  sky: string;
  ground: string;
  /** The bright edge around the cat. */
  rim: string;
  rimAmt: number;
}
export const DAYLIGHT: Light = {
  key: '#fff0d8',
  keyDir: [-0.45, 0.8, 0.75],
  keyAmt: 1.9,
  sky: '#cfe3ff',
  ground: '#a68b78',
  rim: '#ffe2b0',
  rimAmt: 0.9,
};

/** The same light in every shader of the cat. */
export const lightUniforms = () => ({
  uKey: { value: new Color() },
  uKeyDir: { value: new Vector3() },
  uSky: { value: new Color() },
  uGround: { value: new Color() },
  uRim: { value: new Color() },
});
export function applyLight(material: ShaderMaterial, light: Light): void {
  const { uKey, uKeyDir, uSky, uGround, uRim } = material.uniforms;
  uKey!.value.set(light.key).multiplyScalar(light.keyAmt);
  uKeyDir!.value.set(...light.keyDir);
  uSky!.value.set(light.sky);
  uGround!.value.set(light.ground);
  uRim!.value.set(light.rim).multiplyScalar(light.rimAmt);
}

/** GLSL that moves a point along with the bones around it. Goes after three.js's own skinbase_vertex. */
export const FOLLOW_BONES = /* glsl */ `
  mat4 bones = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW;
  mat4 follow = bindMatrixInverse * bones * bindMatrix;`;
