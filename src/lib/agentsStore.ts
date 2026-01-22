import { create } from "zustand";
import { detectAgents, DetectedAgent } from "./api";

export interface AgentStatus {
  agent: {
    id: string;
    displayName: string;
    description: string;
    configPaths: string[];
    docsUrl: string;
    color: string;
  };
  installed: boolean;
  configured: boolean;
  binaryPath?: string;
  version?: string;
}

interface AgentsState {
  agents: AgentStatus[];
  isLoading: boolean;
  isInitialized: boolean;
  lastUpdated: number | null;
  error: string | null;

  loadAgents: () => Promise<void>;
  refreshAgents: () => Promise<void>;
  getInstalledAgents: () => AgentStatus[];
  getConfiguredAgents: () => AgentStatus[];
}

const CACHE_KEY = "quounter_agents_cache";
const CACHE_TTL_MS = 5 * 60 * 1000;

function loadFromCache(): { agents: AgentStatus[]; timestamp: number } | null {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch {
  }
  return null;
}

function saveToCache(agents: AgentStatus[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      agents,
      timestamp: Date.now(),
    }));
  } catch {
  }
}

function mapDetectedAgent(d: DetectedAgent): AgentStatus {
  return {
    agent: {
      id: d.agent.id,
      displayName: d.agent.displayName,
      description: d.agent.description,
      configPaths: d.agent.configPaths,
      docsUrl: d.agent.docsUrl,
      color: d.agent.color,
    },
    installed: d.installed,
    configured: d.configured,
    binaryPath: d.binaryPath,
    version: d.version,
  };
}

export const useAgentsStore = create<AgentsState>((set, get) => ({
  agents: [],
  isLoading: false,
  isInitialized: false,
  lastUpdated: null,
  error: null,

  loadAgents: async () => {
    const state = get();
    
    if (state.isLoading) return;

    const cached = loadFromCache();
    if (cached && cached.agents.length > 0) {
      set({
        agents: cached.agents,
        lastUpdated: cached.timestamp,
        isInitialized: true,
      });

      const isCacheStale = Date.now() - cached.timestamp > CACHE_TTL_MS;
      if (isCacheStale) {
        get().refreshAgents();
      }
      return;
    }

    await get().refreshAgents();
  },

  refreshAgents: async () => {
    set({ isLoading: true, error: null });
    try {
      const detected = await detectAgents();
      const agents = detected.map(mapDetectedAgent);
      
      saveToCache(agents);
      
      set({
        agents,
        isLoading: false,
        isInitialized: true,
        lastUpdated: Date.now(),
      });
    } catch (e) {
      set({
        isLoading: false,
        error: String(e),
      });
    }
  },

  getInstalledAgents: () => {
    return get().agents.filter((a) => a.installed);
  },

  getConfiguredAgents: () => {
    return get().agents.filter((a) => a.configured);
  },
}));
