struct Uniforms {
  resolution: vec2f,
  time: f32,
  exposure: f32,
  sphereRadius: f32,
  fovDeg: f32,
  bounces: f32,
  maxDistance: f32,
  lightPos: vec3f,
  floorY: f32,
  skyMix: f32,
  _pad0: vec3f,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VSOut {
  @builtin(position) position: vec4f,
};

@vertex
fn vs_main(@builtin(vertex_index) vertexIndex: u32) -> VSOut {
  var pos = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );

  var out: VSOut;
  out.position = vec4f(pos[vertexIndex], 0.0, 1.0);
  return out;
}

fn raySphere(ro: vec3f, rd: vec3f, center: vec3f, radius: f32) -> f32 {
  let oc = ro - center;
  let b = dot(oc, rd);
  let c = dot(oc, oc) - radius * radius;
  let h = b * b - c;
  if (h < 0.0) {
    return -1.0;
  }
  let s = sqrt(h);
  let t0 = -b - s;
  let t1 = -b + s;
  if (t0 > 0.001) {
    return t0;
  }
  if (t1 > 0.001) {
    return t1;
  }
  return -1.0;
}

fn rayPlane(ro: vec3f, rd: vec3f, y: f32) -> f32 {
  let denom = rd.y;
  if (abs(denom) < 0.0001) {
    return -1.0;
  }
  let t = (y - ro.y) / denom;
  if (t > 0.001) {
    return t;
  }
  return -1.0;
}

fn shadeSky(rd: vec3f) -> vec3f {
  let t = clamp(0.5 + 0.5 * rd.y, 0.0, 1.0);
  let top = vec3f(0.08, 0.18, 0.38);
  let low = vec3f(0.02, 0.03, 0.08);
  return mix(low, top, t);
}

fn checkerColor(p: vec3f) -> vec3f {
  let cx = i32(floor(p.x));
  let cz = i32(floor(p.z));
  let isDark = (cx + cz) & 1;
  if (isDark == 0) {
    return vec3f(0.22, 0.26, 0.30);
  }
  return vec3f(0.12, 0.14, 0.17);
}

fn trace(ro0: vec3f, rd0: vec3f) -> vec3f {
  var ro = ro0;
  var rd = rd0;
  var throughput = vec3f(1.0, 1.0, 1.0);
  var color = vec3f(0.0, 0.0, 0.0);

  let sphereCenter = vec3f(0.0, 0.1 + 0.15 * sin(u.time * 0.6), 0.0);
  let maxBounceCount = min(i32(u.bounces), 4);

  for (var bounce = 0; bounce < 4; bounce = bounce + 1) {
    if (bounce >= maxBounceCount) {
      break;
    }

    let sphereT = raySphere(ro, rd, sphereCenter, u.sphereRadius);
    let planeT = rayPlane(ro, rd, u.floorY);

    var t = -1.0;
    var hitType = 0;

    if (sphereT > 0.0 && sphereT < u.maxDistance) {
      t = sphereT;
      hitType = 1;
    }

    if (planeT > 0.0 && planeT < u.maxDistance && (t < 0.0 || planeT < t)) {
      t = planeT;
      hitType = 2;
    }

    if (hitType == 0) {
      color = color + throughput * shadeSky(rd) * (0.4 + 0.6 * u.skyMix);
      break;
    }

    let p = ro + rd * t;
    var n = vec3f(0.0, 1.0, 0.0);
    var albedo = vec3f(0.4, 0.55, 0.9);
    var refl = 0.28;

    if (hitType == 1) {
      n = normalize(p - sphereCenter);
      albedo = vec3f(0.18, 0.36, 0.82);
      refl = 0.55;
    } else {
      n = vec3f(0.0, 1.0, 0.0);
      albedo = checkerColor(p * 0.8);
      refl = 0.12;
    }

    let l = normalize(u.lightPos - p);
    let diff = max(dot(n, l), 0.0);
    let spec = pow(max(dot(reflect(-l, n), -rd), 0.0), 36.0);
    let ambient = 0.1 + 0.25 * max(n.y, 0.0);

    let direct = albedo * (ambient + 0.9 * diff) + vec3f(0.9, 0.95, 1.0) * spec * 0.3;
    color = color + throughput * direct;

    throughput = throughput * mix(vec3f(0.35), albedo, refl);
    ro = p + n * 0.01;
    rd = reflect(rd, n);
  }

  return color;
}

@fragment
fn fs_main(@builtin(position) fragPos: vec4f) -> @location(0) vec4f {
  let fragCoord = fragPos.xy;
  let ndc = vec2f(
    (fragCoord.x / u.resolution.x) * 2.0 - 1.0,
    (fragCoord.y / u.resolution.y) * 2.0 - 1.0
  );

  let aspect = u.resolution.x / max(u.resolution.y, 1.0);
  let fov = radians(u.fovDeg);
  let scale = tan(0.5 * fov);

  let ro = vec3f(0.0, 0.7, 3.8);
  let target = vec3f(0.0, 0.15, 0.0);

  let forward = normalize(target - ro);
  let right = normalize(cross(vec3f(0.0, 1.0, 0.0), forward));
  let up = normalize(cross(forward, right));

  let rd = normalize(
    forward +
    right * (ndc.x * aspect * scale) +
    up * (ndc.y * scale)
  );

  var col = trace(ro, rd);
  col = vec3f(1.0) - exp(-col * u.exposure);
  col = pow(col, vec3f(0.4545));

  return vec4f(col, 1.0);
}
