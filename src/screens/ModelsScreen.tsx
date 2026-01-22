import { useEffect, useState, useMemo } from "react";
import { useAppStore } from "../lib/store";
import { useModelsStore, ProviderModel } from "../lib/modelsStore";
import { RefreshCw, Loader2, Box, Eye, EyeOff, GripVertical } from "lucide-react";
import { fetchAvailableModels } from "../lib/api";
import { ProviderIcon, getProviderDisplayName, getProviderColor } from "../components/ProviderIcon";
import { clsx } from "clsx";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

export function ModelsScreen() {
  const { proxyStatus } = useAppStore();
  const modelsStore = useModelsStore();
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const loadModels = async () => {
    if (!proxyStatus.running) return;

    modelsStore.setLoading(true);
    try {
      const models = await fetchAvailableModels();
      console.log(`[ModelsScreen] Fetched ${models.length} models from API`);
      console.log('[ModelsScreen] Raw API response sample:', models.slice(0, 3));
      
      const modelsWithKeys = models.map((m: any) => ({
        id: m.id,
        name: m.id,
        provider: m.owned_by,
        created: m.created,
        uniqueKey: `${m.owned_by}:${m.id}`,
      }));
      
      console.log('[ModelsScreen] Models with unique keys:', modelsWithKeys.length);
      console.log('[ModelsScreen] Sample models:', modelsWithKeys.slice(0, 5));
      
      const uniqueKeys = new Set(modelsWithKeys.map(m => m.uniqueKey));
      console.log('[ModelsScreen] Unique keys count:', uniqueKeys.size);
      
      if (uniqueKeys.size !== modelsWithKeys.length) {
        console.warn('[ModelsScreen] DUPLICATE KEYS DETECTED!');
        const keyCount = new Map<string, number>();
        modelsWithKeys.forEach(m => {
          keyCount.set(m.uniqueKey, (keyCount.get(m.uniqueKey) || 0) + 1);
        });
        const duplicates = Array.from(keyCount.entries()).filter(([, count]) => count > 1);
        console.warn('[ModelsScreen] Duplicates:', duplicates);
      }
      
      modelsStore.setAvailableModels(modelsWithKeys);
    } catch (e) {
      console.error("Failed to fetch models:", e);
    } finally {
      modelsStore.setLoading(false);
    }
  };

  useEffect(() => {
    if (proxyStatus.running && modelsStore.shouldRefetch()) {
      loadModels();
    }
  }, [proxyStatus.running]);

  const groupedModels = useMemo(() => {
    const groups: Record<string, ProviderModel[]> = {};
    
    const sortedModels = [...modelsStore.availableModels].sort((a, b) => {
      const keyA = a.uniqueKey || `${a.provider}:${a.id}`;
      const keyB = b.uniqueKey || `${b.provider}:${b.id}`;
      const orderA = modelsStore.modelSettings[keyA]?.order ?? 999;
      const orderB = modelsStore.modelSettings[keyB]?.order ?? 999;
      return orderA - orderB;
    });

    for (const model of sortedModels) {
      const provider = model.provider.toLowerCase();
      if (!groups[provider]) {
        groups[provider] = [];
      }
      groups[provider].push(model);
    }

    console.log('[ModelsScreen] Grouped models:', Object.entries(groups).map(([p, m]) => `${p}: ${m.length}`));

    return groups;
  }, [modelsStore.availableModels, modelsStore.modelSettings]);

  const sortedProviders = useMemo(() => {
    return Object.keys(groupedModels).sort((a, b) => {
      const countDiff = groupedModels[b].length - groupedModels[a].length;
      if (countDiff !== 0) return countDiff;
      return a.localeCompare(b);
    });
  }, [groupedModels]);

  useEffect(() => {
    if (sortedProviders.length > 0 && !selectedProvider) {
      setSelectedProvider(sortedProviders[0]);
    }
  }, [sortedProviders, selectedProvider]);

  if (!proxyStatus.running) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <Box size={48} className="mx-auto text-neutral-600 mb-4" />
          <p className="text-neutral-400 mb-2">Proxy is not running</p>
          <p className="text-neutral-500 text-sm">
            Start the proxy to view and manage available models
          </p>
        </div>
      </div>
    );
  }

  const totalModels = modelsStore.availableModels.length;
  const totalEnabled = modelsStore.availableModels.filter(
    m => {
      const key = m.uniqueKey || `${m.provider}:${m.id}`;
      return modelsStore.modelSettings[key]?.enabled !== false;
    }
  ).length;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id || !selectedProvider) {
      return;
    }

    const models = groupedModels[selectedProvider];
    const oldIndex = models.findIndex(m => (m.uniqueKey || `${m.provider}:${m.id}`) === active.id);
    const newIndex = models.findIndex(m => (m.uniqueKey || `${m.provider}:${m.id}`) === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    const reorderedModels = arrayMove(models, oldIndex, newIndex);
    const modelKeys = reorderedModels.map(m => m.uniqueKey || `${m.provider}:${m.id}`);
    modelsStore.reorderModels(modelKeys);
  };

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Models</h1>
          <p className="text-xs text-neutral-500 mt-1">
            {totalModels > 0 
              ? `${totalEnabled}/${totalModels} models enabled from ${sortedProviders.length} providers`
              : "Manage available models from connected providers"}
          </p>
        </div>
        <button
          onClick={loadModels}
          disabled={modelsStore.isLoading}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
        >
          {modelsStore.isLoading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
          Refresh
        </button>
      </div>

      {sortedProviders.length > 1 && (
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {sortedProviders.map((provider) => {
            const isSelected = selectedProvider === provider;
            const models = groupedModels[provider] || [];
            const enabledCount = models.filter(m => {
              const key = m.uniqueKey || `${m.provider}:${m.id}`;
              return modelsStore.modelSettings[key]?.enabled !== false;
            }).length;

            return (
              <button
                key={provider}
                onClick={() => setSelectedProvider(provider)}
                className={clsx(
                  "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap",
                  isSelected
                    ? "bg-neutral-800 border border-neutral-600"
                    : "bg-neutral-900 border border-neutral-800 hover:border-neutral-700"
                )}
              >
                <ProviderIcon provider={provider} size={16} />
                <span>{getProviderDisplayName(provider)}</span>
                <span className={clsx(
                  "text-xs font-semibold px-1.5 py-0.5 rounded-full",
                  isSelected ? "bg-neutral-600" : "bg-neutral-800"
                )}>
                  {enabledCount}/{models.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {modelsStore.isLoading ? (
          <div className="text-center py-12 text-neutral-500">
            <Loader2 size={32} className="animate-spin mx-auto mb-3" />
            <p>Loading models...</p>
          </div>
        ) : totalModels === 0 ? (
          <div className="text-center py-12 bg-neutral-900 rounded-xl border border-neutral-800">
            <Box size={40} className="mx-auto text-neutral-600 mb-3" />
            <p className="text-neutral-400 mb-2">No models available</p>
            <p className="text-neutral-500 text-sm">
              Models will appear here once loaded from the proxy
            </p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <div className="space-y-2">
              {selectedProvider && groupedModels[selectedProvider] ? (
                <SortableContext
                  items={groupedModels[selectedProvider].map(m => m.uniqueKey || `${m.provider}:${m.id}`)}
                  strategy={verticalListSortingStrategy}
                >
                  {groupedModels[selectedProvider].map((model) => {
                    const key = model.uniqueKey || `${model.provider}:${model.id}`;
                    return (
                      <SortableModelCard
                        key={key}
                        model={model}
                        isEnabled={modelsStore.modelSettings[key]?.enabled !== false}
                        onToggle={() => modelsStore.toggleModelEnabled(key)}
                      />
                    );
                  })}
                </SortableContext>
              ) : (
                sortedProviders.flatMap((provider) =>
                  groupedModels[provider].map((model) => {
                    const key = model.uniqueKey || `${model.provider}:${model.id}`;
                    return (
                      <ModelCard
                        key={key}
                        model={model}
                        isEnabled={modelsStore.modelSettings[key]?.enabled !== false}
                        onToggle={() => modelsStore.toggleModelEnabled(key)}
                      />
                    );
                  })
                )
              )}
            </div>
          </DndContext>
        )}
      </div>
    </div>
  );
}

function SortableModelCard({ 
  model, 
  isEnabled, 
  onToggle 
}: { 
  model: ProviderModel; 
  isEnabled: boolean; 
  onToggle: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: model.uniqueKey || `${model.provider}:${model.id}` });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const color = getProviderColor(model.provider);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={clsx(
        "bg-neutral-900 rounded-xl border px-4 py-3 flex items-center gap-3 hover:bg-neutral-800/50 transition-colors",
        isEnabled ? "border-neutral-800" : "border-neutral-800 opacity-50"
      )}
      {...attributes}
    >
      <div
        {...listeners}
        className="text-neutral-600 cursor-grab active:cursor-grabbing"
      >
        <GripVertical size={16} />
      </div>
      
      <div
        className="w-10 h-10 rounded-lg flex items-center justify-center"
        style={{ backgroundColor: `${color}20`, borderLeft: `3px solid ${color}` }}
      >
        <ProviderIcon provider={model.provider} size={24} />
      </div>
      
      <div className="flex-1 min-w-0">
        <p className="font-mono text-sm truncate">{model.id}</p>
        <p className="text-xs text-neutral-500">{getProviderDisplayName(model.provider)}</p>
      </div>

      <button
        onClick={onToggle}
        className={clsx(
          "p-2 rounded-lg transition-colors",
          isEnabled
            ? "text-green-400 hover:bg-green-500/20"
            : "text-neutral-500 hover:bg-neutral-700"
        )}
        title={isEnabled ? "Disable model" : "Enable model"}
      >
        {isEnabled ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    </div>
  );
}

function ModelCard({ 
  model, 
  isEnabled, 
  onToggle 
}: { 
  model: ProviderModel; 
  isEnabled: boolean; 
  onToggle: () => void;
}) {
  const color = getProviderColor(model.provider);

  return (
    <div
      className={clsx(
        "bg-neutral-900 rounded-xl border px-4 py-3 flex items-center gap-3 hover:bg-neutral-800/50 transition-colors",
        isEnabled ? "border-neutral-800" : "border-neutral-800 opacity-50"
      )}
    >
      <div className="text-neutral-600">
        <GripVertical size={16} className="opacity-30" />
      </div>
      
      <div
        className="w-10 h-10 rounded-lg flex items-center justify-center"
        style={{ backgroundColor: `${color}20`, borderLeft: `3px solid ${color}` }}
      >
        <ProviderIcon provider={model.provider} size={24} />
      </div>
      
      <div className="flex-1 min-w-0">
        <p className="font-mono text-sm truncate">{model.id}</p>
        <p className="text-xs text-neutral-500">{getProviderDisplayName(model.provider)}</p>
      </div>

      <button
        onClick={onToggle}
        className={clsx(
          "p-2 rounded-lg transition-colors",
          isEnabled
            ? "text-green-400 hover:bg-green-500/20"
            : "text-neutral-500 hover:bg-neutral-700"
        )}
        title={isEnabled ? "Disable model" : "Enable model"}
      >
        {isEnabled ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    </div>
  );
}
