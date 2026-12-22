/* The stored pair worked out on the graphics card (SPEC 77).

   One picture of numbers holds the pair at every mesh corner: [x, y, length, 1]. The card fills it
   itself, in one of two ways: 'pack' joins x and y worked out on the page (Stripes, small meshes);
   'profile' reads the curve F(g) (profile.ts) at each corner's g, so a step of a run on the finest
   mesh sends about a thousand points instead of a million corners. The surface's shader reads the
   same picture twice: to push each corner off the true shape (relief) and to paint. */

import * as THREE from 'three';
import { PROFILE_WIDE, type Profile } from '../core/profile';

const FULL = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

const PACK = `
precision highp float;
uniform highp sampler2D tX;
uniform highp sampler2D tY;
out vec4 pairOut;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec2 p = vec2(texelFetch(tX, at, 0).r, texelFetch(tY, at, 0).r);
  pairOut = vec4(p, length(p), 1.0);
}`;

const PROFILE = `
precision highp float;
precision highp int;
uniform highp sampler2D tG;
uniform highp sampler2D tProfile;
uniform vec3 uCurve; // g at the first point, points a degree, points
out vec4 pairOut;
vec4 point(int i) { return texelFetch(tProfile, ivec2(i % ${PROFILE_WIDE}, i / ${PROFILE_WIDE}), 0); }
void main() {
  float f = clamp((texelFetch(tG, ivec2(gl_FragCoord.xy), 0).r - uCurve.x) * uCurve.y, 0.0, uCurve.z - 1.0);
  float i = min(uCurve.z - 2.0, floor(f)), w = f - i, w2 = w * w, w3 = w2 * w;
  vec4 a = point(int(i)), b = point(int(i) + 1);
  vec2 p = (2.0 * w3 - 3.0 * w2 + 1.0) * a.xy + (w3 - 2.0 * w2 + w) * a.zw + (3.0 * w2 - 2.0 * w3) * b.xy + (w3 - w2) * b.zw;
  pairOut = vec4(p, length(p), 1.0);
}`;

/** A picture of real numbers read corner by corner. */
export function numbersTexture(a: Float32Array, w: number, h: number, format: typeof THREE.RGBAFormat | 1028): THREE.DataTexture {
  const t = new THREE.DataTexture(a, w, h, format, THREE.FloatType);
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/** The picture the card fills: blended between corners, with smaller copies for the far away. */
export function pairTarget(w: number, h: number, aniso: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    format: THREE.RGBAFormat, type: THREE.FloatType, depthBuffer: false, stencilBuffer: false,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: true, anisotropy: aniso,
  });
}

/** The two passes that fill a pair picture; one of these for an engine. */
export class PairPass {
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private quad: THREE.Mesh;
  private pack = this.mat(PACK, { tX: { value: null }, tY: { value: null } });
  private prof = this.mat(PROFILE, { tG: { value: null }, tProfile: { value: null }, uCurve: { value: new THREE.Vector3() } });
  private curve: THREE.DataTexture | null = null;

  constructor() {
    // one triangle over the whole picture
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g, this.pack);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private mat(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: FULL, fragmentShader, uniforms,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    });
  }

  private run(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) {
    this.quad.material = m;
    const was = r.getRenderTarget();
    r.setRenderTarget(to);
    r.render(this.scene, this.cam);
    r.setRenderTarget(was);
  }

  fromPairs(r: THREE.WebGLRenderer, x: THREE.Texture, y: THREE.Texture, to: THREE.WebGLRenderTarget) {
    this.pack.uniforms.tX!.value = x;
    this.pack.uniforms.tY!.value = y;
    this.run(r, this.pack, to);
  }

  fromProfile(r: THREE.WebGLRenderer, g: THREE.Texture, p: Profile, to: THREE.WebGLRenderTarget) {
    if (!this.curve || this.curve.image.data !== p.data) {
      this.curve?.dispose();
      this.curve = numbersTexture(p.data, PROFILE_WIDE, p.data.length / (4 * PROFILE_WIDE), THREE.RGBAFormat);
    }
    this.curve.needsUpdate = true;
    this.prof.uniforms.tG!.value = g;
    this.prof.uniforms.tProfile!.value = this.curve;
    (this.prof.uniforms.uCurve!.value as THREE.Vector3).set(p.lo, p.inv, p.len);
    this.run(r, this.prof, to);
  }

  dispose() {
    this.quad.geometry.dispose();
    this.pack.dispose(); this.prof.dispose();
    this.curve?.dispose();
  }
}

/** GLSL for a vertex shader whose corners carry their place in the pair picture as `uv`: how far the
 *  relief pushes the corner off the true shape (the rule of relief.ts: x, y or length − 1, held, eased
 *  by tanh to the shape's limit, and held near the axis on the shapes that have one).
 *  uPush: 0 none, 1 x, 2 y, 3 length · size × step ÷ limit · limit; uNear: the axis hold's [k, p]
 *  (k 0: none). */
export const PUSH_GLSL = (hold: number) => `
uniform highp sampler2D tPair;
uniform vec3 uPush;
uniform vec2 uNear;
float reliefPush(vec2 at, vec3 place) {
  if (uPush.x < 0.5) return 0.0;
  ivec2 size = textureSize(tPair, 0);
  vec3 p = texelFetch(tPair, ivec2(at * vec2(size)), 0).xyz;
  float val = uPush.x < 1.5 ? p.x : uPush.x < 2.5 ? p.y : p.z - 1.0;
  float d = uPush.z * tanh(uPush.y * clamp(val, ${(-hold).toFixed(4)}, ${hold.toFixed(4)}));
  if (uNear.x > 0.0) {
    float cap = uNear.x * pow(length(place.xy), uNear.y);
    if (cap <= 0.0) return 0.0;
    float q = d / cap;
    d /= sqrt(sqrt(1.0 + q * q * q * q));
  }
  return d;
}
`;
