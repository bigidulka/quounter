import { create } from "zustand";
import {
  getVirtualModels,
  setVirtualModelsEnabled,
  addVirtualModel as apiAddVirtualModel,
  removeVirtualModel as apiRemoveVirtualModel,
  renameVirtualModel as apiRenameVirtualModel,
  toggleVirtualModel as apiToggleVirtualModel,
  addFallbackEntry as apiAddFallbackEntry,
  removeFallbackEntry as apiRemoveFallbackEntry,
  moveFallbackEntry as apiMoveFallbackEntry,
  getActiveRouteStates,
  clearAllRouteStates as apiClearAllRouteStates,
  getAvailableModels,
  syncVirtualModelsToProxy,
  type VirtualModel,
  type FallbackRouteState,
  type AvailableModel,
} from "./api";

interface FallbackStore {
  isEnabled: boolean;
  virtualModels: VirtualModel[];
  activeRouteStates: FallbackRouteState[];
  availableModels: AvailableModel[];
  isLoading: boolean;
  isSyncing: boolean;
  error: string | null;

  loadConfiguration: () => Promise<void>;
  loadAvailableModels: () => Promise<void>;
  loadActiveRoutes: () => Promise<void>;
  setEnabled: (enabled: boolean) => Promise<void>;
  addVirtualModel: (name: string) => Promise<VirtualModel | null>;
  removeVirtualModel: (id: string) => Promise<void>;
  renameVirtualModel: (id: string, newName: string) => Promise<boolean>;
  toggleVirtualModel: (id: string) => Promise<void>;
  addFallbackEntry: (
    modelId: string,
    provider: string,
    targetModelId: string
  ) => Promise<void>;
  removeFallbackEntry: (modelId: string, entryId: string) => Promise<void>;
  moveFallbackEntry: (
    modelId: string,
    fromIndex: number,
    toIndex: number
  ) => Promise<void>;
  clearAllRouteStates: () => Promise<void>;
  syncToProxy: () => Promise<void>;
  clearError: () => void;
}

