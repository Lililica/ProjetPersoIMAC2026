out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSphereRadius;
uniform float uSphereHeight;
uniform float uSphereSpin;
uniform vec3 uLightPos;
uniform vec3 uBaseColor;
uniform vec3 uFloorColor;
uniform int uMaxSteps;
uniform float uHitEpsilon;
uniform float uMaxDistance;
uniform float uMinDistance;
uniform float uFogDensity;
uniform float uCameraZoom;
uniform float uUnionSmoothK;
uniform float uGridSpacing;

// Signed distance function for a sphere
float sdSphere(vec3 p, float r) {
    return length(p) - r;
}

// SDF for an infinite amount of spheres arranged in a grid pattern
float sdSphereGrid(vec3 p, float r, float spacing) {
    vec3 q = mod(p + 0.5 * spacing, spacing) - 0.5 * spacing;
    return length(q) - r;
}



// Sdf for Mandelbulb fractal
float sdMandelbulb(vec3 p) {
    vec3 z = p;
    float dr = 1.0;
    float r = 0.0;

    for (int i = 0; i < 20; ++i) {
        r = length(z);
        if (r > 2.0) break;

        // Convert to polar coordinates
        float theta = acos(z.z / r);
        float phi = atan(z.y, z.x);
        dr = pow(r, 7.0 - 1.0) * 7.0 * dr + 1.0;

        // Scale and rotate the point
        float zr = pow(r, 7.);
        theta *= 7.;
        phi *= 7.;

        // Convert back to Cartesian coordinates
        z = zr * vec3(sin(theta) * cos(phi), sin(theta) * sin(phi), cos(theta));
        z += p;
    }
    return 0.5 * log(r) * r / dr;
}


// Signed distance function for a box defined by half-sizes b
float sdBox(vec3 p, vec3 b) {
    vec3 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0);
}

// SDF for a fractal structure created by repeating a box pattern
float sdFractalBox(vec3 p, vec3 b, float spacing) {
    vec3 q = mod(p + 0.5 * spacing, spacing) - 0.5 * spacing;
    return sdBox(q, b);
}  


// Signed distance function for a plane defined by normal n and height h
float sdPlane(vec3 p, vec3 n, float h) {
    return dot(p, n) + h;
}

// Smooth union operation between two distance fields
float opUnionSmooth(float d1, float d2, float k) {
    float h = max(k - abs(d1 - d2), 0.0) / k;
    return min(d1, d2) - h * h * h * k * (1.0 / 6.0);
}

// Bending transformation that distorts the space for a given primitive
float opCheapBend( vec3 p )
{
    float k = uGridSpacing; // or some other amount
    float c = cos(k*p.x);
    float s = sin(k*p.x);
    mat2  m = mat2(c,-s,s,c);
    vec3  q = vec3(m*p.xy,p.z);
    return sdBox(q, vec3(0.3));
}

// Twisting transformation that rotates points around the Y-axis based on their height
float opTwist( vec3 p )
{
    float k = uGridSpacing; // or some other amount
    float c = cos(k*p.y);
    float s = sin(k*p.y);
    mat2  m = mat2(c,-s,s,c);
    vec3  q = vec3(m*p.xz,p.y);
    return sdBox(q, vec3(0.5));
}

float testDisplacement(vec3 p) {
    float angle = 10.0 * uTime + length(p) * 5.0;
    angle *= 1.;
    return 0.1 * sin(angle) * cos(angle ) * sin(angle);
}


// Combines a primitive SDF with a displacement function to create more complex shapes
float opDisplace( vec3 p )
{
    float d1 = sdBox(p, vec3(0.5));
    float d2 = testDisplacement(p);
    return d1+d2;
}

float gridDisplacement(vec3 p) {
    float angle = 10.0 * uTime + length(p) * 5.0;
    angle *= uSphereRadius;
    return 0.1 * sin(angle) * cos(angle ) * sin(angle);
}


// 2D rotation matrix for angle a
mat2 rot(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
}



// Scene definition combining a spinning sphere and a floor plane with smooth blending
float mapScene(vec3 p) {
    vec3 q = p;
    q.xz *= rot(uSphereSpin * uTime);

    float sphere = sdSphere(q - vec3(0.0, uSphereHeight, 0.0), uSphereRadius);
    // float floorPlane = sdPlane(p, vec3(0.0, 1.0, 0.0), 0.15);
    float grid = sdSphereGrid(q - vec3(0.0, uSphereHeight, 0.0), uSphereRadius * 0.5, uGridSpacing);
    float fractal = sdFractalBox(q, vec3(0.1), uGridSpacing * 0.5);
    float deform = opCheapBend(q);
    float twist = opTwist(q);
    float displaced = opDisplace(q);
    float gridDisplacement = grid + testDisplacement(q);

    // float blended = opUnionSmooth(sphere, grid, uUnionSmoothK);
    return gridDisplacement;
}

vec3 estimateNormal(vec3 p) {
    float eps = 0.001;
    vec2 e = vec2(eps, 0.0);
    return normalize(vec3(
        mapScene(p + e.xyy) - mapScene(p - e.xyy),
        mapScene(p + e.yxy) - mapScene(p - e.yxy),
        mapScene(p + e.yyx) - mapScene(p - e.yyx)
    ));
}

vec3 shade(vec3 p, vec3 rd) {
    vec3 n = estimateNormal(p);
    vec3 l = normalize(uLightPos - p);

    float diff = max(dot(n, l), 0.0);
    float spec = pow(max(dot(reflect(-l, n), -rd), 0.0), 48.0);

    vec3 base = uBaseColor;

    vec3 color = base * (0.2 + 0.8 * diff) + vec3(1.0) * spec * 0.35;
    return color;
}

vec3 getRayDirection(vec2 fragCoord, vec2 res, vec3 ro, vec3 target, float zoom) {
    vec2 uv = (fragCoord - 0.5 * res) / res.y;
    vec3 fwd = normalize(target - ro);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
    vec3 up = cross(fwd, right);
    return normalize(fwd * zoom + right * uv.x + up * uv.y);
}

void main() {
    vec2 fragCoord = gl_FragCoord.xy;

    vec3 ro = vec3(0.0, 0.45, 2.8);
    vec3 target = vec3(0.0, 0.25, 0.0);
    vec3 rd = getRayDirection(fragCoord, uResolution, ro, target, uCameraZoom);

    float t = uMinDistance;
    float d;
    bool hit = false;

    for (int i = 0; i < 256; ++i) {
        if (i >= uMaxSteps) {
            break;
        }
        vec3 p = ro + rd * t;
        d = mapScene(p);
        if (d < uHitEpsilon) {
            hit = true;
            break;
        }
        t += d;
        if (t > uMaxDistance) {
            break;
        }
    }

    vec3 col;
    if (hit) {
        vec3 p = ro + rd * t;
        col = shade(p, rd);
        float fog = exp(-uFogDensity * t * t);
        col = mix(vec3(0.95, 0.97, 1.0), col, fog);
    } else {
        vec2 uv = fragCoord / uResolution;
        col = mix(vec3(0.90, 0.96, 1.0), vec3(0.55, 0.76, 0.98), uv.y);
    }

    fragColor = vec4(pow(col, vec3(0.4545)), 1.0);
}
