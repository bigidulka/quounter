import { useEffect, useState } from "react";
import { useAppStore } from "../lib/store";
import { useFallbackStore } from "../lib/fallbackStore";
import { getProviderColor } from "../lib/providers";
import {
  Layers,
  RefreshCw,
  Loader2,
  Plus,
  ChevronDown,
  ChevronRight,
  CheckCircle,
  Circle,
  MinusCircle,
  Pencil,
  Trash2,
  GripVertical,
  RotateCcw,
  X,
  ArrowRight,
  CloudUpload,
} from "lucide-react";
import { type FallbackEntry, type VirtualModel, type AvailableModel } from "../lib/api";
import { clsx } from "clsx";

export function VirtualModelsScreen() {
  const { proxyStatus } = useAppStore();
  const fallbackStore = useFallbackStore();

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showVirtualModelModal, setShowVirtualModelModal] = useState(false);
  const [editingModel, setEditingModel] = useState<VirtualModel | null>(null);
  const [showAddEntryModal, setShowAddEntryModal] = useState(false);
  const [addingEntryToModel, setAddingEntryToModel] = useState<VirtualModel | null>(null);

  const loadConfig = async () => {
    if (!proxyStatus.running) return;
    setIsLoading(true);
    try {
      await fallbackStore.loadConfiguration();
      await fallbackStore.loadAvailableModels();
      await fallbackStore.loadActiveRoutes();
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, [proxyStatus.running]);

  if (!proxyStatus.running) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <Layers size={48} className="mx-auto text-neutral-600 mb-4" />
          <p className="text-neutral-400 mb-2">Proxy is not running</p>
          <p className="text-neutral-500 text-sm">
            Start the proxy to create virtual models with fallback chains
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Virtual Models</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Create custom model names with automatic fallback chains
          </p>
        </div>
        <div className="flex items-center gap-3">
          {fallbackStore.isSyncing && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-500/20 border border-blue-500/30 rounded-lg text-blue-400 text-sm">
              <CloudUpload size={14} className="animate-pulse" />
              <span>Syncing to proxy...</span>
            </div>
          )}
          <button
            onClick={loadConfig}
            disabled={isLoading}
            className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            {isLoading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <RefreshCw size={16} />
            )}
            Refresh
          </button>
        </div>
      </div>

      {(error || fallbackStore.error) && (
        <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400 text-sm">
          {error || fallbackStore.error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-6">
        <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-5">
          <div className="flex items-center gap-3 mb-4">
            <Layers size={20} className="text-blue-500" />
            <h2 className="text-lg font-semibold">Virtual Models</h2>
          </div>

          <div className="text-sm text-neutral-400 mb-4">
            <p>
              Virtual models allow you to define custom model names (e.g., "my-claude")
              that group real models from different providers with automatic fallback.
            </p>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">Enable Virtual Models</p>
              <p className="text-sm text-neutral-500">
                Use virtual model names in your requests
              </p>
            </div>
            <button
              onClick={() => fallbackStore.setEnabled(!fallbackStore.isEnabled)}
              className={clsx(
                "w-12 h-6 rounded-full relative transition-colors",
                fallbackStore.isEnabled ? "bg-green-600" : "bg-neutral-600"
              )}
            >
              <div
                className={clsx(
                  "absolute top-1 w-4 h-4 bg-white rounded-full transition-transform",
                  fallbackStore.isEnabled ? "right-1" : "left-1"
                )}
              />
            </button>
          </div>
        </div>

        {fallbackStore.isEnabled && fallbackStore.activeRouteStates.length > 0 && (
          <div className="bg-neutral-900 rounded-xl border border-orange-500/30 p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <RotateCcw size={20} className="text-orange-500" />
                <h2 className="text-lg font-semibold">Active Routes</h2>
                <span className="px-2 py-0.5 text-xs font-bold bg-orange-500/20 text-orange-400 rounded-full">
                  {fallbackStore.activeRouteStates.length}
                </span>
              </div>
              <button
                onClick={() => fallbackStore.clearAllRouteStates()}
                className="flex items-center gap-2 px-3 py-1.5 text-sm text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
              >
                <RotateCcw size={14} />
                Clear All
              </button>
            </div>

            <div className="space-y-2">
              {fallbackStore.activeRouteStates.map((state) => (
                <div
                  key={state.virtualModelName}
                  className="flex items-center gap-3 p-3 bg-neutral-800/50 rounded-lg"
                >
                  <div className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{state.virtualModelName}</p>
                    <p className="text-xs text-neutral-500">
                      {state.currentEntry.provider} → {state.currentEntry.modelId}
                      <span className="text-neutral-600 ml-2">
                        ({state.currentEntryIndex + 1}/{state.totalEntries})
                      </span>
                    </p>
                  </div>
                  <span className="text-xs text-orange-400">Active</span>
                </div>
              ))}
            </div>

            <p className="text-xs text-neutral-600 mt-3">
              These routes are actively using fallback entries due to previous failures.
            </p>
          </div>
        )}

        {fallbackStore.isEnabled && (
          <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold">Virtual Models</h2>
                {fallbackStore.virtualModels.length > 0 && (
                  <span className="px-2 py-0.5 text-xs font-bold bg-neutral-700 text-neutral-300 rounded-full">
                    {fallbackStore.virtualModels.length}
                  </span>
                )}
              </div>
              <button
                onClick={() => {
                  setEditingModel(null);
                  setShowVirtualModelModal(true);
                }}
                className="flex items-center gap-2 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
              >
                <Plus size={14} />
                Add Virtual Model
              </button>
            </div>

            {fallbackStore.virtualModels.length === 0 ? (
              <div className="text-center py-12">
                <Layers size={40} className="mx-auto text-neutral-600 mb-4" />
                <p className="text-neutral-400 font-medium mb-2">No Virtual Models</p>
                <p className="text-neutral-500 text-sm mb-4">
                  Create a virtual model to group real models from different providers
                </p>
                <button
                  onClick={() => {
                    setEditingModel(null);
                    setShowVirtualModelModal(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
                >
                  <Plus size={14} />
                  Create First Virtual Model
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {fallbackStore.virtualModels.map((model) => (
                  <VirtualModelCard
                    key={model.id}
                    model={model}
                    isGlobalEnabled={fallbackStore.isEnabled}
                    onToggle={() => fallbackStore.toggleVirtualModel(model.id)}
                    onEdit={() => {
                      setEditingModel(model);
                      setShowVirtualModelModal(true);
                    }}
                    onDelete={() => fallbackStore.removeVirtualModel(model.id)}
                    onAddEntry={() => {
                      setAddingEntryToModel(model);
                      setShowAddEntryModal(true);
                    }}
                    onDeleteEntry={(entryId) =>
                      fallbackStore.removeFallbackEntry(model.id, entryId)
                    }
                    onMoveEntry={(from, to) =>
                      fallbackStore.moveFallbackEntry(model.id, from, to)
                    }
                  />
                ))}
              </div>
            )}

            <p className="text-xs text-neutral-600 mt-4">
              Virtual models appear as available models in your AI tools. Requests are
              routed through the fallback chain in priority order.
            </p>
          </div>
        )}
      </div>

      {showVirtualModelModal && (
        <VirtualModelModal
          model={editingModel}
          onSave={async (name) => {
            if (editingModel) {
              const success = await fallbackStore.renameVirtualModel(editingModel.id, name);
              if (!success) {
                setError("A virtual model with this name already exists");
              }
            } else {
              const result = await fallbackStore.addVirtualModel(name);
              if (!result) {
                setError("A virtual model with this name already exists");
              }
            }
            setShowVirtualModelModal(false);
          }}
          onClose={() => setShowVirtualModelModal(false)}
        />
      )}

      {showAddEntryModal && addingEntryToModel && (
        <AddFallbackEntryModal
          virtualModel={addingEntryToModel}
          availableModels={fallbackStore.availableModels}
          onAdd={async (provider, modelId) => {
            await fallbackStore.addFallbackEntry(addingEntryToModel.id, provider, modelId);
            setShowAddEntryModal(false);
            setAddingEntryToModel(null);
          }}
          onClose={() => {
            setShowAddEntryModal(false);
            setAddingEntryToModel(null);
          }}
        />
      )}
    </div>
  );
}

interface VirtualModelCardProps {
  model: VirtualModel;
  isGlobalEnabled: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddEntry: () => void;
  onDeleteEntry: (entryId: string) => void;
  onMoveEntry: (fromIndex: number, toIndex: number) => void;
}

function VirtualModelCard({
  model,
  isGlobalEnabled,
  onToggle,
  onEdit,
  onDelete,
  onAddEntry,
  onDeleteEntry,
  onMoveEntry,
}: VirtualModelCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  const isEffectivelyEnabled = isGlobalEnabled && model.isEnabled;
  const sortedEntries = [...model.fallbackEntries].sort((a, b) => a.priority - b.priority);

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex !== null && draggedIndex !== index) {
      onMoveEntry(draggedIndex, index);
      setDraggedIndex(index);
    }
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  return (
    <div className="border border-neutral-700 rounded-lg overflow-hidden">
      <div
        className={clsx(
          "flex items-center gap-3 p-4 cursor-pointer transition-colors",
          isEffectivelyEnabled ? "bg-neutral-800/50" : "bg-neutral-800/30"
        )}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        {isExpanded ? (
          <ChevronDown size={16} className="text-neutral-500" />
        ) : (
          <ChevronRight size={16} className="text-neutral-500" />
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={clsx(
                "font-medium truncate",
                isEffectivelyEnabled ? "text-white" : "text-neutral-500"
              )}
            >
              {model.name}
            </span>
            {!model.isEnabled && (
              <span className="px-2 py-0.5 text-xs bg-neutral-700 text-neutral-400 rounded-full">
                Disabled
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-500">
            {model.fallbackEntries.length} entries
          </p>
        </div>

        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={onEdit}
            className="p-1.5 hover:bg-neutral-700 rounded transition-colors"
            title="Rename"
          >
            <Pencil size={14} className="text-neutral-400" />
          </button>
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="p-1.5 hover:bg-red-500/20 rounded transition-colors"
            title="Delete"
          >
            <Trash2 size={14} className="text-red-400" />
          </button>
          <button
            onClick={onToggle}
            disabled={!isGlobalEnabled}
            className="p-1"
          >
            {model.isEnabled && isGlobalEnabled ? (
              <CheckCircle size={20} className="text-green-500" />
            ) : (
              <Circle size={20} className="text-neutral-500" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-neutral-700 bg-neutral-900/50 p-3">
          {sortedEntries.length === 0 ? (
            <div className="text-center py-4 text-neutral-500 text-sm">
              No fallback entries. Add one to define the fallback chain.
            </div>
          ) : (
            <div className="space-y-1">
              {sortedEntries.map((entry, index) => (
                <FallbackEntryRow
                  key={entry.id}
                  entry={entry}
                  isEnabled={isEffectivelyEnabled}
                  onDelete={() => onDeleteEntry(entry.id)}
                  onDragStart={() => handleDragStart(index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragEnd={handleDragEnd}
                  isDragging={draggedIndex === index}
                />
              ))}
            </div>
          )}

          <button
            onClick={onAddEntry}
            disabled={!isGlobalEnabled}
            className="mt-3 flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300 disabled:text-neutral-600 disabled:cursor-not-allowed transition-colors"
          >
            <Plus size={14} />
            Add Entry
          </button>
        </div>
      )}

      {showDeleteConfirm && (
        <DeleteConfirmDialog
          title="Delete Virtual Model"
          message={`Are you sure you want to delete "${model.name}"? This will remove all fallback entries.`}
          onConfirm={() => {
            onDelete();
            setShowDeleteConfirm(false);
          }}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </div>
  );
}

interface FallbackEntryRowProps {
  entry: FallbackEntry;
  isEnabled: boolean;
  onDelete: () => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  isDragging: boolean;
}

function FallbackEntryRow({
  entry,
  isEnabled,
  onDelete,
  onDragStart,
  onDragOver,
  onDragEnd,
  isDragging,
}: FallbackEntryRowProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const providerColor = getProviderColor(entry.provider);

  return (
    <>
      <div
        draggable
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        className={clsx(
          "flex items-center gap-3 p-2 rounded-lg transition-all",
          isDragging ? "opacity-50 bg-blue-500/10" : "hover:bg-neutral-800/50",
          !isEnabled && "opacity-50"
        )}
      >
        <GripVertical
          size={14}
          className="text-neutral-600 cursor-grab active:cursor-grabbing"
        />

        <div
          className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold"
          style={{
            backgroundColor: isEnabled ? `${providerColor}33` : "rgb(64 64 64)",
            color: isEnabled ? providerColor : "rgb(115 115 115)",
          }}
        >
          {entry.priority}
        </div>

        <div
          className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold text-white"
          style={{ backgroundColor: providerColor }}
        >
          {entry.provider.charAt(0).toUpperCase()}
        </div>

        <div className="flex-1 min-w-0">
          <p
            className={clsx(
              "text-sm font-medium truncate",
              isEnabled ? "text-white" : "text-neutral-500"
            )}
          >
            {entry.provider}
          </p>
          <p className="text-xs text-neutral-500 truncate font-mono">
            {entry.modelId}
          </p>
        </div>

        <button
          onClick={() => setShowDeleteConfirm(true)}
          className="p-1 hover:bg-red-500/20 rounded transition-colors"
        >
          <MinusCircle size={16} className="text-red-400/70" />
        </button>
      </div>

      {showDeleteConfirm && (
        <DeleteConfirmDialog
          title="Delete Entry"
          message="Are you sure you want to remove this fallback entry?"
          onConfirm={() => {
            onDelete();
            setShowDeleteConfirm(false);
          }}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </>
  );
}

interface VirtualModelModalProps {
  model: VirtualModel | null;
  onSave: (name: string) => void;
  onClose: () => void;
}

function VirtualModelModal({ model, onSave, onClose }: VirtualModelModalProps) {
  const [name, setName] = useState(model?.name || "");
  const [error, setError] = useState<string | null>(null);

  const isEditing = model !== null;
  const isValid = name.trim().length > 0;

  const handleSubmit = () => {
    if (!isValid) {
      setError("Name is required");
      return;
    }
    onSave(name.trim());
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-neutral-900 border border-neutral-700 rounded-xl w-full max-w-md p-6 shadow-xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold">
            {isEditing ? "Rename Virtual Model" : "Create Virtual Model"}
          </h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-neutral-800 rounded transition-colors"
          >
            <X size={20} className="text-neutral-400" />
          </button>
        </div>

        <div className="text-center mb-6">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-blue-500/20 flex items-center justify-center">
            {isEditing ? (
              <Pencil size={32} className="text-blue-500" />
            ) : (
              <Plus size={32} className="text-blue-500" />
            )}
          </div>
          <p className="text-sm text-neutral-400">
            {isEditing
              ? "Enter a new name for this virtual model"
              : "This name will be used as a model identifier in your AI tools"}
          </p>
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">Model Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder="e.g., my-virtual-model"
            className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-colors"
            autoFocus
          />
          {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
          <p className="mt-2 text-xs text-neutral-500">
            Use lowercase letters, numbers, and hyphens. This will appear as an
            available model in your AI tools.
          </p>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!isValid}
            className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-neutral-700 disabled:text-neutral-500 rounded-lg transition-colors"
          >
            {isEditing ? "Save" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface AddFallbackEntryModalProps {
  virtualModel: VirtualModel;
  availableModels: AvailableModel[];
  onAdd: (provider: string, modelId: string) => void;
  onClose: () => void;
}

function AddFallbackEntryModal({
  virtualModel,
  availableModels,
  onAdd,
  onClose,
}: AddFallbackEntryModalProps) {
  const [selectedModelId, setSelectedModelId] = useState("");

  const existingModelIds = new Set(virtualModel.fallbackEntries.map((e) => e.modelId));

  const filteredModels = availableModels.filter(
    (model) =>
      model.provider.toLowerCase() !== "fallback" &&
      !existingModelIds.has(model.modelId)
  );

  const groupedModels = filteredModels.reduce<Record<string, AvailableModel[]>>(
    (acc, model) => {
      const provider = model.provider;
      if (!acc[provider]) acc[provider] = [];
      acc[provider].push(model);
      return acc;
    },
    {}
  );

  const selectedModel = filteredModels.find((m) => m.modelId === selectedModelId);

  const handleAdd = () => {
    if (selectedModel) {
      onAdd(selectedModel.provider, selectedModel.modelId);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-neutral-900 border border-neutral-700 rounded-xl w-full max-w-lg p-6 shadow-xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold">Add Fallback Entry</h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-neutral-800 rounded transition-colors"
          >
            <X size={20} className="text-neutral-400" />
          </button>
        </div>

        <div className="text-center mb-6">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-green-500/20 flex items-center justify-center">
            <Plus size={32} className="text-green-500" />
          </div>
          <p className="text-sm text-neutral-400">
            Add a provider and model to the fallback chain for "{virtualModel.name}"
          </p>
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium mb-2">Select Model</label>
          {Object.keys(groupedModels).length === 0 ? (
            <div className="text-center py-6 text-neutral-500 text-sm bg-neutral-800/50 rounded-lg">
              No models available. Make sure you have accounts connected
              and the proxy is running.
            </div>
          ) : (
            <select
              value={selectedModelId}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-colors"
            >
              <option value="">Select a model...</option>
              {Object.entries(groupedModels).map(([provider, models]) => (
                <optgroup key={provider} label={provider}>
                  {models.map((model) => (
                    <option key={model.modelId} value={model.modelId}>
                      {model.displayName}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}

          {selectedModel && (
            <div className="mt-3 flex items-center gap-2 text-sm text-neutral-400 bg-neutral-800/50 rounded-lg p-3">
              <div
                className="w-5 h-5 rounded-md flex items-center justify-center text-xs font-bold text-white"
                style={{ backgroundColor: getProviderColor(selectedModel.provider) }}
              >
                {selectedModel.provider.charAt(0).toUpperCase()}
              </div>
              <span>{selectedModel.provider}</span>
              <ArrowRight size={14} className="text-neutral-600" />
              <code className="text-neutral-300 font-mono text-xs">
                {selectedModel.modelId}
              </code>
            </div>
          )}
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleAdd}
            disabled={!selectedModel}
            className="flex-1 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-neutral-700 disabled:text-neutral-500 rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <Plus size={16} />
            Add Entry
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeleteConfirmDialogProps {
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

function DeleteConfirmDialog({
  title,
  message,
  onConfirm,
  onCancel,
}: DeleteConfirmDialogProps) {
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-neutral-900 border border-neutral-700 rounded-xl w-full max-w-sm p-6 shadow-xl">
        <h3 className="text-lg font-bold mb-2">{title}</h3>
        <p className="text-neutral-400 text-sm mb-6">{message}</p>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