export const useFallbackStore = create<FallbackStore>((set, get) => ({
  isEnabled: false,
  virtualModels: [],
  activeRouteStates: [],
  availableModels: [],
  isLoading: false,
  isSyncing: false,
  error: null,

  loadConfiguration: async () => {
    set({ isLoading: true, error: null });
    try {
      const config = await getVirtualModels();
      set({
        isEnabled: config.isEnabled,
        virtualModels: config.virtualModels,
        isLoading: false,
      });
    } catch (e) {
      set({ error: String(e), isLoading: false });
    }
  },

  loadAvailableModels: async () => {
    try {
      const models = await getAvailableModels();
      set({ availableModels: models });
    } catch (e) {
      console.error("Failed to load available models:", e);
    }
  },

  loadActiveRoutes: async () => {
    try {
      const routes = await getActiveRouteStates();
      set({ activeRouteStates: routes });
    } catch (e) {
      console.error("Failed to load active routes:", e);
    }
  },

  setEnabled: async (enabled: boolean) => {
    const previousEnabled = get().isEnabled;
    set({ isEnabled: enabled });
    try {
      await setVirtualModelsEnabled(enabled);
      await get().syncToProxy();
    } catch (e) {
      set({ isEnabled: previousEnabled, error: String(e) });
    }
  },

  addVirtualModel: async (name: string) => {
    try {
      const model = await apiAddVirtualModel(name);
      if (model) {
        set((state) => ({
          virtualModels: [...state.virtualModels, model],
        }));
        await get().syncToProxy();
      }
      return model;
    } catch (e) {
      set({ error: String(e) });
      return null;
    }
  },

  removeVirtualModel: async (id: string) => {
    const previousModels = get().virtualModels;
    set((state) => ({
      virtualModels: state.virtualModels.filter((m) => m.id !== id),
    }));
    try {
      await apiRemoveVirtualModel(id);
      await get().syncToProxy();
    } catch (e) {
      set({ virtualModels: previousModels, error: String(e) });
    }
  },

  renameVirtualModel: async (id: string, newName: string) => {
    try {
      const success = await apiRenameVirtualModel(id, newName);
      if (success) {
        set((state) => ({
          virtualModels: state.virtualModels.map((m) =>
            m.id === id ? { ...m, name: newName } : m
          ),
        }));
        await get().syncToProxy();
      }
      return success;
    } catch (e) {
      set({ error: String(e) });
      return false;
    }
  },

  toggleVirtualModel: async (id: string) => {
    set((state) => ({
      virtualModels: state.virtualModels.map((m) =>
        m.id === id ? { ...m, isEnabled: !m.isEnabled } : m
      ),
    }));
    try {
      await apiToggleVirtualModel(id);
      await get().syncToProxy();
    } catch (e) {
      set((state) => ({
        virtualModels: state.virtualModels.map((m) =>
          m.id === id ? { ...m, isEnabled: !m.isEnabled } : m
        ),
        error: String(e),
      }));
    }
  },

  addFallbackEntry: async (
    modelId: string,
    provider: string,
    targetModelId: string
  ) => {
    try {
      await apiAddFallbackEntry(modelId, provider, targetModelId);
      await get().loadConfiguration();
      await get().syncToProxy();
    } catch (e) {
      set({ error: String(e) });
    }
  },

  removeFallbackEntry: async (modelId: string, entryId: string) => {
    const previousModels = get().virtualModels;
    set((state) => ({
      virtualModels: state.virtualModels.map((m) =>
        m.id === modelId
          ? {
              ...m,
              fallbackEntries: m.fallbackEntries.filter((e) => e.id !== entryId),
            }
          : m
      ),
    }));
    try {
      await apiRemoveFallbackEntry(modelId, entryId);
      await get().syncToProxy();
    } catch (e) {
      set({ virtualModels: previousModels, error: String(e) });
    }
  },

  moveFallbackEntry: async (
    modelId: string,
    fromIndex: number,
    toIndex: number
  ) => {
    if (fromIndex === toIndex) return;

    const model = get().virtualModels.find((m) => m.id === modelId);
    if (!model) return;

    const sortedEntries = [...model.fallbackEntries].sort(
      (a, b) => a.priority - b.priority
    );

    const [movedEntry] = sortedEntries.splice(fromIndex, 1);
    sortedEntries.splice(toIndex, 0, movedEntry);

    const updatedEntries = sortedEntries.map((entry, idx) => ({
      ...entry,
      priority: idx + 1,
    }));

    set((state) => ({
      virtualModels: state.virtualModels.map((m) =>
        m.id === modelId ? { ...m, fallbackEntries: updatedEntries } : m
      ),
    }));

    try {
      await apiMoveFallbackEntry(modelId, fromIndex, toIndex);
      await get().syncToProxy();
    } catch (e) {
      await get().loadConfiguration();
      set({ error: String(e) });
    }
  },

  clearAllRouteStates: async () => {
    set({ activeRouteStates: [] });
    try {
      await apiClearAllRouteStates();
    } catch (e) {
      set({ error: String(e) });
      await get().loadActiveRoutes();
    }
  },

  syncToProxy: async () => {
    set({ isSyncing: true });
    try {
      await syncVirtualModelsToProxy();
    } catch (e) {
      console.error("Failed to sync virtual models to proxy:", e);
    } finally {
      set({ isSyncing: false });
    }
  },

  clearError: () => set({ error: null }),
}));

export type ModelType = "claude" | "gpt" | "gemini" | "compatible";

export function detectModelType(modelName: string): ModelType {
  void modelName;
  return "compatible";
}

export function areModelsCompatible(model1: string, model2: string): boolean {
  return detectModelType(model1) === detectModelType(model2);
}

export function getModelTypeDisplayName(type: ModelType): string {
  switch (type) {
    case "compatible":
      return "Compatible";
    default:
      return "Compatible";
  }
}

const PROVIDER_COLORS: Record<string, string> = {
  claude: "#D97706",
  gemini: "#3B82F6",
  codex: "#10B981",
  antigravity: "#8B5CF6",
  kiro: "#EC4899",
  iflow: "#06B6D4",
  qwen: "#F59E0B",
  copilot: "#6366F1",
};

export function getProviderColor(provider: string): string {
  return PROVIDER_COLORS[provider.toLowerCase()] || "#6B7280";
}
