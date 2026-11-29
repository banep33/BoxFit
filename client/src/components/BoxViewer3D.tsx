import React, { useRef, useState, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Edges, Text, Center } from '@react-three/drei';
import * as THREE from 'three';
import { BoxType, PlacedItem } from '@boxfit/shared';

const NO_EMISSION = new THREE.Color('#000000');

interface BoxViewer3DProps {
  box: BoxType;
  items: PlacedItem[];
  visibleStep: number;
  isExploded: boolean;
  isWireframe: boolean;
  hoveredItemId?: string | null;
  onHoverItem?: (id: string | null) => void;
  onSelectItem?: (item: PlacedItem) => void;
  cameraResetKey?: number;
  className?: string;
  fov?: number;
  /** Values above 1 move the camera closer. */
  zoom?: number;
}

// 3D Item Component with smooth placement lerp and highlight
const AnimatedItem: React.FC<{
  item: PlacedItem;
  box: BoxType;
  isLatest: boolean;
  isExploded: boolean;
  isHovered: boolean;
  onPointerOver: () => void;
  onPointerOut: () => void;
  onClick: () => void;
}> = ({
  item,
  box,
  isLatest,
  isExploded,
  isHovered,
  onPointerOver,
  onPointerOut,
  onClick
}) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const hoverEmission = useMemo(() => new THREE.Color(item.color), [item.color]);

  // Target coordinates centered inside box at (0, y, 0)
  const targetX = item.x + item.dx / 2 - box.lengthCm / 2;
  const targetZ = item.z + item.dz / 2 - box.widthCm / 2;

  // If exploded, push upward along Y axis
  const explodedOffset = isExploded ? (item.y / Math.max(1, box.heightCm)) * 12 + 2 : 0;
  const targetY = item.y + item.dy / 2 + explodedOffset;

  // Initial drop position for newly placed item
  const startY = useRef(isLatest ? targetY + 25 : targetY);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    // Smooth lerp downward into position
    startY.current = THREE.MathUtils.damp(startY.current, targetY, 14, delta);
    meshRef.current.position.y = startY.current;
  });

  return (
    <group position={[targetX, 0, targetZ]}>
      <mesh
        ref={meshRef}
        position={[0, startY.current, 0]}
        rotation={[0, item.rotationYRad || 0, 0]}
        onPointerOver={e => {
          e.stopPropagation();
          onPointerOver();
        }}
        onPointerOut={e => {
          e.stopPropagation();
          onPointerOut();
        }}
        onClick={e => {
          e.stopPropagation();
          onClick();
        }}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[item.bodyDx ?? item.dx, item.dy, item.bodyDz ?? item.dz]} />
        <meshStandardMaterial
          color={item.color}
          roughness={0.35}
          metalness={0.1}
          emissive={isHovered ? hoverEmission : NO_EMISSION}
          emissiveIntensity={isHovered ? 0.35 : 0}
        />
        <Edges
          scale={1}
          threshold={15}
          color={isHovered ? '#ffffff' : '#0A1220'}
          renderOrder={1}
        />

        {/* Label on top of item if large enough */}
        {item.dx >= 8 && item.dz >= 8 && (
          <Text
            position={[0, item.dy / 2 + 0.05, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            fontSize={Math.min(item.dx, item.dz) * 0.16}
            color="#ffffff"
            anchorX="center"
            anchorY="middle"
            maxWidth={item.dx * 0.85}
          >
            {item.sku}
          </Text>
        )}
      </mesh>
    </group>
  );
};

// Outer Carton Outline & Semi-transparent Walls
const CartonBox: React.FC<{
  box: BoxType;
  isWireframe: boolean;
}> = ({ box, isWireframe }) => {
  const { lengthCm: L, heightCm: H, widthCm: W } = box;

  return (
    <group position={[0, H / 2, 0]}>
      {/* Box walls (semi-transparent) */}
      <mesh>
        <boxGeometry args={[L, H, W]} />
        <meshStandardMaterial
          color="#B47E3D" // Kraft cardboard tone
          transparent
          opacity={isWireframe ? 0.04 : 0.16}
          roughness={0.9}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
        {/* Contrast Edges */}
        <Edges
          scale={1}
          threshold={15}
          color="#DDB88A"
          renderOrder={2}
        />
      </mesh>

      {/* Box Dimension Labels */}
      <Text
        position={[0, -H / 2 - 1.2, W / 2 + 1]}
        fontSize={1.4}
        color="#AEB9CC"
        anchorX="center"
        anchorY="middle"
      >
        L: {L} cm
      </Text>
      <Text
        position={[L / 2 + 1.2, 0, W / 2 + 1]}
        fontSize={1.4}
        color="#AEB9CC"
        anchorX="left"
        anchorY="middle"
      >
        H: {H} cm
      </Text>
      <Text
        position={[L / 2 + 1, -H / 2 - 1.2, 0]}
        rotation={[0, Math.PI / 2, 0]}
        fontSize={1.4}
        color="#AEB9CC"
        anchorX="center"
        anchorY="middle"
      >
        W: {W} cm
      </Text>
    </group>
  );
};

