import React from 'react';
import { Play, Pause, ChevronLeft, ChevronRight, Layers, Eye, RotateCcw } from 'lucide-react';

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
  return (
    <div className="bg-slate-900/90 backdrop-blur border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-white">
      {/* Play/Pause & Step Buttons */}
      <div className="flex items-center gap-2">
        <button
          onClick={onTogglePlay}
          className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          title={isPlaying ? 'Pause animation' : 'Play packing animation'}
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <button
          onClick={() => onStepChange(Math.max(1, currentStep - 1))}
          disabled={currentStep <= 1}
          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="Previous step"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          onClick={() => onStepChange(Math.min(totalSteps, currentStep + 1))}
          disabled={currentStep >= totalSteps}
          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="Next step"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <span className="text-xs font-semibold px-2 text-slate-300">
          Step {currentStep} / {totalSteps}
        </span>
      </div>

      {/* Range Slider */}
      <div className="flex-1 min-w-[150px] max-w-[280px]">
        <input
          type="range"
          min={1}
          max={totalSteps || 1}
          value={currentStep}
          onChange={e => onStepChange(parseInt(e.target.value, 10))}
          className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
        />
      </div>

      {/* View Toggles */}
      <div className="flex items-center gap-2">
        <button
          onClick={onToggleExploded}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            isExploded
              ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300'
              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
          }`}
          title="Separate vertical layers to inspect inner placement"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Exploded</span>
        </button>

        <button
          onClick={onToggleWireframe}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            isWireframe
              ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300'
              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
          }`}
          title="Toggle carton X-Ray transparent wireframe"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>X-Ray</span>
        </button>

        <button
          onClick={onResetCamera}
          className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
          title="Reset Camera Angle"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
