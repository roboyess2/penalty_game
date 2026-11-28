import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const VIEW_WIDTH = 12.8;
const VIEW_HEIGHT = 6.4;
const MODEL_PATH = '/models/football-gate.glb';

// Равномерный масштаб модели для заполнения игрового поля;
// исходные пропорции GLB не искажаются.
const MODEL_SCALE = 1.3;

// Новая модель уже ориентирована правильно для Three.js:
// X — ширина ворот, Y — высота, Z — глубина. Дополнительный поворот не нужен.
const NET_NODE_MARKER = 'ngon002_rope_0';

function belongsToNet(object) {
  let current = object;

  while (current) {
    if (current.name?.toLowerCase().includes(NET_NODE_MARKER)) {
      return true;
    }
    current = current.parent;
  }

  return false;
}

function prepareGoalModel(sourceScene) {
  const model = sourceScene.clone(true);
  const netParts = [];

  model.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const min = bounds.min.clone();
  const size = bounds.getSize(new THREE.Vector3());

  model.traverse((object) => {
    if (!object.isMesh) return;

    object.geometry = object.geometry.clone();
    object.material = Array.isArray(object.material)
      ? object.material.map((material) => material.clone())
      : object.material.clone();

    object.castShadow = true;
    object.receiveShadow = true;

    if (!belongsToNet(object)) return;

    const geometry = object.geometry;
    const sourcePosition = geometry.getAttribute('position');

    // GLB может хранить POSITION как InterleavedBufferAttribute.
    // У него нет setUsage(), а его array содержит данные сразу нескольких
    // атрибутов (POSITION/NORMAL/TANGENT и т. д.). Для деформации сетки
    // создаём отдельный обычный BufferAttribute только с координатами вершин.
    const position = new THREE.BufferAttribute(
      new Float32Array(sourcePosition.count * 3),
      3,
    );

    for (let index = 0; index < sourcePosition.count; index += 1) {
      position.setXYZ(
        index,
        sourcePosition.getX(index),
        sourcePosition.getY(index),
        sourcePosition.getZ(index),
      );
    }

    position.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);

    // Удаляем исходные normals: они могут разделять interleaved-буфер
    // с исходным POSITION. Three.js создаст отдельный BufferAttribute
    // нормалей при первом computeVertexNormals().
    geometry.deleteAttribute('normal');

    // Сохраняем исходную геометрию и координаты каждой вершины
    // в локальной системе модели, чтобы сетка всегда возвращалась
    // в исходную форму после завершения удара.
    const base = new Float32Array(position.array);
    const modelXY = new Float32Array(position.count * 2);
    const edgeWeights = new Float32Array(position.count);

    object.updateWorldMatrix(true, false);

    const vertex = new THREE.Vector3();
    for (let index = 0; index < position.count; index += 1) {
      vertex.fromBufferAttribute(position, index);
      vertex.applyMatrix4(object.matrixWorld);

      const modelX = vertex.x;
      const modelY = vertex.y;
      modelXY[index * 2] = modelX;
      modelXY[index * 2 + 1] = modelY;

      const u = THREE.MathUtils.clamp(
        (modelX - min.x) / size.x,
        0,
        1,
      );
      const v = THREE.MathUtils.clamp(
        (modelY - min.y) / size.y,
        0,
        1,
      );
      edgeWeights[index] = Math.pow(
        Math.max(0, Math.sin(Math.PI * u) * Math.sin(Math.PI * v)),
        0.38,
      );
    }

    // Переводим смещение назад по оси Z модели в локальные координаты
    // конкретной сетчатой детали. Учитываются все повороты/масштабы узлов GLB.
    const inverseWorld = object.matrixWorld.clone().invert();
    const localDepthDirection = new THREE.Vector3(0, 0, 1)
      .applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverseWorld));

    object.frustumCulled = false;

    netParts.push({
      mesh: object,
      geometry,
      base,
      modelXY,
      edgeWeights,
      localDepthDirection,
    });
  });

  return { model, netParts, bounds: { min, size, center } };
}

