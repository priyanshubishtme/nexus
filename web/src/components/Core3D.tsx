/**
 * The NEXUS AI core: a procedural, shader-driven energy sphere with orbiting
 * rings and a particle halo. It follows the cursor, swells with system activity
 * (navigation, commands, saves) and with microphone level while listening.
 * Falls back to a CSS orb in low-performance or no-WebGL environments.
 */
import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useApp, useLowPerf, useMotion } from '../lib/store.ts';

const vertex = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
varying vec3 vNormal;
varying vec3 vView;
varying float vNoise;
// 3D simplex-ish hash noise (cheap)
vec3 hash(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return -1.0 + 2.0*fract(sin(p)*43758.5453123); }
float noise(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); vec3 u=f*f*(3.0-2.0*f);
  return mix(mix(mix(dot(hash(i+vec3(0,0,0)),f-vec3(0,0,0)),dot(hash(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(hash(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(hash(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(hash(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(hash(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(hash(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(hash(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
void main(){
  float n = noise(position * 1.6 + uTime * 0.35);
  vNoise = n;
  vec3 p = position + normal * n * (0.12 + uEnergy * 0.18);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const fragment = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uColor2;
uniform float uEnergy;
uniform float uLight;
varying vec3 vNormal;
varying vec3 vView;
varying float vNoise;
void main(){
  float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.2);
  vec3 col = mix(uColor2, uColor, smoothstep(-0.3, 0.5, vNoise));
  float core = 0.18 + 0.25 * uEnergy;
  vec3 c = col * (fres * (1.2 + uEnergy) + core) * (0.6 + uLight * 0.8);
  gl_FragColor = vec4(c, clamp(fres + core, 0.0, 1.0));
}`;

function hexToVec(hex: string) {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
}

function Orb({ level }: { level?: { current: number } }) {
  const accent = useApp((s) => s.settings.accent);
  const accent2 = useApp((s) => s.settings.secondary);
  const light = useApp((s) => s.settings.lighting);
  const motionLevel = useMotion();
  const group = useRef<THREE.Group>(null);
  const shell = useRef<THREE.Mesh>(null);
  const ring1 = useRef<THREE.Mesh>(null);
  const ring2 = useRef<THREE.Mesh>(null);
  const points = useRef<THREE.Points>(null);
  const energy = useRef(0);
  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uEnergy: { value: 0 }, uColor: { value: hexToVec(accent) }, uColor2: { value: hexToVec(accent2) }, uLight: { value: light } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  uniforms.uColor.value = hexToVec(accent);
  uniforms.uColor2.value = hexToVec(accent2);
  uniforms.uLight.value = light;

  const particles = useMemo(() => {
    const n = 900;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 1.9 + Math.random() * 1.6;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      arr[i * 3] = r * Math.sin(ph) * Math.cos(th);
      arr[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th) * 0.6;
      arr[i * 3 + 2] = r * Math.cos(ph);
    }
    return arr;
  }, []);

  useFrame((state, dt) => {
    const speed = motionLevel === 'off' ? 0 : motionLevel === 'subtle' ? 0.35 : 1;
    const activity = useApp.getState().coreActivity;
    if (activity > 0) useApp.setState({ coreActivity: Math.max(0, activity - dt * 1.5) });
    const target = Math.min(1.5, activity * 0.5 + (level?.current ?? 0) * 2);
    energy.current += (target - energy.current) * Math.min(1, dt * 6);
    uniforms.uTime.value += dt * speed;
    uniforms.uEnergy.value = energy.current;
    if (group.current) {
      const { x, y } = state.pointer;
      group.current.rotation.y += (x * 0.5 - group.current.rotation.y) * 0.04;
      group.current.rotation.x += (-y * 0.35 - group.current.rotation.x) * 0.04;
      const s = 1 + energy.current * 0.08;
      group.current.scale.setScalar(s);
    }
    if (shell.current) shell.current.rotation.y += dt * 0.15 * speed;
    if (ring1.current) ring1.current.rotation.z += dt * 0.4 * speed * (1 + energy.current);
    if (ring2.current) ring2.current.rotation.z -= dt * 0.25 * speed * (1 + energy.current);
    if (points.current) points.current.rotation.y += dt * 0.03 * speed;
  });

  return (
    <group ref={group}>
      <mesh>
        <icosahedronGeometry args={[1, 48]} />
        <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={shell}>
        <icosahedronGeometry args={[1.35, 2]} />
        <meshBasicMaterial color={accent} wireframe transparent opacity={0.12 + light * 0.1} />
      </mesh>
      <mesh ref={ring1} rotation={[Math.PI / 2.3, 0, 0]}>
        <torusGeometry args={[1.75, 0.006, 8, 160]} />
        <meshBasicMaterial color={accent} transparent opacity={0.7} />
      </mesh>
      <mesh ref={ring2} rotation={[Math.PI / 1.8, 0.4, 0]}>
        <torusGeometry args={[2.05, 0.004, 8, 160, Math.PI * 1.4]} />
        <meshBasicMaterial color={accent2} transparent opacity={0.6} />
      </mesh>
      <points ref={points}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[particles, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.018} color={accent} transparent opacity={0.65} sizeAttenuation depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>
    </group>
  );
}

export function CoreFallback({ size = 220 }: { size?: number }) {
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} aria-hidden>
      <div className="absolute inset-[18%] rounded-full nx-pulse" style={{ background: 'radial-gradient(circle, #e0fbff 0%, var(--nx-accent) 35%, transparent 70%)', filter: 'blur(2px)' }} />
      <div className="absolute inset-[6%] rounded-full border border-accent/40 nx-spin-slow" style={{ borderStyle: 'dashed' }} />
      <div className="absolute inset-0 rounded-full border border-accent-2/30" />
    </div>
  );
}

export function Core3D({ className, level, size = 320 }: { className?: string; level?: { current: number }; size?: number }) {
  const low = useLowPerf();
  if (low) {
    return (
      <div className={className} style={{ height: size }}>
        <div className="grid place-items-center h-full">
          <CoreFallback size={size * 0.7} />
        </div>
      </div>
    );
  }
  return (
    <div className={className} style={{ height: size }} aria-hidden>
      <Canvas camera={{ position: [0, 0, 5.2], fov: 45 }} dpr={[1, 1.75]} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
        <Orb level={level} />
      </Canvas>
    </div>
  );
}
