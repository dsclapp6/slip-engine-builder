import * as T from 'three';

// Local millimetres make machining marks follow the part through a full revolution.
// metalness, roughness, colour variation, surface relief, type of tool path
const finishes = {
  machined: [0.89, 0.255, 0.11, 0.061, 1],
  cast: [0.66, 0.46, 0.32, 0.3, 0],
  forged: [0.81, 0.37, 0.21, 0.19, 0],
  satin: [0.73, 0.335, 0.11, 0.075, 0],
  turned: [0.94, 0.225, 0.135, 0.052, 2],
  polish: [0.97, 0.145, 0.048, 0.017, 2],
  honed: [0.9, 0.27, 0.19, 0.066, 3],
  brushed: [0.93, 0.3, 0.14, 0.075, 1],
  anodized: [0.78, 0.27, 0.12, 0.07, 2],
  rubber: [0.01, 0.64, 0.155, 0.112, 0],
  gasket: [0.13, 0.52, 0.12, 0.052, 0],
  braid: [0.57, 0.4, 0.2, 0.114, 4],
  belt: [0.018, 0.565, 0.14, 0.09, 4],
  enamel: [0.32, 0.303, 0.065, 0.068, 0],
  ceramic: [0.017, 0.24, 0.04, 0.018, 0],
  titanium: [0.89, 0.295, 0.09, 0.045, 2],
  stainless: [0.92, 0.247, 0.095, 0.053, 1],
  weld: [0.88, 0.315, 0.26, 0.18, 0],
  label: [0.32, 0.41, 0.04, 0.019, 0],
};

// A single shared tile. The red channel is a stochastic height field, green
// carries mill feed striations and blue/alpha are broader oil/oxide variation.
let tile;
function toolMarks() {
  if (tile) return tile;
  const n = 512,
    data = new Uint8Array(n * n * 4);
  let seed = 42;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const sources = [8, 32, 128].map((k) => Float32Array.from({ length: k * k }, random));
  function noise(x, y, i) {
    const k = 8 << (2 * i),
      u = (x * k) / n,
      v = (y * k) / n;
    const a = Math.floor(u),
      b = Math.floor(v);
    const sample = (p, q) => sources[i][(q % k) * k + (p % k)];
    const top = T.MathUtils.lerp(sample(a, b), sample(a + 1, b), u - a);
    const bottom = T.MathUtils.lerp(sample(a, b + 1), sample(a + 1, b + 1), u - a);
    return T.MathUtils.lerp(top, bottom, v - b);
  }
  for (let y = 0; y < n; y++) {
    let cut = random();
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      data[i] = 255 * random();
      data[i + 1] = 255 * (0.78 * cut + 0.22 * random());
      data[i + 2] = 255 * (0.44 * noise(x, y, 0) + 0.31 * noise(x, y, 1) + 0.25 * noise(x, y, 2));
      data[i + 3] = 255 * (0.65 * noise(x, y, 2) + 0.35 * random());
    }
  }
  tile = new T.DataTexture(data, n, n, T.RGBAFormat);
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  tile.generateMipmaps = true;
  tile.magFilter = T.LinearFilter;
  tile.minFilter = T.LinearMipmapLinearFilter;
  tile.needsUpdate = true;
  return tile;
}

const shaderHeader = `
  varying vec3 shopPosition;
  varying vec3 shopNormal;
  uniform sampler2D shopGrain;
  uniform vec3 shopStyle;
`;
const detail = `
  vec3 pos=shopPosition;
  vec3 w=abs(normalize(shopNormal));
  w*=w;
  w/=max(dot(w,vec3(1.0)),0.001);
  vec4 grain = texture2D(shopGrain,pos.zy/104.0)*w.x +
               texture2D(shopGrain,pos.xz/104.0)*w.y +
               texture2D(shopGrain,pos.xy/104.0)*w.z - 0.5;
  vec2 p = pos.xy + vec2(0.72,-0.47)*pos.z;
  float feed=0.;
  if(shopStyle.z>0.5){
    vec2 track=p;
    if(shopStyle.z>1.5 && shopStyle.z<2.5) {
      track=vec2(0.,mix(pos.y,length(pos.xz),w.y));
    }
    if(shopStyle.z>2.5){
      float u=pos.x+pos.z*0.81;
      track=vec2(u,pos.y+u*.65);
      feed=texture2D(shopGrain,vec2(-u*.3,pos.y-u*.65)/85.).g-0.5;
      if(shopStyle.z>3.5){
        vec2 f=vec2(u*.78+pos.y, u*.78-pos.y)*4.2;
        float fade=1.-smoothstep(1.,4.,max(fwidth(f.x),fwidth(f.y)));
        feed+=fade*(sin(f.x)*sin(f.y));
      }
    }
    feed+=texture2D(shopGrain,vec2(track.x*.3,track.y)/89.).g-0.5;
    feed+=0.45*(texture2D(shopGrain,vec2(track.x*.16,track.y)/279.).g-0.5);
  }
  float base=grain.x*0.65+grain.w*0.74;
  float textureValue=base+0.83*grain.z+feed;
  float relief=(base+feed*.7+grain.z*.4)*shopStyle.y;
  // Derivatives follow the tangent plane and filter down to the pixel footprint.
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  vec3 slope=dx*inversesqrt(max(dot(dx,dx),1.e-10))*dFdx(relief)
             +dy*inversesqrt(max(dot(dy,dy),1.e-10))*dFdy(relief);
  normal=normalize(normal-slope);
  roughnessFactor=clamp(roughnessFactor+shopStyle.y*(textureValue*.64+grain.z*.24),.085,.92);
  diffuseColor.rgb*=max(.43,1.+shopStyle.x*textureValue);
`;