function ImportedGoal({ impact }) {
  const { scene } = useGLTF(MODEL_PATH);
  const impactRef = useRef(null);

  const prepared = useMemo(() => prepareGoalModel(scene), [scene]);

  const centeredPosition = useMemo(() => ([
    -prepared.bounds.center.x * MODEL_SCALE,
    -prepared.bounds.center.y * MODEL_SCALE,
    -prepared.bounds.center.z * MODEL_SCALE,
  ]), [prepared]);

  useEffect(() => {
    const restoreNet = () => {
      prepared.netParts.forEach(({ geometry, base }) => {
        const position = geometry.getAttribute('position');
        position.array.set(base);
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
      });
    };

    if (!impact) {
      impactRef.current = null;
      restoreNet();
      return undefined;
    }

    // Переводим координаты шести HTML-точек в систему координат GLB.
    // Модель центрирована и имеет равномерный масштаб MODEL_SCALE.
    const sceneX = ((impact.targetX / 100) - 0.5) * VIEW_WIDTH;
    const sceneY = (0.5 - impact.targetY / 100) * VIEW_HEIGHT;

    const modelX = prepared.bounds.center.x + sceneX / MODEL_SCALE;
    const modelY = prepared.bounds.center.y + sceneY / MODEL_SCALE;

    impactRef.current = {
      id: impact.id,
      modelX,
      modelY,
      startedAt: null,
    };

    return undefined;
  }, [impact?.id, prepared]);

  useFrame(({ clock }) => {
    const activeImpact = impactRef.current;
    if (!activeImpact) return;

    if (activeImpact.startedAt === null) {
      activeImpact.startedAt = clock.elapsedTime;
    }

    const elapsed = clock.elapsedTime - activeImpact.startedAt;
    const duration = 1.7;

    if (elapsed >= duration) {
      prepared.netParts.forEach(({ geometry, base }) => {
        const position = geometry.getAttribute('position');
        position.array.set(base);
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
      });

      impactRef.current = null;
      return;
    }

    prepared.netParts.forEach(({ geometry, base, modelXY, edgeWeights, localDepthDirection }) => {
      const position = geometry.getAttribute('position');

      for (let index = 0; index < position.count; index += 1) {
        const offset = index * 3;
        const x = modelXY[index * 2];
        const y = modelXY[index * 2 + 1];

        const dx = x - activeImpact.modelX;
        const dy = y - activeImpact.modelY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // Волна доходит до удалённых участков сетки с небольшой задержкой.
        const localTime = elapsed - distance / 4.2;
        if (localTime <= 0) {
          position.array[offset] = base[offset];
          position.array[offset + 1] = base[offset + 1];
          position.array[offset + 2] = base[offset + 2];
          continue;
        }

        const radial = Math.exp(-(distance * distance) / (2 * 1.05 * 1.05));

        // Края сетки закреплены у каркаса; вес закрепления рассчитан при загрузке.
        const anchoredEdge = edgeWeights[index];
        const damping = Math.exp(-localTime * 2.65);
        const wave = Math.sin(localTime * 18.5);
        const displacement = -0.72 * radial * anchoredEdge * wave * damping;

        // Отрицательный Z — прогиб сетки вглубь ворот.
        position.array[offset] = base[offset] + localDepthDirection.x * displacement;
        position.array[offset + 1] = base[offset + 1] + localDepthDirection.y * displacement;
        position.array[offset + 2] = base[offset + 2] + localDepthDirection.z * displacement;
      }

      position.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    });
  });

  return (
    <group scale={MODEL_SCALE} position={centeredPosition}>
      <primitive object={prepared.model} />
    </group>
  );
}

function GoalScene({ impact }) {
  return (
    <>
      <ambientLight intensity={1.45} />
      <directionalLight position={[-4, 6, 8]} intensity={2.0} />
      <directionalLight position={[4, 1, -4]} intensity={0.85} />
      <ImportedGoal impact={impact} />
    </>
  );
}

export default function Goal3D({ impact }) {
  return (
    <Canvas
      className="goal-canvas"
      orthographic
      camera={{
        position: [0, 3.5, 12],
        left: -VIEW_WIDTH / 2,
        right: VIEW_WIDTH / 2,
        top: VIEW_HEIGHT / 2,
        bottom: -VIEW_HEIGHT / 2,
        near: 0.1,
        far: 50,
      }}
      gl={{ alpha: true, antialias: true }}
      dpr={[1, 1.75]}
      onCreated={({ gl, camera }) => {
        gl.setClearColor('#000000', 0);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
      }}
    >
      <GoalScene impact={impact} />
    </Canvas>
  );
}

useGLTF.preload(MODEL_PATH);
