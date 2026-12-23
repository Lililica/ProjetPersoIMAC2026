const canvas = document.getElementById("rt-view");
const errorNode = document.getElementById("error");

const controls = {
  exposure: document.getElementById("exposure"),
  fov: document.getElementById("fov"),
  radius: document.getElementById("radius"),
  bounces: document.getElementById("bounces"),
  maxdist: document.getElementById("maxdist"),
  lightx: document.getElementById("lightx"),
  lighty: document.getElementById("lighty"),
  lightz: document.getElementById("lightz"),
};

const values = {
  exposure: document.getElementById("exposure-val"),
  fov: document.getElementById("fov-val"),
  radius: document.getElementById("radius-val"),
  bounces: document.getElementById("bounces-val"),
  maxdist: document.getElementById("maxdist-val"),
  lightx: document.getElementById("lightx-val"),
  lighty: document.getElementById("lighty-val"),
  lightz: document.getElementById("lightz-val"),
};

function setError(message) {
  if (!errorNode) {
    return;
  }
  if (!message) {
    errorNode.style.display = "none";
    errorNode.textContent = "";
    return;
  }
  errorNode.style.display = "block";
  errorNode.textContent = message;
}

function syncLabels() {
  values.exposure.textContent = Number(controls.exposure.value).toFixed(2);
  values.fov.textContent = controls.fov.value;
  values.radius.textContent = Number(controls.radius.value).toFixed(2);
  values.bounces.textContent = controls.bounces.value;
  values.maxdist.textContent = controls.maxdist.value;
  values.lightx.textContent = Number(controls.lightx.value).toFixed(1);
  values.lighty.textContent = Number(controls.lighty.value).toFixed(1);
  values.lightz.textContent = Number(controls.lightz.value).toFixed(1);
}

Object.values(controls).forEach((node) => {
  node.addEventListener("input", syncLabels);
});

function resizeCanvasToDisplaySize(canvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvasElement.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvasElement.clientHeight * dpr));

  if (canvasElement.width !== width || canvasElement.height !== height) {
    canvasElement.width = width;
    canvasElement.height = height;
    return true;
  }

  return false;
}