export function finishMaterial(name = 'machined') {
  const [metalness, roughness, contrast, bump, path] = finishes[name];
  const material =
    name === 'enamel'
      ? new T.MeshPhysicalMaterial({ metalness, roughness, clearcoat: 0.54, clearcoatRoughness: 0.215 })
      : new T.MeshStandardMaterial({ metalness, roughness });
  material.name = name;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shopGrain = { value: toolMarks() };
    shader.uniforms.shopStyle = { value: new T.Vector3(contrast, bump, path) };
    shader.vertexShader =
      'varying vec3 shopPosition; varying vec3 shopNormal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 dim=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      #else
        vec3 dim=vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));
      #endif
      shopPosition=position*dim;
      shopNormal=normal/max(vec3(1.e-6),dim);`,
      );
    shader.fragmentShader =
      shaderHeader +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n' + detail,
      );
  };
  material.customProgramCacheKey = () => 'slip-surface-v2';
  return material;
}

// Linear, unclipped radiance. Rectangular panels, flags, glazed roof and
// a darker stepped horizon leave distinct reflections even on turned steel.
let hdr;
export function studioMap() {
  const w = 1024,
    h = w / 2;
  if (!hdr) {
    hdr = new Uint16Array(w * h * 4);
    const half = T.DataUtils.toHalfFloat;
    for (let i = 0; i < h; i++) {
      const lat = ((i + 0.5) / h - 0.5) * Math.PI;
      const y = Math.sin(lat),
        ring = Math.cos(lat);
      for (let j = 0; j < w; j++) {
        const angle = ((j + 0.5) / w - 0.5) * 2 * Math.PI;
        const x = ring * Math.cos(angle),
          z = ring * Math.sin(angle);
        let neutral = 0.019 + 0.095 * Math.max(0, y) + 0.125 * Math.max(0, -y);
        let warm = 0,
          cool = 0;
        // Soft overhead gradient and narrow lamp banks separated by louvers.
        if (y > 0.55) {
          const a = (x * 0.91 - z * 0.415) / y,
            b = (z * 0.91 + x * 0.415) / y;
          if (Math.abs(a) < 0.88 && Math.abs(b) < 0.55) {
            neutral += 2.5 + 2.3 * (0.55 - b);
            if (Math.abs(a + 0.3) < 0.021 || Math.abs(a - 0.3) < 0.021) neutral *= 0.12;
          }
          if (Math.abs(b + 0.83) < 0.044 && Math.abs(a) < 1.06) cool += 7;
        }
        if (x < -0.48) {
          const u = z / -x,
            v = y / -x;
          if (Math.abs(u - 0.385) < 0.6 && Math.abs(v - 0.52) < 0.93) warm += 2.3 + 4.8 * (u + 0.23);
          if (Math.abs(u + 0.57) < 0.085 && Math.abs(v - 0.2) < 0.83) neutral += 5;
        }
        if (x > 0.49) {
          const u = z / x,
            v = y / x;
          if (Math.abs(u + 0.47) < 0.22 && Math.abs(v - 0.16) < 1.2) cool += 5.35;
          if (Math.abs(u - 0.655) < 0.07 && Math.abs(v - 0.36) < 0.84) neutral += 3.45;
          if (Math.abs(v + 0.62) < 0.09 && Math.abs(u) < 0.65) warm += 1.25;
        }
        if (z < -0.5) {
          const u = x / -z,
            v = y / -z;
          if (Math.abs(v - 0.19) < 0.065 && Math.abs(u) < 1.15) neutral += 5.8;
          if (Math.abs(v - 0.63) < 0.31 && Math.abs(u - 0.41) < 0.55) cool += 3;
          if (Math.abs(u + 0.53) < 0.1 && Math.abs(v - 0.13) < 0.68) warm += 2.6;
        }
        if (z > 0.55) {
          const u = x / z,
            v = y / z;
          if (Math.abs(v + 0.07) < 0.085 && Math.abs(u) < 0.75) neutral += 2.9;
          if (Math.abs(u - 0.33) < 0.55 && Math.abs(v - 0.58) < 0.21) neutral += 1.6;
          if (Math.abs(v + 0.51) < 0.04 && Math.abs(u + 0.1) < 1.14) cool += 1.8;
        }
        if (y < -0.44) neutral += 0.17 + 0.09 * Math.cos(x * 5);
        if (Math.abs(y + 0.295) < 0.034) neutral *= 0.15;
        const k = (i * w + j) * 4;
        hdr[k] = half(neutral + warm * 1.13 + cool * 0.7);
        hdr[k + 1] = half(neutral + warm + cool * 0.89);
        hdr[k + 2] = half(neutral * 1.025 + warm * 0.81 + cool * 1.15);
        hdr[k + 3] = half(1);
      }
    }
  }
  const t = new T.DataTexture(hdr, w, h, T.RGBAFormat, T.HalfFloatType);
  t.mapping = T.EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return t;
}
