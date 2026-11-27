(() => {
  const photoVertex = `
    attribute vec2 aUv;
    uniform vec2 uSurface;
    uniform mediump vec4 uPhoto;
    varying mediump vec2 vUv;

    void main() {
      vec2 padding = vec2(12.0);
      vec2 point = aUv * (uPhoto.zw + padding * 2.0) - padding;
      vUv = point / uPhoto.zw;
      vec2 scene = (uPhoto.xy + point) / uSurface;
      gl_Position = vec4(scene.x * 2.0 - 1.0, 1.0 - scene.y * 2.0, 0.0, 1.0);
    }
  `;
  const photoFragment = `
    precision mediump float;
    uniform sampler2D uImage;
    uniform vec4 uPhoto;
    uniform vec4 uMotion;
    varying vec2 vUv;

    vec4 readPortrait(vec2 uv) {
      vec2 visible = step(vec2(0.0), uv) * step(uv, vec2(1.0));
      vec4 tone = texture2D(uImage, clamp(uv, 0.0, 1.0));
      return vec4(tone.rgb * tone.a, tone.a) * visible.x * visible.y;
    }

    void main() {
      vec2 face = (vUv - vec2(0.5, 0.29)) * vec2(2.9, 2.4);
      float depth = exp(-dot(face, face));
      vec2 bend = uMotion.xy * (vec2(3.0, 2.3) + depth * vec2(7.0, 5.0)) / uPhoto.zw;
      vec2 uv = vUv - bend * (1.0 - uMotion.z * 0.65);
      vec4 tone = readPortrait(uv);
      if (uMotion.z > 0.012) {
        vec2 blur = (uMotion.z * (5.5 + (1.0 - depth) * 3.5)) / uPhoto.zw;
        vec2 h = vec2(blur.x, 0.0);
        vec2 v = vec2(0.0, blur.y);
        tone = tone * 0.28
          + (readPortrait(uv - h) + readPortrait(uv + h)
            + readPortrait(uv - v) + readPortrait(uv + v)) * 0.12
          + (readPortrait(uv - h - v) + readPortrait(uv + h - v)
            + readPortrait(uv - h + v) + readPortrait(uv + h + v)) * 0.06;
      }
      float luminance = dot(tone.rgb, vec3(0.299, 0.587, 0.114));
      vec3 warmth = vec3(luminance * 1.12, luminance * 1.02, luminance * 0.86);
      tone.rgb = mix(tone.rgb, warmth, 0.1 + uMotion.z * 0.21) * (1.0 - uMotion.z * 0.18);
      gl_FragColor = tone * smoothstep(0.50, 0.97, uMotion.w);
    }
  `;
  const particleVertex = `
    attribute vec2 aUv;
    uniform vec2 uSurface;
    uniform vec4 uPhoto;
    uniform vec4 uMotion;
    uniform float uPixelScale;
    varying mediump vec2 vSample;
    varying mediump float vPresence;
    varying mediump float vSeed;

    float noise(vec2 uv) {
      return fract(sin(dot(uv, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vSeed = noise(aUv);
      vSample = aUv;
      float delay = aUv.y * 0.14 + vSeed * 0.24;
      float flight = smoothstep(delay, delay + 0.60, uMotion.w);
      vec2 cloud = (vec2(noise(aUv.yx * 1.1), noise(aUv * 1.7)) - 0.5) * vec2(0.91, 0.68);
      vec2 pull = uMotion.xy * vec2(8.0, 6.0) * (0.4 + 0.6 * vSeed);
      vec2 point = uPhoto.xy + (aUv + cloud * (1.0 - flight)) * uPhoto.zw + pull;
      vec2 scene = point / uSurface;
      vPresence = mix(0.36, 0.98, flight) * (1.0 - smoothstep(0.58, 0.96, uMotion.w));
      gl_PointSize = max(1.0, (0.95 + vSeed * 2.7) * uPixelScale);
      gl_Position = vec4(scene.x * 2.0 - 1.0, 1.0 - scene.y * 2.0, 0.0, 1.0);
    }
  `;
  const particleFragment = `
    precision mediump float;
    uniform sampler2D uImage;
    varying vec2 vSample;
    varying float vPresence;
    varying float vSeed;

    void main() {
      vec4 tone = texture2D(uImage, vSample);
      float radius = length(gl_PointCoord - 0.5);
      float alpha = smoothstep(0.15, 0.76, tone.a) * vPresence
        * (1.0 - smoothstep(0.12, 0.50, radius));
      if (alpha < 0.012) discard;
      vec3 ink = mix(tone.rgb * 1.08, vec3(0.91, 0.68, 0.44), 0.10 + vSeed * 0.18);
      gl_FragColor = vec4(ink * alpha, alpha);
    }
  `;

  function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
  }

  function axisOffset(position, space) {
    if (position === 'left' || position === 'top') return 0;
    if (position === 'right' || position === 'bottom') return space;
    const magnitude = parseFloat(position);
    if (!Number.isFinite(magnitude)) return space / 2;
    return position.endsWith('%') ? magnitude / 100 * space : magnitude;
  }

  function imageBox(image, surface) {
    const bounds = image.getBoundingClientRect();
    const appearance = getComputedStyle(image);
    const [horizontal = '50%', vertical = '50%'] = appearance.objectPosition.split(/\s+/);
    let width = bounds.width;
    let height = bounds.height;

    if (appearance.objectFit !== 'fill') {
      const scaleX = width / image.naturalWidth;
      const scaleY = height / image.naturalHeight;
      let scale = Math.min(scaleX, scaleY);
      if (appearance.objectFit === 'cover') scale = Math.max(scaleX, scaleY);
      if (appearance.objectFit === 'none') scale = 1;
      if (appearance.objectFit === 'scale-down') scale = Math.min(1, scale);
      width = image.naturalWidth * scale;
      height = image.naturalHeight * scale;
    }

    return [
      bounds.left - surface.left + axisOffset(horizontal, bounds.width - width),
      bounds.top - surface.top + axisOffset(vertical, bounds.height - height),
      width,
      height
    ];
  }

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Unable to allocate a scene shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error('Unable to compile a scene shader');
    }
    return shader;
  }

  function programFor(gl, vertexSource, fragmentSource) {
    const program = gl.createProgram();
    if (!program) throw new Error('Unable to allocate a scene program');
    let vertex;
    let fragment;
    try {
      vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
      fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Unable to link the scene');
      return {
        program,
        attribute: gl.getAttribLocation(program, 'aUv'),
        surface: gl.getUniformLocation(program, 'uSurface'),
        photo: gl.getUniformLocation(program, 'uPhoto'),
        motion: gl.getUniformLocation(program, 'uMotion'),
        image: gl.getUniformLocation(program, 'uImage'),
        pixelScale: gl.getUniformLocation(program, 'uPixelScale')
      };
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      if (vertex) gl.deleteShader(vertex);
      if (fragment) gl.deleteShader(fragment);
    }
  }

  function pointCoordinates(columns, rows) {
    const result = new Float32Array(columns * rows * 2);
    let position = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        result[position++] = (column + 0.5 * (row % 2) + 0.2) / columns;
        result[position++] = (row + 0.5) / rows;
      }
    }
    return result;
  }

  window.createPortfolioScene = (canvas, portrait) => {
    if (!canvas?.getContext || !portrait?.naturalWidth || !portrait.naturalHeight) return null;
    let gl;
    let photo;
    let particles;
    let quadBuffer;
    let pointBuffer;
    let texture;
    let pointCount;
    let maxViewport;
    let destroyed = false;

    function clearResources() {
      if (photo) gl.deleteProgram(photo.program);
      if (particles) gl.deleteProgram(particles.program);
      if (quadBuffer) gl.deleteBuffer(quadBuffer);
      if (pointBuffer) gl.deleteBuffer(pointBuffer);
      if (texture) gl.deleteTexture(texture);
    }

    try {
      gl = canvas.getContext('webgl', {
        alpha: true, antialias: false, depth: false, stencil: false,
        premultipliedAlpha: true, powerPreference: 'low-power'
      });
      if (!gl || gl.isContextLost()) return null;
      photo = programFor(gl, photoVertex, photoFragment);
      particles = programFor(gl, particleVertex, particleFragment);
      quadBuffer = gl.createBuffer();
      pointBuffer = gl.createBuffer();
      texture = gl.createTexture();
      if (!quadBuffer || !pointBuffer || !texture) throw new Error('Unable to allocate scene geometry');

      const compact = canvas.clientWidth < 750;
      const coordinates = pointCoordinates(compact ? 94 : 136, compact ? 116 : 168);
      pointCount = coordinates.length / 2;
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, coordinates, gl.STATIC_DRAW);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, portrait);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Unable to initialize the portrait texture');
    } catch {
      if (gl) clearResources();
      return null;
    }

    function render({ x = 0, y = 0, recede = 0, intro = 1 } = {}) {
      if (destroyed || gl.isContextLost()) return false;
      const surface = canvas.getBoundingClientRect();
      if (surface.width < 1 || surface.height < 1) return false;
      const source = imageBox(portrait, surface);
      if (source[2] < 1 || source[3] < 1) return false;

      const ratio = Math.min(
        window.devicePixelRatio || 1, 1.5,
        Math.sqrt(1600000 / (surface.width * surface.height)),
        maxViewport[0] / surface.width, maxViewport[1] / surface.height
      );
      const width = Math.max(1, Math.floor(surface.width * ratio));
      const height = Math.max(1, Math.floor(surface.height * ratio));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;

      const depth = clamp(recede, 0, 1);
      const progress = clamp(intro, 0, 1);
      const moveX = clamp(x, -1, 1);
      const moveY = clamp(y, -1, 1);
      const scale = 1 - 0.145 * depth;
      const left = source[0] + (1 - scale) * source[2] / 2 + moveX * 6 - depth * 8;
      const top = source[1] + (1 - scale) * source[3] / 2 + moveY * 4 - depth * 12;

      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);

      function draw(layer, buffer, mode, count) {
        gl.useProgram(layer.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(layer.attribute);
        gl.vertexAttribPointer(layer.attribute, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(layer.surface, surface.width, surface.height);
        gl.uniform4f(layer.photo, left, top, source[2] * scale, source[3] * scale);
        gl.uniform4f(layer.motion, moveX, moveY, depth, progress);
        gl.uniform1i(layer.image, 0);
        if (layer.pixelScale) gl.uniform1f(layer.pixelScale, ratio);
        gl.drawArrays(mode, 0, count);
        gl.disableVertexAttribArray(layer.attribute);
      }

      if (progress < 0.96) draw(particles, pointBuffer, gl.POINTS, pointCount);
      if (progress > 0.50) draw(photo, quadBuffer, gl.TRIANGLE_STRIP, 4);
      return !gl.isContextLost();
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (!gl.isContextLost()) {
        gl.clear(gl.COLOR_BUFFER_BIT);
        clearResources();
      }
    }

    return { render, destroy };
  };
})();
