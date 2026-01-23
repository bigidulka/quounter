import { create } from "zustand";
import { persist } from "zustand/middleware";

interface RequestLog {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  provider?: string;
  model?: string;
  resolvedModel?: string;
  resolvedProvider?: string;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedTokens?: number;
  totalTokens?: number;
  source?: string;
  authIndex?: string;
  statusCode?: number;
  failed?: boolean;
  errorMessage?: string;
}

interface RequestStats {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}

interface LogsState {
  proxyLogs: string[];
  requests: RequestLog[];
  stats: RequestStats | null;
  latestTimestamp: number | null;
  
  addProxyLogs: (logs: string[]) => void;
  setProxyLogs: (logs: string[]) => void;
  clearProxyLogs: () => void;
  setLatestTimestamp: (ts: number | null) => void;
  
  addRequests: (requests: RequestLog[]) => void;
  setRequests: (requests: RequestLog[]) => void;
  setStats: (stats: RequestStats | null) => void;
  clearRequests: () => void;
  recalculateStats: () => void;
}

const MAX_CACHED_LOGS = 1000;

export const useLogsStore = create<LogsState>()(
  persist(
    (set) => ({
      proxyLogs: [],
      requests: [],
      stats: null,
      latestTimestamp: null,
      
      addProxyLogs: (logs) => set((state) => {
        const combined = [...state.proxyLogs, ...logs];
        return { proxyLogs: combined.slice(-MAX_CACHED_LOGS) };
      }),
      
      setProxyLogs: (logs) => set({ proxyLogs: logs.slice(-MAX_CACHED_LOGS) }),
      
      clearProxyLogs: () => set({ proxyLogs: [], latestTimestamp: null }),
      
      setLatestTimestamp: (ts) => set({ latestTimestamp: ts }),
      
      addRequests: (newRequests) => set((state) => {
        const existingIds = new Set(state.requests.map(r => r.id));
        const uniqueNewRequests = newRequests.filter(r => !existingIds.has(r.id));
        const combined = [...state.requests, ...uniqueNewRequests];
        return { requests: combined };
      }),
      
      setRequests: (requests) => set({ requests }),
      
      setStats: (stats) => set({ stats }),
      
      recalculateStats: () => set((state) => {
        if (state.requests.length === 0) {
          return { stats: null };
        }
        
        const stats: RequestStats = {
          totalRequests: state.requests.length,
          successfulRequests: state.requests.filter(r => !r.failed).length,
          failedRequests: state.requests.filter(r => r.failed).length,
          totalInputTokens: state.requests.reduce((sum, r) => sum + (r.inputTokens || 0), 0),
          totalOutputTokens: state.requests.reduce((sum, r) => sum + (r.outputTokens || 0), 0),
        };
        
        return { stats };
      }),
      
      clearRequests: () => set({ requests: [], stats: null }),
    }),
    {
      name: "quounter-logs-cache",
      partialize: (state) => ({
        proxyLogs: state.proxyLogs.slice(-MAX_CACHED_LOGS),
        requests: state.requests,
        stats: state.stats,
        latestTimestamp: state.latestTimestamp,
      }),
    }
  )
);
