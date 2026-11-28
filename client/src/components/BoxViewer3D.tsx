import React, { useRef, useState, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Edges, Text, Center } from '@react-three/drei';
import * as THREE from 'three';
import { BoxType, PlacedItem } from '@boxfit/shared';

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
        <boxGeometry args={[item.dx, item.dy, item.dz]} />
        <meshStandardMaterial
          color={item.color}
          roughness={0.35}
          metalness={0.1}
          emissive={isHovered ? new THREE.Color(item.color) : new THREE.Color('#000000')}
          emissiveIntensity={isHovered ? 0.35 : 0}
        />
        <Edges
          scale={1}
          threshold={15}
          color={isHovered ? '#ffffff' : '#0f172a'}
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
          color="#d97706" // Warm Kraft cardboard tone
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
          color="#f8fafc"
          renderOrder={2}
        />
      </mesh>

      {/* Box Dimension Labels */}
      <Text
        position={[0, -H / 2 - 1.2, W / 2 + 1]}
        fontSize={1.4}
        color="#94a3b8"
        anchorX="center"
        anchorY="middle"
      >
        L: {L} cm
      </Text>
      <Text
        position={[L / 2 + 1.2, 0, W / 2 + 1]}
        fontSize={1.4}
        color="#94a3b8"
        anchorX="left"
        anchorY="middle"
      >
        H: {H} cm
      </Text>
      <Text
        position={[L / 2 + 1, -H / 2 - 1.2, 0]}
        rotation={[0, Math.PI / 2, 0]}
        fontSize={1.4}
        color="#94a3b8"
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
  fov = 42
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
  const cameraDistance = maxDimension * (isMobile ? 1.05 : 2.0);

  return (
    <div className={`relative w-full h-full bg-slate-950 rounded-xl overflow-hidden border border-slate-800 shadow-inner select-none ${className || 'min-h-[300px]'}`}>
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
        <color attach="background" args={['#090d16']} />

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
        <pointLight position={[0, -20, 0]} intensity={0.3} color="#6366f1" />

        {/* Floor Grid Helper */}
        <gridHelper
          args={[maxDimension * (isMobile ? 1.35 : 1.7), 16, '#1e293b', '#0f172a']}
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

      {/* Floating Tooltip for Hovered Item */}
      {hoveredItem && (
        <div className="absolute top-4 left-4 z-20 bg-slate-900/95 backdrop-blur border border-slate-700/80 text-white rounded-lg p-3 shadow-xl pointer-events-none max-w-xs animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center gap-2 mb-1.5">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
              style={{ backgroundColor: hoveredItem.color }}
            />
            <span className="font-bold text-sm text-white truncate">
              {hoveredItem.name}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-300">
            <div>
              <span className="text-slate-500">SKU:</span>{' '}
              <span className="font-mono text-slate-200">{hoveredItem.sku}</span>
            </div>
            <div>
              <span className="text-slate-500">Step:</span>{' '}
              <span className="font-semibold text-indigo-400">#{hoveredItem.stepOrder}</span>
            </div>
            <div>
              <span className="text-slate-500">Size:</span>{' '}
              <span>{hoveredItem.dx}×{hoveredItem.dz}×{hoveredItem.dy} cm</span>
            </div>
            <div>
              <span className="text-slate-500">Weight:</span>{' '}
              <span>{hoveredItem.weightKg} kg</span>
            </div>
          </div>
          <div className="flex gap-1.5 mt-2">
            {hoveredItem.fragile && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                Fragile (Top-Only)
              </span>
            )}
            {hoveredItem.uprightOnly && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                Upright (No Tilt)
              </span>
            )}
          </div>
        </div>
      )}

      {/* Bottom Hint */}
      <div className="absolute bottom-2.5 right-3 z-10 pointer-events-none text-[10px] text-slate-400 font-medium bg-slate-900/80 px-2 py-0.5 rounded-lg backdrop-blur border border-slate-800">
        {isMobile ? '👆 Rotirajte prstom za 3D' : 'Left Click: Rotate | Scroll: Zoom'}
      </div>
    </div>
  );
};