export const BoxViewer3D: React.FC<BoxViewer3DProps> = ({
  box,
  items,
  visibleStep,
  isExploded,
  isWireframe,
  hoveredItemId,
  onHoverItem,
  onSelectItem,
  cameraResetKey = 0,
  className,
  fov = 42,
  zoom = 1
}) => {
  // Sort items by stepOrder
  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => a.stepOrder - b.stepOrder);
  }, [items]);

  // Items to display up to visibleStep
  const renderedItems = sortedItems.slice(0, visibleStep);

  const hoveredItem = useMemo(() => {
    return items.find(it => it.instanceId === hoveredItemId) || null;
  }, [items, hoveredItemId]);

  const maxDimension = Math.max(box.lengthCm, box.heightCm, box.widthCm);
  const isMobile = fov >= 48;
  const cameraDistance = (maxDimension * (isMobile ? 1.05 : 2.0)) / zoom;

  return (
    <div className={`relative w-full h-full bg-bay overflow-hidden select-none ${className || 'min-h-[300px]'}`}>
      {/* 3D Canvas */}
      <Canvas
        key={cameraResetKey}
        camera={{
          position: [
            cameraDistance * (isMobile ? 0.72 : 0.9),
            cameraDistance * (isMobile ? 0.65 : 0.75),
            cameraDistance * (isMobile ? 0.85 : 1.05)
          ],
          fov: isMobile ? 54 : fov
        }}
        shadows
        gl={{ antialias: true, alpha: false }}
      >
        <color attach="background" args={['#0A1220']} />

        {/* Studio Lighting */}
        <ambientLight intensity={1.2} />
        <directionalLight
          position={[40, 60, 40]}
          intensity={1.8}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-30, 40, -30]} intensity={0.6} />
        <pointLight position={[0, -20, 0]} intensity={0.3} color="#2E5BFF" />

        {/* Floor Grid Helper */}
        <gridHelper
          args={[maxDimension * (isMobile ? 1.35 : 1.7), 16, '#24324B', '#141F33']}
          position={[0, -0.05, 0]}
        />

        {/* Orbit Controls */}
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.06}
          minDistance={maxDimension * 0.3}
          maxDistance={maxDimension * 3.5}
          target={[0, box.heightCm * 0.42, 0]}
        />

        <group>
          {/* Outer Carton */}
          <CartonBox box={box} isWireframe={isWireframe} />

          {/* Render Packed Items */}
          {renderedItems.map((item, idx) => {
            const isLatest = idx === renderedItems.length - 1;
            const isHovered = item.instanceId === hoveredItemId;
            return (
              <AnimatedItem
                key={item.instanceId}
                item={item}
                box={box}
                isLatest={isLatest}
                isExploded={isExploded}
                isHovered={isHovered}
                onPointerOver={() => onHoverItem?.(item.instanceId)}
                onPointerOut={() => onHoverItem?.(null)}
                onClick={() => onSelectItem && onSelectItem(item)}
              />
            );
          })}
        </group>
      </Canvas>

      {/* Hover readout */}
      {hoveredItem && (
        <div className="absolute top-3 left-3 z-20 w-[240px] max-w-[calc(100%-24px)] bg-bay-2/95 backdrop-blur border border-bay-line text-white rounded-ctl p-3 shadow-lift pointer-events-none animate-pop-in">
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-[3px] shrink-0 ring-1 ring-white/25"
              style={{ backgroundColor: hoveredItem.color }}
            />
            <span className="font-semibold text-small truncate">{hoveredItem.name}</span>
            <span className="ml-auto text-micro font-semibold text-cobalt-300 tabular-nums">#{hoveredItem.stepOrder}</span>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 mt-2 text-caption">
            <dt className="text-bay-text">SKU</dt>
            <dd className="text-white truncate">{hoveredItem.sku}</dd>
            <dt className="text-bay-text">Size</dt>
            <dd className="text-white tabular-nums">{hoveredItem.bodyDx ?? hoveredItem.dx} × {hoveredItem.bodyDz ?? hoveredItem.dz} × {hoveredItem.dy} cm</dd>
            <dt className="text-bay-text">Weight</dt>
            <dd className="text-white tabular-nums">{hoveredItem.weightKg} kg</dd>
          </dl>
          {(hoveredItem.fragile || hoveredItem.uprightOnly) && (
            <div className="flex gap-1.5 mt-2">
              {hoveredItem.fragile && (
                <span className="chip bg-warn-500/15 text-[#FCD34D] ring-1 ring-inset ring-warn-500/30">Fragile, top only</span>
              )}
              {hoveredItem.uprightOnly && (
                <span className="chip bg-cobalt-500/15 text-cobalt-200 ring-1 ring-inset ring-cobalt-500/30">Upright, no tilt</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Interaction hint */}
      <div className="absolute bottom-2.5 right-2.5 z-10 pointer-events-none text-micro text-bay-text bg-bay/80 px-2 py-1 rounded-chip backdrop-blur border border-bay-line">
        {isMobile ? 'Drag to rotate' : 'Drag to rotate · scroll to zoom'}
      </div>
    </div>
  );
};
