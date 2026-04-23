// By Muhammad Ahmad
// AKA TheArchCoder
// Licensed under the MIT license.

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

#define PI 3.14159265358979323846

// Ambient Occlusion
int ambient_occlusion_steps = 6;
float ambient_occlusion_radius = 0.165;
float ambient_occlusion_darkness = 0.37;

float vignette_strength = 0.8;
float vignette_radius = 0.925;

// Glow
float glow_intensity = 0.8;
vec3 glow_color = vec3(1.0, 1.0, 1.0);
float glow_threshold = 10.0;
float glow_falloff = 0.9;
bool super_glow = false;
bool glow = true;

// Fog
vec3 fog_color = vec3(0.5, 0.6, 0.7);
float fog_density = 0.03;
float fog_falloff = 3.0;

// Shadows
float self_shadow_bias = 0.01;
float shadow_darkness = 0.2;
int shadow_steps = 32;
float shadow_softness = 64.0;
float min_step_size = 0.0;

// Lighting
float light_intensity = 3.6;
vec3 light1_position = vec3(10.0);
vec3 light2_position = vec3(-10.0);
vec3 light1_color = vec3(1.0, 1.0, 1.0);
vec3 light2_color = vec3(1.0, 1.0, 1.0);

// Rendering
int iterations = 10;
int max_steps = 120;
float ambient_light = 0.5;
float max_distance = 20.0;
float surface_distance = 0.003; // 0.00001
float raystep_multiplier = 1.0;

// Coloring
bool colors = true;
vec3 palette_color1 = vec3(1.0, 0.2, 0.0);
vec3 palette_color2 = vec3(0.0, 0.7, 1.0);
vec3 bg_color = vec3(0.0);

// Refraction
float refraction_intensity = 2.611;
float refraction_sharpness = 8.0;

