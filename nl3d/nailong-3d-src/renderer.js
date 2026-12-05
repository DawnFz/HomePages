/* Standalone classic script. Both backends accept the same indexed triangle meshes. */
var createRenderer = (() => {
  'use strict';

  const LIGHT = unit([3, 6, 4]);
  const PALETTE = { ambient: .70, sky: .11, key: .25, gloss: .045, rim: .027 };
  const CLIP_STRIDE = 7;   // Homogeneous position, then three display-space color channels.
  const SCREEN_STRIDE = 6; // Pixel position, reciprocal depth, then color divided by depth.
  const WHITE = [1, 1, 1];

  /** Return the scalar product of two three-dimensional vectors. */
  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  /** Return the right-handed perpendicular to two vectors. */
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }

  /** Normalize a direction, preserving a usable axis at singular camera poses. */
  function unit(v, fallback = [0, 0, 1]) {
    const magnitude = Math.hypot(v[0], v[1], v[2]);
    return magnitude > 1e-9 ? v.map(component => component / magnitude) : fallback;
  }

  /** Build the perspective and view transform in OpenGL's column-major convention. */
  function cameraFrame(camera, aspect) {
    const { eye, target, up, fov, near, far } = camera;
    const back = unit(eye.map((value, i) => value - target[i]));
    const side = cross(up, back);
    const right = unit(dot(side, side) < 1e-12 ? cross(Math.abs(back[1]) > .9 ? [0, 0, 1] : [0, 1, 0], back) : side);
    const top = cross(back, right);
    const horizontal = [...right, -dot(right, eye)], vertical = [...top, -dot(top, eye)], depth = [...back, -dot(back, eye)];
    const f = 1 / Math.tan(fov / 2), zScale = (far + near) / (near - far);
    const projection = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const k = col * 4;
      projection[k] = horizontal[col] * f / aspect;
      projection[k + 1] = vertical[col] * f;
      projection[k + 2] = depth[col] * zScale;
      projection[k + 3] = -depth[col];
    }
    projection[14] += 2 * far * near / (near - far);
    return { projection, back, halfway: unit(LIGHT.map((v, i) => v + back[i]), [0, 0, 0]) };
  }

  /** Compute inverse-transpose(model.xyz), including the sign for reflected meshes. */
  function normalMatrix(out, m) {
    const ax = m[0], ay = m[1], az = m[2], bx = m[4], by = m[5], bz = m[6], cx = m[8], cy = m[9], cz = m[10];
    const x = by * cz - bz * cy, y = bz * cx - bx * cz, z = bx * cy - by * cx;
    const determinant = ax * x + ay * y + az * z;
    const inv = determinant ? 1 / determinant : 1;
    out[0] = x * inv; out[1] = y * inv; out[2] = z * inv;
    out[3] = (cy * az - cz * ay) * inv; out[4] = (cz * ax - cx * az) * inv; out[5] = (cx * ay - cy * ax) * inv;
    out[6] = (ay * bz - az * by) * inv; out[7] = (az * bx - ax * bz) * inv; out[8] = (ax * by - ay * bx) * inv;
    return out;
  }

  const VERTEX = `
    precision highp float;
    attribute vec3 aPosition, aNormal, aColor;
    uniform mat4 uCamera, uModel;
    uniform mat3 uNormal;
    uniform vec3 uColor, uView, uHalf;
    uniform bool uUnlit;
    varying mediump vec3 vColor;
    void main() {
      gl_Position = uCamera * (uModel * vec4(aPosition, 1.0));
      vColor = aColor * uColor;
      if (!uUnlit) {
        vec3 n = uNormal * aNormal;
        n *= inversesqrt(max(dot(n, n), 1.0e-28));
        float key = max(dot(n, vec3(${LIGHT.join(', ')})), 0.0);
        float tone = ${PALETTE.ambient} + ${PALETTE.sky} * (0.5 + 0.5 * n.y) + ${PALETTE.key} * key;
        float edge = max(1.0 - abs(dot(n, uView)), 0.0);
        float shine = ${PALETTE.gloss} * pow(max(dot(n, uHalf), 0.0), 16.0) + ${PALETTE.rim} * edge * edge * edge;
        vColor = vColor * vec3(tone + 0.012 * key, tone, tone + 0.022 * (1.0 - key)) + vec3(shine);
      }
    }`;
  const FRAGMENT = `
    precision mediump float;
    varying mediump vec3 vColor;
    void main() { gl_FragColor = vec4(vColor, 1.0); }`;

  /** Compile a stage and retain the driver's diagnostic if compilation fails. */
  function shader(gl, type, source) {
    const stage = gl.createShader(type);
    gl.shaderSource(stage, source);
    gl.compileShader(stage);
    if (gl.getShaderParameter(stage, gl.COMPILE_STATUS)) return stage;
    const detail = gl.getShaderInfoLog(stage);
    gl.deleteShader(stage);
    throw new Error(`Could not compile the scene shader: ${detail}`);
  }

  /** Create context-local draw state; a context restoration rebuilds it in full. */
  function hardwareState(gl) {
    const program = gl.createProgram();
    const stages = [shader(gl, gl.VERTEX_SHADER, VERTEX), shader(gl, gl.FRAGMENT_SHADER, FRAGMENT)];
    for (const stage of stages) gl.attachShader(program, stage);
    gl.linkProgram(program);
    for (const stage of stages) gl.deleteShader(stage);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const detail = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Could not link the scene shader: ${detail}`);
    }
    gl.useProgram(program);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    const uniforms = {}, attributes = {};
    for (const name of ['Camera', 'Model', 'Normal', 'Color', 'View', 'Half', 'Unlit']) uniforms[name] = gl.getUniformLocation(program, `u${name}`);
    for (const name of ['Position', 'Normal', 'Color']) attributes[name] = gl.getAttribLocation(program, `a${name}`);
    return { uniforms, attributes, cache: new WeakMap() };
  }

  /** Upload each shared mesh once and refresh all its arrays when its version changes. */
  function gpuMesh(gl, cache, mesh) {
    let record = cache.get(mesh);
    if (record && record.version === mesh.version) return record;
    if (!record) {
      record = { buffers: {} };
      cache.set(mesh, record);
    }
    const usage = mesh.version === undefined ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW;
    for (const key of ['positions', 'normals', 'colors', 'indices']) {
      if (!mesh[key]) continue;
      const target = key === 'indices' ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
      const buffer = record.buffers[key] || (record.buffers[key] = gl.createBuffer());
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, mesh[key], usage);
    }
    record.colored = Boolean(mesh.colors);
    record.count = mesh.indices.length;
    record.version = mesh.version;
    return record;
  }

  /** Bind a float triple array to its shader input. */
  function bindAttribute(gl, location, buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(location);
  }

  /** Per-vertex color defaults to white, keeping unpainted geometry tintable. */
  function bindMesh(gl, attr, record) {
    const buffers = record.buffers;
    bindAttribute(gl, attr.Position, buffers.positions);
    bindAttribute(gl, attr.Normal, buffers.normals);
    if (record.colored) bindAttribute(gl, attr.Color, buffers.colors);
    else {
      gl.disableVertexAttribArray(attr.Color);
      gl.vertexAttrib3f(attr.Color, 1, 1, 1);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.indices);
  }

  /** Draw indexed geometry with native multisampling and a transparent depth-tested surface. */
  function hardwareRenderer(canvas, gl) {
    let state = hardwareState(gl);
    const normals = new Float32Array(9);
    canvas.addEventListener('webglcontextlost', event => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { state = hardwareState(gl); });
    return { kind: 'webgl', render(objects, camera) {
      const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
      if (!width || !height || gl.isContextLost()) return;
      const view = cameraFrame(camera, width / height), u = state.uniforms;
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(u.Camera, false, view.projection);
      gl.uniform3fv(u.View, view.back);
      gl.uniform3fv(u.Half, view.halfway);
      let bound = null;
      for (const object of objects) {
        if (object.visible === false) continue;
        const mesh = gpuMesh(gl, state.cache, object.mesh);
        if (mesh !== bound) { bindMesh(gl, state.attributes, mesh); bound = mesh; }
        gl.uniformMatrix4fv(u.Model, false, object.matrix);
        if (!object.unlit) gl.uniformMatrix3fv(u.Normal, false, normalMatrix(normals, object.matrix));
        gl.uniform3fv(u.Color, object.color || WHITE);
        gl.uniform1i(u.Unlit, object.unlit ? 1 : 0);
        gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      }
    } };
  }

  /** Multiply camera × model once per instance for the software vertex stage. */
  function product(out, left, right) {
    for (let col = 0; col < 16; col += 4) {
      const x = right[col], y = right[col + 1], z = right[col + 2], w = right[col + 3];
      for (let row = 0; row < 4; row++) out[col + row] = left[row] * x + left[4 + row] * y + left[8 + row] * z + left[12 + row] * w;
    }
  }

  /** Apply the vertex shader's soft diffuse, broad highlight and subtle rim. */
  function lightVertex(out, k, normals, i, m, view) {
    const x = normals[i], y = normals[i + 1], z = normals[i + 2];
    let nx = m[0] * x + m[3] * y + m[6] * z, ny = m[1] * x + m[4] * y + m[7] * z, nz = m[2] * x + m[5] * y + m[8] * z;
    const inv = 1 / Math.sqrt(Math.max(1e-28, nx * nx + ny * ny + nz * nz));
    nx *= inv; ny *= inv; nz *= inv;
    const key = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const tone = PALETTE.ambient + PALETTE.sky * (.5 + .5 * ny) + PALETTE.key * key;
    const eye = view.back, half = view.halfway;
    const edge = Math.max(0, 1 - Math.abs(nx * eye[0] + ny * eye[1] + nz * eye[2]));
    const h = Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]);
    const h4 = h * h * h * h, h8 = h4 * h4;
    const shine = PALETTE.gloss * h8 * h8 + PALETTE.rim * edge * edge * edge;
    out[k] = out[k] * (tone + .012 * key) + shine;
    out[k + 1] = out[k + 1] * tone + shine;
    out[k + 2] = out[k + 2] * (tone + .022 * (1 - key)) + shine;
  }

  /** Convert one homogeneous vertex into screen coordinates and perspective interpolants. */
  function projectVertex(input, k, output, j, surface) {
    const q = 1 / input[k + 3];
    output[j] = (.5 + .5 * input[k] * q) * surface.width;
    output[j + 1] = (.5 - .5 * input[k + 1] * q) * surface.height;
    output[j + 2] = q;
    output[j + 3] = input[k + 4] * q * 255;
    output[j + 4] = input[k + 5] * q * 255;
    output[j + 5] = input[k + 6] * q * 255;
  }

  /** Grow per-instance scratch space up to the largest mesh encountered. */
  function reserveVertices(work, count) {
    if (work.mask && work.mask.length >= count) return;
    work.mask = new Uint8Array(count);
    work.clip = new Float32Array(count * CLIP_STRIDE);
    work.screen = new Float32Array(count * SCREEN_STRIDE);
  }

  /** Transform shared vertices once and flag triangles that will need frustum clipping. */
  function transformMesh(work, object, view, surface) {
    const { positions, normals, colors } = object.mesh, count = positions.length / 3, tint = object.color || WHITE;
    reserveVertices(work, count);
    const { clip, screen, mask, mvp } = work;
    product(mvp, view.projection, object.matrix);
    if (!object.unlit) normalMatrix(work.normal, object.matrix);
    let commonMask = 63;
    for (let v = 0; v < count; v++) {
      const i = v * 3, k = v * CLIP_STRIDE, x = positions[i], y = positions[i + 1], z = positions[i + 2];
      const cx = clip[k] = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
      const cy = clip[k + 1] = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
      const cz = clip[k + 2] = mvp[2] * x + mvp[6] * y + mvp[10] * z + mvp[14];
      const cw = clip[k + 3] = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
      mask[v] = (cx < -cw) | ((cx > cw) << 1) | ((cy < -cw) << 2) | ((cy > cw) << 3) | ((cz < -cw) << 4) | ((cz > cw) << 5);
      commonMask &= mask[v];
      clip[k + 4] = tint[0] * (colors ? colors[i] : 1);
      clip[k + 5] = tint[1] * (colors ? colors[i + 1] : 1);
      clip[k + 6] = tint[2] * (colors ? colors[i + 2] : 1);
      if (!object.unlit) lightVertex(clip, k + 4, normals, i, work.normal, view);
      if (!mask[v]) projectVertex(clip, k, screen, v * SCREEN_STRIDE, surface);
    }
    return commonMask === 0;
  }

  /** Rasterize either winding at pixel centers using perspective-correct color and reciprocal-depth testing. */
  function triangle(s, a, b, c, surface) {
    const ax = s[a], ay = s[a + 1], bx = s[b], by = s[b + 1], cx = s[c], cy = s[c + 1];
    const abx = bx - ax, aby = by - ay, acx = cx - ax, acy = cy - ay;
    const area = abx * acy - aby * acx;
    if (Math.abs(area) < 1e-8) return;
    const { width, height, depth, rgba } = surface;
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - .5));
    const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - .5));
    if (left > right || top > bottom) return;
    const ux = acy / area, uy = -acx / area, vx = -aby / area, vy = abx / area;
    let rowU = (left + .5 - ax) * ux + (top + .5 - ay) * uy, rowV = (left + .5 - ax) * vx + (top + .5 - ay) * vy;
    const q0 = s[a + 2], qu = s[b + 2] - q0, qv = s[c + 2] - q0;
    const r0 = s[a + 3], ru = s[b + 3] - r0, rv = s[c + 3] - r0;
    const g0 = s[a + 4], gu = s[b + 4] - g0, gv = s[c + 4] - g0;
    const b0 = s[a + 5], bu = s[b + 5] - b0, bv = s[c + 5] - b0;
    for (let y = top; y <= bottom; y++, rowU += uy, rowV += vy) {
      let u = rowU, v = rowV, pixel = y * width + left;
      for (let x = left; x <= right; x++, pixel++, u += ux, v += vx) {
        if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
        const q = q0 + qu * u + qv * v;
        if (q <= depth[pixel]) continue;
        depth[pixel] = q;
        const w = 1 / q, i = pixel * 4;
        rgba[i] = (r0 + ru * u + rv * v) * w;
        rgba[i + 1] = (g0 + gu * u + gv * v) * w;
        rgba[i + 2] = (b0 + bu * u + bv * v) * w;
        rgba[i + 3] = 255;
      }
    }
  }

  /** Copy one homogeneous vertex without allocating temporary array views. */
  function copyVertex(from, i, to, j) {
    for (let k = 0; k < CLIP_STRIDE; k++) to[j + k] = from[i + k];
  }

  /** Clip a convex polygon against one homogeneous frustum plane, carrying its vertex colors. */
  function clipPlane(input, count, output, plane) {
    const component = plane >> 1, sign = plane & 1 ? -1 : 1;
    let previous = (count - 1) * CLIP_STRIDE, written = 0;
    let prevDist = input[previous + 3] + sign * input[previous + component];
    for (let v = 0; v < count; v++) {
      const current = v * CLIP_STRIDE, dist = input[current + 3] + sign * input[current + component];
      if ((dist >= 0) !== (prevDist >= 0)) {
        const t = prevDist / (prevDist - dist), dst = written++ * CLIP_STRIDE;
        for (let k = 0; k < CLIP_STRIDE; k++) output[dst + k] = input[previous + k] + t * (input[current + k] - input[previous + k]);
      }
      if (dist >= 0) copyVertex(input, current, output, written++ * CLIP_STRIDE);
      previous = current;
      prevDist = dist;
    }
    return written;
  }

  /** Clip only straddling triangles, then triangulate the resulting convex polygon. */
  function clippedTriangle(work, a, b, c, mask, surface) {
    let input = work.polygonA, output = work.polygonB, count = 3;
    copyVertex(work.clip, a * CLIP_STRIDE, input, 0);
    copyVertex(work.clip, b * CLIP_STRIDE, input, CLIP_STRIDE);
    copyVertex(work.clip, c * CLIP_STRIDE, input, 2 * CLIP_STRIDE);
    for (let plane = 0; plane < 6; plane++) {
      if (!(mask & (1 << plane))) continue;
      count = clipPlane(input, count, output, plane);
      if (count < 3) return;
      const oldInput = input; input = output; output = oldInput;
    }
    const screen = work.polygonScreen;
    for (let v = 0; v < count; v++) projectVertex(input, v * CLIP_STRIDE, screen, v * SCREEN_STRIDE, surface);
    for (let v = 2; v < count; v++) triangle(screen, 0, (v - 1) * SCREEN_STRIDE, v * SCREEN_STRIDE, surface);
  }

  /** Reject trivially invisible triangles and send fully visible triangles directly to the z-buffer. */
  function softwareMesh(work, object, view, surface) {
    if (!transformMesh(work, object, view, surface)) return;
    const { mask, screen } = work, indices = object.mesh.indices;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      if (mask[a] & mask[b] & mask[c]) continue;
      const planes = mask[a] | mask[b] | mask[c];
      if (planes) clippedTriangle(work, a, b, c, planes, surface);
      else triangle(screen, a * SCREEN_STRIDE, b * SCREEN_STRIDE, c * SCREEN_STRIDE, surface);
    }
  }

  /** Reuse the color and depth surfaces, bounding fill cost independently of device pixel ratio. */
  function fitSurface(surface, width, height) {
    const scale = Math.min(1, 900 / Math.max(width, height), Math.sqrt(320000 / (width * height)));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (surface.width === w && surface.height === h) return;
    surface.width = surface.layer.width = w;
    surface.height = surface.layer.height = h;
    surface.image = surface.context.createImageData(w, h);
    surface.rgba = surface.image.data;
    surface.depth = new Float32Array(w * h);
  }

  /** Present a CPU rasterized transparent frame through a regular Canvas 2D context. */
  function softwareRenderer(canvas) {
    const output = canvas.getContext('2d', { alpha: true });
    if (!output) throw new Error('This canvas has no available rendering context.');
    const layer = canvas.ownerDocument.createElement('canvas');
    const surface = { layer, context: layer.getContext('2d', { alpha: true }) };
    const work = { mvp: new Float32Array(16), normal: new Float32Array(9), polygonA: new Float32Array(12 * CLIP_STRIDE),
      polygonB: new Float32Array(12 * CLIP_STRIDE), polygonScreen: new Float32Array(12 * SCREEN_STRIDE) };
    return { kind: 'canvas', render(objects, camera) {
      const width = canvas.width, height = canvas.height;
      if (!width || !height) return;
      fitSurface(surface, width, height);
      surface.rgba.fill(0);
      surface.depth.fill(0);
      const view = cameraFrame(camera, width / height);
      for (const object of objects) if (object.visible !== false) softwareMesh(work, object, view, surface);
      if (surface.width === width && surface.height === height) { output.putImageData(surface.image, 0, 0); return; }
      surface.context.putImageData(surface.image, 0, 0);
      output.globalCompositeOperation = 'copy';
      output.drawImage(layer, 0, 0, width, height);
    } };
  }

  /** Select a native WebGL 1 surface or a software z-buffer when WebGL is unavailable. */
  return function createRenderer(canvas) {
    let gl;
    try { gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true }); }
    catch { /* Some browsers throw when WebGL has been disabled. */ }
    return gl ? hardwareRenderer(canvas, gl) : softwareRenderer(canvas);
  };
})();
