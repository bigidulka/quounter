import { useState, useRef, DragEvent, useMemo } from "react";
import { Eye, EyeOff, GripVertical, ChevronDown, ChevronRight } from "lucide-react";
import { clsx } from "clsx";
import { ProviderModel, ModelSettings } from "../lib/modelsStore";

interface ModelsListProps {
  models: ProviderModel[];
  modelSettings: Record<string, ModelSettings>;
  onReorder: (modelIds: string[]) => void;
  onToggleEnabled: (modelId: string) => void;
}

const PROVIDER_COLORS: Record<string, string> = {
  openai: "#10A37F",
  antigravity: "#EC4899",
  anthropic: "#D97706",
  google: "#4285F4",
  claude: "#D97706",
  gemini: "#4285F4",
  codex: "#10A37F",
  copilot: "#238636",
  qwen: "#7C3AED",
  iflow: "#06B6D4",
};

function getProviderColor(provider: string): string {
  return PROVIDER_COLORS[provider.toLowerCase()] || "#6B7280";
}

function getProviderDisplayName(provider: string): string {
  const names: Record<string, string> = {
    openai: "OpenAI",
    antigravity: "Antigravity",
    anthropic: "Anthropic",
    google: "Google",
    claude: "Claude",
    gemini: "Gemini",
    codex: "Codex",
    copilot: "Copilot",
    qwen: "Qwen",
    iflow: "iFlow",
  };
  return names[provider.toLowerCase()] || provider;
}

interface ProviderGroupProps {
  provider: string;
  models: ProviderModel[];
  modelSettings: Record<string, ModelSettings>;
  onToggleEnabled: (modelId: string) => void;
  draggedId: string | null;
  dragOverId: string | null;
  onDragStart: (e: DragEvent<HTMLDivElement>, modelId: string) => void;
  onDragEnd: () => void;
  onDragEnter: (e: DragEvent<HTMLDivElement>, modelId: string) => void;
  onDragLeave: () => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDrop: (e: DragEvent<HTMLDivElement>, dropTargetId: string) => void;
}