// Fractal
float angle = 82.0;
vec4 rotation = vec4(0.0);
vec2 complex_mul(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

vec2 complex_div(vec2 a, vec2 b) {
    float denom = b.x * b.x + b.y * b.y;
    return vec2(
        (a.x * b.x + a.y * b.y) / denom,
        (a.y * b.x - a.x * b.y) / denom
    );
}

float complex_abs(vec2 z) { return length(z); }
float square(float n) { return n * n; }

float newton_sdf2d(vec2 z0) {
    const int nzero = 3;
    vec2 zeros[5];
    vec2 zerop[5];
    
    zeros[0] = vec2(1.0, 0.0);
    zeros[1] = vec2(-0.5, 0.866);
    zeros[2] = vec2(-0.5, -0.866);
    
    zerop[0] = vec2(1.0, 0.0);
    zerop[1] = vec2(1.0, 0.0);
    zerop[2] = vec2(1.0, 0.0);
    
    vec2 z = z0;
    vec2 dz = vec2(1.0, 0.0);
    float eps = 0.1;
    
    for (int k = 0; k < 30; k++) {
        for (int i = 0; i < nzero; i++) {
            float e = complex_abs(z - zeros[i]);
            if (e < eps) {
                return e * -log(e) / length(dz);
            }
        }
        
        vec2 sz = vec2(0.0, 0.0);
        vec2 sz2 = vec2(0.0, 0.0);
        
        for (int i = 0; i < 3; ++i) {
            vec2 d = z - zeros[i];
            sz += complex_div(zerop[i], d);
            sz2 += complex_div(zerop[i], complex_mul(d, d));
        }
        
        vec2 d = sz;
        z -= complex_div(vec2(1.0, 0.0), d);
        
        vec2 temp = complex_div(-sz2, complex_mul(d, d));
        dz = complex_mul(dz, temp + vec2(1.0, 0.0));
    }
    
    return 0.0;
}


// another method via rotation; float newton_sdf_rot(vec3 p) { return sqrt(square(newton_sdf2d(p.xy)) + newton_sdf2d(p.z)); }

vec2 newton_sdf(vec3 p) {
    float angle = 3.14159265 / 4.5;
    float theta = atan(p.z, p.x);
    float r = length(p.xz);
    theta = mod(theta + angle, 2.0 * angle) - angle;
    //p.xz = vec2(cos(theta), sin(theta)) * r;
    
    // xy yz
    // zx xy
    // yz zx
    float a = newton_sdf2d(p.xy);
    float b = newton_sdf2d(p.yz);
    
    return vec2(0.0, max(a, b));
}

vec3 ray_marcher(vec3 ro, vec3 rd) {
	float dfo = 0.0;
	float orbit_trap_distance;
	float total_marches = 0.0;

	for (int i = 0; i < max_steps; i++) {
		vec2 data = newton_sdf(ro + rd * dfo);
		float point_distance = data.y;
		dfo += point_distance * raystep_multiplier;
		total_marches += 1.0;

		if (abs(point_distance) < surface_distance || dfo > max_distance) {
			orbit_trap_distance = data.x;
			break;
		};
	}

	if (super_glow && dfo < max_distance) { total_marches = float(max_steps); }

	return vec3(dfo > max_distance ? 0.0 : orbit_trap_distance, dfo, total_marches);
}

float soft_shadow(vec3 p, vec3 light_pos, float k) {
	vec3 rd = normalize(light_pos - p);
	float res = 1.0;
	float ph = 1e20;
	float t = surface_distance + self_shadow_bias;

	for (int i = 0; i < shadow_steps; i++) {
		float h = newton_sdf(p + rd * t).y;

		if (h < surface_distance) {
			return 0.0;
		}

		float y = h * h / (2.0 * ph);
		float d = sqrt(h * h - y * y);
		res = min(res, k * d / max(0.0, t - y));
		ph = h;

		t += max(h, min_step_size);

		if (t >= max_distance) {
			break;
		}
	}

	return clamp(res, 0.0, 1.0);
}

vec3 get_light(vec3 p, vec3 rd, vec3 ro, vec3 light_pos, vec3 light_color, vec3 normal) {
	vec3 to_light = normalize(light_pos - p);
	float light = light_intensity * clamp(dot(to_light, normal), 0.05, 1.0);

	float shadow = soft_shadow(p, light_pos, shadow_softness);
	light *= max(shadow, shadow_darkness);
	vec3 reflection = reflect(to_light, normal);
	float specular = pow(max(dot(reflection, rd), 0.0), refraction_sharpness);
	light *= max(specular * refraction_intensity, 1.0);// + (1.0 - metallicness), metallic_darkness);

	return max(light_color * light, ambient_light);
}


vec3 calculate_normal(vec3 p) {
	float h = 0.000001;
	return normalize(vec3(
		newton_sdf(p + vec3(h, 0.0, 0.0)).y - newton_sdf(p - vec3(h, 0.0, 0.0)).y,
		newton_sdf(p + vec3(0.0, h, 0.0)).y - newton_sdf(p - vec3(0.0, h, 0.0)).y,
		newton_sdf(p + vec3(0.0, 0.0, h)).y - newton_sdf(p - vec3(0.0, 0.0, h)).y
	));
}

float calculate_ambient_occlusion(vec3 p, vec3 normal) {
	float occlusion = 0.0;
	float weight = 1.0 / float(ambient_occlusion_steps);

	for (int i = 0; i < ambient_occlusion_steps; i++) {
		float ao_scale = float(i + 1) / float(ambient_occlusion_steps);
		vec3 sample_point = p + normal * ao_scale * ambient_occlusion_radius;
		float d = newton_sdf(sample_point).y;
		occlusion += max(ambient_occlusion_radius - d, 0.0) * weight / ambient_occlusion_radius;
	}

	return 1.0 - clamp(occlusion, 0.0, 1.0);
}

vec3 render(vec3 ray_origin, vec3 ray_dir, vec2 screen_uv) {
	vec3 data = ray_marcher(ray_origin, ray_dir);
	float orbit_trap = data.x;
	float dfo = data.y;
	float total_marches = data.z;
	vec3 palette_color = mix(palette_color1, palette_color2, mix(0.0, orbit_trap, float(int(colors))));
	vec3 final_color;

	if (dfo >= max_distance) {
		float vignette = smoothstep(vignette_radius, vignette_radius - vignette_strength, length(screen_uv - vec2(0.5)));
		final_color = bg_color * vignette;
	} else {
    vec3 p = ray_origin + ray_dir * dfo;
    vec3 normal = calculate_normal(p);

    float ao = max(calculate_ambient_occlusion(p, normal), 0.0);
    vec3 light1 = get_light(p, ray_dir, ray_origin, light1_position, light1_color, normal);
    vec3 light2 = get_light(p, ray_dir, ray_origin, light2_position, light2_color, normal);

    float vignette = smoothstep(vignette_radius, vignette_radius - vignette_strength, length(screen_uv - vec2(0.5)));
    final_color = palette_color * ao * (light1 + light2) * vignette;
	}

	if (glow && float(total_marches) * raystep_multiplier > glow_threshold) {
		float final_glow_intensity = (glow_intensity - 0.2) * smoothstep(glow_threshold, 100.0, float(total_marches) * raystep_multiplier);
		vec3 final_glow_color = glow_color * 3.0;
		final_color += final_glow_color * pow(final_glow_intensity, glow_falloff);
	}

	float fog_distance = dfo < max_distance ? dfo : max_distance;
	float fog_amount = 1.0 - exp(-fog_density * fog_distance);
	final_color = mix(final_color, fog_color, pow(fog_amount, fog_falloff));

	return final_color;
}

mat3 setCamera( in vec3 ro, in vec3 ta, float cr )
{
	vec3 cw = normalize(ta-ro);
	vec3 cp = vec3(sin(cr), cos(cr),0.0);
	vec3 cu = normalize( cross(cw,cp) );
	vec3 cv =          ( cross(cu,cw) );
    return mat3( cu, cv, cw );
}

void mainImage( out vec4 fragColor, in vec2 fragCoord ) {
    vec2 uv = fragCoord.xy / uResolution.xy;
	float time = 15.9 + uTime;

    vec3 ta = vec3( 0.0, 0.0, 0.0 );
    vec3 ro = ta + vec3(5.0 * cos(time), 5.0 * sin(time*0.8), 5.0 * cos(time*0.8));
    mat3 ca = setCamera( ro, ta, 0.2 );

    vec2 p = (2.0*fragCoord-uResolution.xy)/uResolution.y;
    vec3 rd = ca * normalize(vec3(p, 4.5));
    vec3 col = render(ro, rd, uv);

    col = col * 3.0 / (2.5 + col);
    col = pow( col, vec3(0.4545) );
    
    fragColor = vec4(col, 1.0);
}

