import * as T from 'three';

// Small-scale contact darkening. Orthographic projection makes a depth
// difference directly proportional to distance in millimetres. Test paired
// directions to cancel linear depth gradients on a flat plate.
export function contactPass(renderer) {
  const gl = renderer.getContext();
  if (!gl.getExtension('EXT_color_buffer_float') || renderer.capabilities.maxSamples < 2) return null;
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
    samples: Math.min(4, renderer.capabilities.maxSamples),
  });
  const scene = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const shader = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      lit: { value: target.texture },
      depth: { value: target.depthTexture },
      plane: { value: new T.Vector2() },
      range: { value: 0 },
      spin: { value: 0 },
      resolution: { value: new T.Vector2() },
    },
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D lit;
      uniform sampler2D depth;
      uniform vec2 plane;
      uniform vec2 resolution;
      uniform float range;
      uniform float spin;
      float neighbor(vec2 delta, float z, float dist){
        float sampleDepth = texture2D(depth, coord+delta).r;
        if(sampleDepth>.9999) return 0.;
        float dz=(z-sampleDepth)*range;
        return dz*inversesqrt(dist*dist+dz*dz)*(1.-smoothstep(30.,143.,abs(dz)));
      }
      void main(){
        vec4 c=texture2D(lit,coord);
        if(c.a<=.0001) discard;
        float z=texture2D(depth,coord).r;
        float occlusion=0.;
        if(z<.9999){
          float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))));
          const int steps=18;
          for(int i=0;i<steps;i++){
            float k=(float(i)+.5)/float(steps);
            float a=float(i)*2.39996+.77*noise+spin;
            float r=max(1.4*plane.x/resolution.x,.56+55.*k*k);
            vec2 ds=vec2(cos(a),sin(a))*r/plane;
            occlusion+=max(0.,neighbor(ds,z,r)+neighbor(-ds,z,r)-.068);
          }
          occlusion=1.-exp(-occlusion*2.33/float(steps));
        }
        gl_FragColor=vec4(c.rgb*(1.-occlusion)/c.a, c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb*=c.a;
      }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
  scene.add(quad);
  // Average only consecutive samples of a still image. A moving mechanism
  // or camera bypasses accumulation to avoid ghost trails on the rings.
  const buffers = [0, 1].map(
    () => new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type: T.HalfFloatType }),
  );
  const blend = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { image: { value: null } },
    vertexShader: shader.vertexShader,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D image;
      void main(){
        vec4 pixel=texture2D(image,coord);
        gl_FragColor=pixel;
      }`,
  });
  const resolve = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { image: { value: null } },
    vertexShader: shader.vertexShader,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D image;
      void main(){
        vec4 c=texture2D(image,coord);
        gl_FragColor=vec4(c.rgb/max(c.a,0.0001),c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb*=c.a;
      }`,
  });
  return {
    render(scene3D, camera, pass = 0) {
      quad.material = shader;
      const size = renderer.getDrawingBufferSize(shader.uniforms.resolution.value);
      target.setSize(size.x, size.y);
      shader.uniforms.plane.value.set(
        (camera.right - camera.left) / camera.zoom,
        (camera.top - camera.bottom) / camera.zoom,
      );
      shader.uniforms.range.value = camera.far - camera.near;
      shader.uniforms.spin.value = pass * 0.687;
      renderer.setRenderTarget(target);
      renderer.render(scene3D, camera);
      if (pass > 0) {
        // Draw the linear AO pass into one scratch target. Hardware blending
        // into the second avoids reading and writing the same texture.
        const [scratch, history] = buffers;
        scratch.setSize(size.x, size.y);
        history.setSize(size.x, size.y);
        renderer.setRenderTarget(scratch);
        renderer.render(scene, ortho);
        quad.material = blend;
        blend.uniforms.image.value = scratch.texture;
        blend.blending = T.CustomBlending;
        blend.transparent = true;
        blend.blendSrc = T.ConstantAlphaFactor;
        blend.blendDst = T.OneMinusConstantAlphaFactor;
        blend.blendAlpha = 1 / pass;
        renderer.setRenderTarget(history);
        const clear = renderer.autoClear;
        renderer.autoClear = pass === 1;
        renderer.render(scene, ortho);
        renderer.autoClear = clear;
        quad.material = resolve;
        resolve.uniforms.image.value = history.texture;
      }
      renderer.setRenderTarget(null);
      renderer.render(scene, ortho);
    },
    dispose() {
      target.dispose();
      for (const buffer of buffers) buffer.dispose();
      blend.dispose();
      resolve.dispose();
      shader.dispose();
      quad.geometry.dispose();
    },
  };
}