function ProviderGroup({
  provider,
  models,
  modelSettings,
  onToggleEnabled,
  draggedId,
  dragOverId,
  onDragStart,
  onDragEnd,
  onDragEnter,
  onDragLeave,
  onDragOver,
  onDrop,
}: ProviderGroupProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const color = getProviderColor(provider);
  const enabledCount = models.filter(m => modelSettings[m.id]?.enabled !== false).length;

  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-neutral-800/50 transition-colors"
      >
        {isExpanded ? (
          <ChevronDown size={16} className="text-neutral-500" />
        ) : (
          <ChevronRight size={16} className="text-neutral-500" />
        )}
        <div
          className="w-3 h-3 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span className="font-medium">{getProviderDisplayName(provider)}</span>
        <span className="text-xs text-neutral-500 ml-auto">
          {enabledCount}/{models.length} enabled
        </span>
      </button>

      {isExpanded && (
        <div className="px-4 pb-4 space-y-2">
          {models.map((model) => {
            const settings = modelSettings[model.id] || { enabled: true, order: 999 };
            const isEnabled = settings.enabled;
            const isDragging = draggedId === model.id;
            const isDropTarget = dragOverId === model.id;

            return (
              <div
                key={model.id}
                draggable
                onDragStart={(e) => onDragStart(e, model.id)}
                onDragEnd={onDragEnd}
                onDragEnter={(e) => onDragEnter(e, model.id)}
                onDragLeave={onDragLeave}
                onDragOver={onDragOver}
                onDrop={(e) => onDrop(e, model.id)}
                className={clsx(
                  "group relative flex items-center gap-3 p-3 rounded-lg border transition-all cursor-move",
                  isDragging && "opacity-40 scale-95",
                  isDropTarget && "border-blue-500 bg-blue-500/10",
                  !isDragging && !isDropTarget && "border-neutral-800 hover:border-neutral-700 bg-neutral-800/30",
                  !isEnabled && "opacity-50"
                )}
              >
                {/* Drag Handle */}
                <div className="text-neutral-600 group-hover:text-neutral-400 transition-colors flex-shrink-0">
                  <GripVertical size={16} />
                </div>

                {/* Model Info */}
                <div className="flex-1 min-w-0">
                  <span className="font-mono text-sm truncate block">
                    {model.id}
                  </span>
                </div>

                {/* Toggle Button */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleEnabled(model.id);
                  }}
                  className={clsx(
                    "flex-shrink-0 p-1.5 rounded transition-all",
                    isEnabled
                      ? "text-green-400 hover:bg-green-500/20"
                      : "text-neutral-600 hover:bg-neutral-700"
                  )}
                  title={isEnabled ? "Disable model" : "Enable model"}
                >
                  {isEnabled ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>

                {/* Drop Indicator */}
                {isDropTarget && (
                  <div className="absolute inset-0 border-2 border-blue-500 rounded-lg pointer-events-none" />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ModelsList({ models, modelSettings, onReorder, onToggleEnabled }: ModelsListProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const dragCounter = useRef(0);

  // Group models by provider
  const groupedModels = useMemo(() => {
    const groups: Record<string, ProviderModel[]> = {};
    
    // Sort models by order first
    const sortedModels = [...models].sort((a, b) => {
      const orderA = modelSettings[a.id]?.order ?? 999;
      const orderB = modelSettings[b.id]?.order ?? 999;
      return orderA - orderB;
    });

    for (const model of sortedModels) {
      const provider = model.provider.toLowerCase();
      if (!groups[provider]) {
        groups[provider] = [];
      }
      groups[provider].push(model);
    }

    return groups;
  }, [models, modelSettings]);

  const sortedProviders = useMemo(() => {
    return Object.keys(groupedModels).sort((a, b) => {
      // Sort by number of models (desc), then alphabetically
      const countDiff = groupedModels[b].length - groupedModels[a].length;
      if (countDiff !== 0) return countDiff;
      return a.localeCompare(b);
    });
  }, [groupedModels]);

  const handleDragStart = (e: DragEvent<HTMLDivElement>, modelId: string) => {
    setDraggedId(modelId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", modelId);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
    dragCounter.current = 0;
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>, modelId: string) => {
    e.preventDefault();
    dragCounter.current++;
    if (draggedId && draggedId !== modelId) {
      setDragOverId(modelId);
    }
  };

  const handleDragLeave = () => {
    dragCounter.current--;
    if (dragCounter.current === 0) {
      setDragOverId(null);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, dropTargetId: string) => {
    e.preventDefault();
    dragCounter.current = 0;
    
    if (!draggedId || draggedId === dropTargetId) {
      setDragOverId(null);
      return;
    }

    // Get all models sorted by current order
    const allModels = [...models].sort((a, b) => {
      const orderA = modelSettings[a.id]?.order ?? 999;
      const orderB = modelSettings[b.id]?.order ?? 999;
      return orderA - orderB;
    });

    const draggedIndex = allModels.findIndex((m) => m.id === draggedId);
    const targetIndex = allModels.findIndex((m) => m.id === dropTargetId);

    if (draggedIndex === -1 || targetIndex === -1) {
      setDragOverId(null);
      return;
    }

    const newOrder = [...allModels];
    const [draggedItem] = newOrder.splice(draggedIndex, 1);
    newOrder.splice(targetIndex, 0, draggedItem);

    onReorder(newOrder.map((m) => m.id));
    setDragOverId(null);
  };

  if (models.length === 0) {
    return (
      <div className="text-center py-8 text-neutral-500 bg-neutral-900 rounded-lg border border-neutral-800">
        <p>No models available</p>
        <p className="text-sm mt-1">Models will appear here once loaded from the proxy</p>
      </div>
    );
  }

  const totalEnabled = models.filter(m => modelSettings[m.id]?.enabled !== false).length;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-neutral-400 px-1">
        <span>{models.length} models from {sortedProviders.length} providers</span>
        <span>{totalEnabled} enabled</span>
      </div>
      
      {sortedProviders.map((provider) => (
        <ProviderGroup
          key={provider}
          provider={provider}
          models={groupedModels[provider]}
          modelSettings={modelSettings}
          onToggleEnabled={onToggleEnabled}
          draggedId={draggedId}
          dragOverId={dragOverId}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        />
      ))}
    </div>
  );
}
