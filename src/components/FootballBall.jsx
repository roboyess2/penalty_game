import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const MODEL_PATH = '/models/football.glb';
// 4π radians за 0,52 секунды — та же скорость, что у прежней CSS-анимации.
const ROTATION_SPEED = (Math.PI * 4) / 0.52;

function FootballModel({ isSpinning }) {
  const rotationRef = useRef(null);
  const { scene } = useGLTF(MODEL_PATH);

  // Нормализуем размер и центрируем модель, потому что GLB-файлы
  // часто экспортируются с разными масштабом и точкой начала координат.
  const centeredModel = useMemo(() => {
    const model = scene.clone(true);
    const wrapper = new THREE.Group();
    wrapper.add(model);

    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);

    model.position.sub(center);
    if (maxDimension > 0) {
      wrapper.scale.setScalar(1.45 / maxDimension);
    }

    model.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });

    return wrapper;
  }, [scene]);

  useFrame((_, delta) => {
    if (isSpinning && rotationRef.current) {
      // Вращение не сбрасывается при переходе spin -> flight:
      // меняется только позиция внешнего HTML-элемента мяча.
      rotationRef.current.rotation.x += ROTATION_SPEED * delta;
    }
  });

  return (
    <group ref={rotationRef}>
      <primitive object={centeredModel} />
    </group>
  );
}

export default function FootballBall({ isSpinning }) {
  return (
    <Canvas
      className="ball-canvas"
      camera={{ position: [0, 0, 3.2], fov: 32 }}
      gl={{ alpha: true, antialias: true }}
      dpr={[1, 2]}
    >
      <ambientLight intensity={1.35} />
      <directionalLight position={[2, 3, 4]} intensity={2.1} />
      <directionalLight position={[-3, -1, -2]} intensity={0.65} />
      <FootballModel isSpinning={isSpinning} />
    </Canvas>
  );
}

useGLTF.preload(MODEL_PATH);
