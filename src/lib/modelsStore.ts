import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ProviderModel {
  id: string;
  name: string;
  provider: string;
  created?: number;
  uniqueKey?: string;
}

export interface ModelSettings {
  id: string;
  enabled: boolean;
  order: number;
}

interface ModelsState {
  availableModels: ProviderModel[];
  lastFetchedAt: number | null;
  isLoading: boolean;
  modelSettings: Record<string, ModelSettings>;
  
  setAvailableModels: (models: ProviderModel[]) => void;
  setLoading: (loading: boolean) => void;
  updateModelSettings: (modelId: string, settings: Partial<ModelSettings>) => void;
  reorderModels: (modelIds: string[]) => void;
  toggleModelEnabled: (modelId: string) => void;
  shouldRefetch: () => boolean;
  getEnabledModelIds: () => string[];
  isModelEnabled: (modelId: string) => boolean;
  getModelOrder: (modelId: string) => number;
}

const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

export const useModelsStore = create<ModelsState>()(
  persist(
    (set, get) => ({
      availableModels: [],
      lastFetchedAt: null,
      isLoading: false,
      modelSettings: {},

      setAvailableModels: (models) => {
        const currentSettings = get().modelSettings;
        const newSettings = { ...currentSettings };
        let maxOrder = Math.max(0, ...Object.values(currentSettings).map(s => s.order));
        
        console.log('[ModelsStore] setAvailableModels called with', models.length, 'models');
        
        const modelsWithKeys = models.map(model => ({
          ...model,
          uniqueKey: model.uniqueKey || `${model.provider}:${model.id}`,
        }));
        
        console.log('[ModelsStore] After ensuring keys:', modelsWithKeys.length);
        console.log('[ModelsStore] Sample:', modelsWithKeys.slice(0, 3));
        
        modelsWithKeys.forEach((model) => {
          const key = model.uniqueKey!;
          if (!newSettings[key]) {
            newSettings[key] = {
              id: key,
              enabled: true,
              order: ++maxOrder,
            };
          }
        });
        
        console.log('[ModelsStore] Storing', modelsWithKeys.length, 'models');
        
        set({ 
          availableModels: modelsWithKeys, 
          lastFetchedAt: Date.now(),
          isLoading: false,
          modelSettings: newSettings,
        });
      },

      setLoading: (loading) => set({ isLoading: loading }),

      updateModelSettings: (modelId, settings) => {
        set((state) => ({
          modelSettings: {
            ...state.modelSettings,
            [modelId]: {
              ...state.modelSettings[modelId],
              ...settings,
            },
          },
        }));
      },

      reorderModels: (modelIds) => {
        set((state) => {
          const newSettings = { ...state.modelSettings };
          modelIds.forEach((id, index) => {
            if (newSettings[id]) {
              newSettings[id].order = index;
            }
          });
          return { modelSettings: newSettings };
        });
      },

      toggleModelEnabled: (modelId) => {
        set((state) => {
          const current = state.modelSettings[modelId];
          if (!current) return state;
          
          return {
            modelSettings: {
              ...state.modelSettings,
              [modelId]: {
                ...current,
                enabled: !current.enabled,
              },
            },
          };
        });
      },

      shouldRefetch: () => {
        const { lastFetchedAt } = get();
        if (!lastFetchedAt) return true;
        return Date.now() - lastFetchedAt > CACHE_DURATION;
      },

      getEnabledModelIds: () => {
        const { modelSettings } = get();
        return Object.entries(modelSettings)
          .filter(([, settings]) => settings.enabled)
          .sort((a, b) => a[1].order - b[1].order)
          .map(([id]) => id);
      },

      isModelEnabled: (modelId: string) => {
        const { modelSettings } = get();
        return modelSettings[modelId]?.enabled !== false;
      },

      getModelOrder: (modelId: string) => {
        const { modelSettings } = get();
        return modelSettings[modelId]?.order ?? 999;
      },
    }),
    {
      name: "quounter-models-storage",
      partialize: (state) => ({
        modelSettings: state.modelSettings,
        lastFetchedAt: state.lastFetchedAt,
        availableModels: state.availableModels,
      }),
    }
  )
);