function init() {
  syncLabels();

  const gl = canvas.getContext("webgl2", { antialias: false });
  if (!gl) {
    setError("WebGL2 non disponible dans ce navigateur.");
    return;
  }

  const vsSource = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  const fsSource = `#version 300 es
precision highp float;
out vec4 FragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uExposure;
uniform float uRadius;
uniform float uFov;
uniform float uBounces;
uniform float uMaxDistance;
uniform vec3 uLightPos;

float raySphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float cc = dot(oc, oc) - r * r;
  float h = b * b - cc;
  if (h < 0.0) return -1.0;
  float s = sqrt(h);
  float t0 = -b - s;
  float t1 = -b + s;
  if (t0 > 0.001) return t0;
  if (t1 > 0.001) return t1;
  return -1.0;
}

float rayPlane(vec3 ro, vec3 rd, float y) {
  if (abs(rd.y) < 0.0001) return -1.0;
  float t = (y - ro.y) / rd.y;
  return t > 0.001 ? t : -1.0;
}

vec3 sky(vec3 rd) {
  float t = clamp(0.5 + 0.5 * rd.y, 0.0, 1.0);
  return mix(vec3(0.02, 0.03, 0.08), vec3(0.08, 0.18, 0.38), t);
}

vec3 checker(vec3 p) {
  float f = mod(floor(p.x) + floor(p.z), 2.0);
  return (f < 1.0) ? vec3(0.22, 0.26, 0.30) : vec3(0.12, 0.14, 0.17);
}

vec3 trace(vec3 ro, vec3 rd) {
  vec3 throughput = vec3(1.0);
  vec3 color = vec3(0.0);

  vec3 sphere1 = vec3(-0.9, 0.1, 0.0);
  vec3 sphere2 = vec3(0.9, 0.2, -0.4);

  int bounceMax = int(min(uBounces, 4.0));

  for (int bounce = 0; bounce < 4; ++bounce) {
    if (bounce >= bounceMax) break;

    float t = -1.0;
    int hitType = 0;

    float t1 = raySphere(ro, rd, sphere1, uRadius);
    float t2 = raySphere(ro, rd, sphere2, uRadius * 0.75);
    float tp = rayPlane(ro, rd, -0.9);

    if (t1 > 0.0 && t1 < uMaxDistance) {
      t = t1;
      hitType = 1;
    }

    if (t2 > 0.0 && t2 < uMaxDistance && (t < 0.0 || t2 < t)) {
      t = t2;
      hitType = 2;
    }

    if (tp > 0.0 && tp < uMaxDistance && (t < 0.0 || tp < t)) {
      t = tp;
      hitType = 3;
    }

    if (hitType == 0) {
      color += throughput * sky(rd);
      break;
    }

    vec3 p = ro + rd * t;
    vec3 n;
    vec3 albedo;
    float refl;

    if (hitType == 1) {
      n = normalize(p - sphere1);
      albedo = vec3(0.2, 0.4, 1.0); // bleu
      refl = 0.6;
    }
    else if (hitType == 2) {
      n = normalize(p - sphere2);
      albedo = vec3(1.0, 0.5, 0.2); // orange
      refl = 0.7;
    }
    else {
      n = vec3(0.0, 1.0, 0.0);
      albedo = checker(p * 0.8);
      refl = 0.15;
    }

    vec3 lightColor = vec3(0.6, 0.8, 1.2);

    vec3 l = normalize(uLightPos - p);
    float diff = max(dot(n, l), 0.0);
    float spec = pow(max(dot(reflect(-l, n), -rd), 0.0), 48.0);
    float ambient = 0.1 + 0.25 * max(n.y, 0.0);

    vec3 direct =
      albedo * (ambient + diff) * lightColor +
      lightColor * spec * 0.4;

    color += throughput * direct;

    throughput *= mix(vec3(0.25), albedo, refl);

    ro = p + n * 0.01;
    rd = reflect(rd, n);
  }

  return color;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 ndc = uv * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float scale = tan(radians(uFov) * 0.5);

  vec3 ro = vec3(0.0, 0.7, 3.8);
  vec3 target = vec3(0.0, 0.15, 0.0);
  vec3 forward = normalize(target - ro);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), forward));
  vec3 up = normalize(cross(forward, right));
  vec3 rd = normalize(forward + right * (ndc.x * aspect * scale) + up * (ndc.y * scale));

  vec3 col = trace(ro, rd);
  col = vec3(1.0) - exp(-col * uExposure);
  col = pow(col, vec3(0.4545));
  FragColor = vec4(col, 1.0);
}`;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      return shader;
    }
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(info || "Erreur compilation shader WebGL2");
  }

  const program = gl.createProgram();
  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "Erreur link WebGL2");
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );
  const loc = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uExposure = gl.getUniformLocation(program, "uExposure");
  const uRadius = gl.getUniformLocation(program, "uRadius");
  const uFov = gl.getUniformLocation(program, "uFov");
  const uBounces = gl.getUniformLocation(program, "uBounces");
  const uMaxDistance = gl.getUniformLocation(program, "uMaxDistance");
  const uLightPos = gl.getUniformLocation(program, "uLightPos");

  const startTime = performance.now();

  function frame() {
    resizeCanvasToDisplaySize(canvas);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program);
    gl.bindVertexArray(vao);

    gl.uniform2f(uResolution, canvas.width, canvas.height);
    gl.uniform1f(uTime, (performance.now() - startTime) * 0.001);
    gl.uniform1f(uExposure, Number(controls.exposure.value));
    gl.uniform1f(uRadius, Number(controls.radius.value));
    gl.uniform1f(uFov, Number(controls.fov.value));
    gl.uniform1f(uBounces, Number(controls.bounces.value));
    gl.uniform1f(uMaxDistance, Number(controls.maxdist.value));
    gl.uniform3f(
      uLightPos,
      Number(controls.lightx.value),
      Number(controls.lighty.value),
      Number(controls.lightz.value)
    );

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }

  setError("");
  requestAnimationFrame(frame);
}

try {
  init();
} catch (error) {
  console.error(error);
  setError(`Erreur WebGL2 : ${error.message}`);
}
