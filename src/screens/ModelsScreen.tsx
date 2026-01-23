import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "../lib/store";
import { useModelsStore, ProviderModel } from "../lib/modelsStore";
import { RefreshCw, Loader2, Box, Eye, EyeOff, GripVertical, Search } from "lucide-react";
import { fetchAvailableModels } from "../lib/api";
import { getProviderColor } from "../components/ProviderIcon";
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

type FilterMode = "all" | "enabled" | "disabled";

export function ModelsScreen() {
  const { proxyStatus } = useAppStore();
  const modelsStore = useModelsStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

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
      
      const modelsWithKeys = models.map((m: any) => ({
        id: m.id,
        name: m.id,
        provider: m.owned_by,
        created: m.created,
        uniqueKey: `${m.owned_by}:${m.id}`,
      }));
      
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

  const sortedModels = useMemo(() => {
    return [...modelsStore.availableModels].sort((a, b) => {
      const keyA = a.uniqueKey || `${a.provider}:${a.id}`;
      const keyB = b.uniqueKey || `${b.provider}:${b.id}`;
      const orderA = modelsStore.modelSettings[keyA]?.order ?? 999;
      const orderB = modelsStore.modelSettings[keyB]?.order ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.id.localeCompare(b.id);
    });
  }, [modelsStore.availableModels, modelsStore.modelSettings]);

  const filteredModels = useMemo(() => {
    let models = sortedModels;
    
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      models = models.filter(m => 
        m.id.toLowerCase().includes(query) || 
        m.provider.toLowerCase().includes(query)
      );
    }
    
    if (filterMode !== "all") {
      models = models.filter(m => {
        const key = m.uniqueKey || `${m.provider}:${m.id}`;
        const isEnabled = modelsStore.modelSettings[key]?.enabled !== false;
        return filterMode === "enabled" ? isEnabled : !isEnabled;
      });
    }
    
    return models;
  }, [sortedModels, searchQuery, filterMode, modelsStore.modelSettings]);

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

    if (!over || active.id === over.id) {
      return;
    }

    const oldIndex = filteredModels.findIndex(m => (m.uniqueKey || `${m.provider}:${m.id}`) === active.id);
    const newIndex = filteredModels.findIndex(m => (m.uniqueKey || `${m.provider}:${m.id}`) === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    const reorderedModels = arrayMove(filteredModels, oldIndex, newIndex);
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
              ? `${totalEnabled}/${totalModels} models enabled`
              : "Drag to reorder models"}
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

      <div className="flex items-center gap-3 mb-4">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            placeholder="Search models..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-sm focus:outline-none focus:border-neutral-600"
          />
        </div>
        <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 rounded-lg p-1">
          <button
            onClick={() => setFilterMode("all")}
            className={clsx(
              "px-3 py-1 rounded text-xs font-medium transition-colors",
              filterMode === "all" ? "bg-neutral-700 text-white" : "text-neutral-400 hover:text-white"
            )}
          >
            All
          </button>
          <button
            onClick={() => setFilterMode("enabled")}
            className={clsx(
              "px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1",
              filterMode === "enabled" ? "bg-green-600 text-white" : "text-neutral-400 hover:text-white"
            )}
          >
            <Eye size={12} />
          </button>
          <button
            onClick={() => setFilterMode("disabled")}
            className={clsx(
              "px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1",
              filterMode === "disabled" ? "bg-neutral-600 text-white" : "text-neutral-400 hover:text-white"
            )}
          >
            <EyeOff size={12} />
          </button>
        </div>
      </div>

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
            <SortableContext
              items={filteredModels.map(m => m.uniqueKey || `${m.provider}:${m.id}`)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-1">
                {filteredModels.map((model) => {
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
              </div>
            </SortableContext>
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
        "bg-neutral-900 rounded-lg border px-3 py-2 flex items-center gap-2 hover:bg-neutral-800/50 transition-colors",
        isEnabled ? "border-neutral-800" : "border-neutral-800 opacity-50"
      )}
      {...attributes}
    >
      <div
        {...listeners}
        className="text-neutral-600 cursor-grab active:cursor-grabbing"
      >
        <GripVertical size={14} />
      </div>
      
      <div
        className="w-1 h-6 rounded-full"
        style={{ backgroundColor: color }}
      />
      
      <div className="flex-1 min-w-0">
        <p className="font-mono text-sm truncate">{model.id}</p>
      </div>

      <button
        onClick={onToggle}
        className={clsx(
          "p-1.5 rounded transition-colors",
          isEnabled
            ? "text-green-400 hover:bg-green-500/20"
            : "text-neutral-500 hover:bg-neutral-700"
        )}
        title={isEnabled ? "Disable model" : "Enable model"}
      >
        {isEnabled ? <Eye size={14} /> : <EyeOff size={14} />}
      </button>
    </div>
  );
}
