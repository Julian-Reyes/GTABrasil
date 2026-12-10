import * as THREE from 'three'
import { Effect } from 'postprocessing'

/**
 * Colour grading (Rio-Revamp.md P2): after the tone mapping, in a perceptual (gamma 2.2) space, split
 * toning (one tint for the shadows, another for the highlights, crossing at `balance`), saturation, and a
 * gentle S-curve of contrast about mid grey. Each time of day has its own grade (`grade` in env.js's
 * TIMES): golden hour warm in the light with cooler, slightly teal shade; night blue shade under warm
 * lamps. A handful of ALU per pixel, merged into the tone mapping's pass.
 */
const FRAG = /* glsl */ `
  uniform float saturation;
  uniform float contrast;
  uniform float balance;
  uniform vec3 shadowTint;
  uniform vec3 highTint;
  uniform vec3 gain;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 p = pow(max(inputColor.rgb, 0.0), vec3(1.0 / 2.2));
    float l = dot(p, vec3(0.2126, 0.7152, 0.0722));
    float w = smoothstep(0.0, 1.0, clamp(l + balance, 0.0, 1.0));
    p *= mix(shadowTint, highTint, w);
    l = dot(p, vec3(0.2126, 0.7152, 0.0722));
    p = mix(vec3(l), p, saturation);
    vec3 s = clamp(p, 0.0, 1.0);
    p = mix(p, s * s * (3.0 - 2.0 * s), contrast);
    p *= gain;
    outputColor = vec4(pow(max(p, 0.0), vec3(2.2)), inputColor.a);
  }
`

export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', FRAG, {
      uniforms: new Map([
        ['saturation', new THREE.Uniform(1)],
        ['contrast', new THREE.Uniform(0)],
        ['balance', new THREE.Uniform(0)],
        ['shadowTint', new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ['highTint', new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ['gain', new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
      ]),
    })
  }

  /** Take a grade from env.js's TIMES: { saturation, contrast, balance, shadows, highlights, gain }. */
  set(g = {}) {
    const u = this.uniforms
    u.get('saturation').value = g.saturation ?? 1
    u.get('contrast').value = g.contrast ?? 0
    u.get('balance').value = g.balance ?? 0
    u.get('shadowTint').value.set(...(g.shadows ?? [1, 1, 1]))
    u.get('highTint').value.set(...(g.highlights ?? [1, 1, 1]))
    u.get('gain').value.set(...(g.gain ?? [1, 1, 1]))
  }
}
