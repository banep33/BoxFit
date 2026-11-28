import React from 'react';
import { Play, Pause, ChevronLeft, ChevronRight, Layers, ScanEye, RotateCcw } from 'lucide-react';

interface StepControlsProps {
  currentStep: number;
  totalSteps: number;
  isPlaying: boolean;
  isExploded: boolean;
  isWireframe: boolean;
  onStepChange: (step: number) => void;
  onTogglePlay: () => void;
  onToggleExploded: () => void;
  onToggleWireframe: () => void;
  onResetCamera: () => void;
}

/** Transport bar docked to the bottom edge of the 3D bay. */
export const StepControls: React.FC<StepControlsProps> = ({
  currentStep,
  totalSteps,
  isPlaying,
  isExploded,
  isWireframe,
  onStepChange,
  onTogglePlay,
  onToggleExploded,
  onToggleWireframe,
  onResetCamera
}) => {
  const progress = totalSteps > 1 ? ((currentStep - 1) / (totalSteps - 1)) * 100 : 100;

  return (
    <div className="bg-bay-2 border-t border-bay-line px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2.5 text-white">
      <div className="flex items-center gap-1.5">
        <button
          onClick={onTogglePlay}
          className="w-9 h-9 rounded-full bg-cobalt-500 hover:bg-cobalt-400 text-white flex items-center justify-center transition-colors cursor-pointer"
          title={isPlaying ? 'Pause packing animation' : 'Play packing animation'}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <button
          onClick={() => onStepChange(Math.max(1, currentStep - 1))}
          disabled={currentStep <= 1}
          className="bay-btn w-9 px-0"
          title="Previous step"
          aria-label="Previous step"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={() => onStepChange(Math.min(totalSteps, currentStep + 1))}
          disabled={currentStep >= totalSteps}
          className="bay-btn w-9 px-0"
          title="Next step"
          aria-label="Next step"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Step scrubber */}
      <div className="flex items-center gap-3 flex-1 min-w-[180px] order-last sm:order-none basis-full sm:basis-auto">
        <span className="text-caption text-bay-text tabular-nums shrink-0">
          Step <span className="text-white font-semibold">{currentStep}</span> / {totalSteps}
        </span>
        <input
          type="range"
          min={1}
          max={totalSteps || 1}
          value={currentStep}
          onChange={e => onStepChange(parseInt(e.target.value, 10))}
          aria-label="Packing step"
          className="flex-1 h-1.5 rounded-full appearance-none cursor-pointer"
          style={{
            background: `linear-gradient(90deg, oklch(var(--cobalt-500)) ${progress}%, oklch(var(--bay-line)) ${progress}%)`
          }}
        />
      </div>

      <div className="flex items-center gap-1.5 ml-auto">
        <button
          onClick={onToggleExploded}
          data-testid="toggle-exploded"
          data-active={isExploded}
          aria-pressed={isExploded}
          aria-label="Exploded view"
          className="bay-btn px-2.5 sm:px-3"
          title="Separate vertical layers to inspect inner placement"
        >
          <Layers className="w-4 h-4" />
          <span className="hidden sm:inline">Exploded</span>
        </button>
        <button
          onClick={onToggleWireframe}
          data-testid="toggle-xray"
          data-active={isWireframe}
          aria-pressed={isWireframe}
          aria-label="X-ray view"
          className="bay-btn px-2.5 sm:px-3"
          title="Make carton walls see-through"
        >
          <ScanEye className="w-4 h-4" />
          <span className="hidden sm:inline">X-ray</span>
        </button>
        <button onClick={onResetCamera} data-testid="reset-camera" className="bay-btn w-9 px-0" title="Reset camera angle" aria-label="Reset camera">
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
