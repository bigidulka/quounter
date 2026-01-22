import React, { useEffect, useState, useRef } from "react";
import { useAppStore } from "../lib/store";
import { FileText, RefreshCw, Trash2, Loader2, Pause, Play, ArrowUpDown, ChevronDown, ChevronRight, AlertCircle } from "lucide-react";
import { fetchLogs, clearLogs, fetchRequestHistory, clearRequestHistory } from "../lib/api";
import { clsx } from "clsx";

type TabType = "requests" | "proxyLogs";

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

export function LogsScreen() {
  const { proxyStatus } = useAppStore();
  const [activeTab, setActiveTab] = useState<TabType>("requests");
  const [logs, setLogs] = useState<string[]>([]);
  const [requests, setRequests] = useState<RequestLog[]>([]);
  const [stats, setStats] = useState<RequestStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [latestTimestamp, setLatestTimestamp] = useState<number | undefined>();
  const [filterLevel, setFilterLevel] = useState<string | null>(null);
  const [filterProvider, setFilterProvider] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const logsEndRef = useRef<HTMLDivElement>(null);

  const toggleRowExpand = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const loadLogs = async (after?: number) => {
    if (!proxyStatus.running) return;
    setIsLoading(true);
    try {
      const response = await fetchLogs(after);
      if (response.lines) {
        if (after) {
          setLogs((prev) => [...prev, ...response.lines!]);
        } else {
          setLogs(response.lines);
        }
      }
      if (response.latestTimestamp) {
        setLatestTimestamp(response.latestTimestamp);
      }
    } catch (e) {
      console.error("Failed to fetch logs:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const loadRequests = async () => {
    if (!proxyStatus.running) return;
    setIsLoading(true);
    try {
      const response = await fetchRequestHistory();
      setRequests(response.entries || []);
      setStats(response.stats || null);
    } catch (e) {
      console.error("Failed to fetch requests:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (proxyStatus.running) {
      if (activeTab === "requests") {
        loadRequests();
      } else {
        loadLogs();
      }
    }
  }, [proxyStatus.running, activeTab]);

  useEffect(() => {
    if (!autoRefresh || !proxyStatus.running) return;

    const interval = setInterval(() => {
      if (activeTab === "requests") {
        loadRequests();
      } else {
        loadLogs(latestTimestamp);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [autoRefresh, proxyStatus.running, latestTimestamp, activeTab]);

  useEffect(() => {
    if (autoRefresh && activeTab === "proxyLogs") {
      logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, autoRefresh, activeTab]);

  const handleClearLogs = async () => {
    if (!confirm("Clear all logs?")) return;
    try {
      await clearLogs();
      setLogs([]);
      setLatestTimestamp(undefined);
    } catch (e) {
      console.error("Failed to clear logs:", e);
    }
  };

  const handleClearRequests = async () => {
    if (!confirm("Clear all request history?")) return;
    try {
      await clearRequestHistory();
      setRequests([]);
      setStats(null);
    } catch (e) {
      console.error("Failed to clear request history:", e);
    }
  };

  const getLogLevel = (line: string): "error" | "warn" | "info" | "debug" => {
    const lower = line.toLowerCase();
    if (lower.includes("error") || lower.includes("failed") || lower.includes("panic")) {
      return "error";
    }
    if (lower.includes("warn") || lower.includes("warning")) {
      return "warn";
    }
    if (lower.includes("debug")) {
      return "debug";
    }
    return "info";
  };

  const formatTokens = (count?: number) => {
    if (count === undefined || count === null) return "-";
    if (count === 0) return "0";
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  const formatTimestamp = (ts: string) => {
    const date = new Date(ts);
    return date.toLocaleTimeString("en-US", { hour12: false });
  };

  const getStatusColor = (code?: number) => {
    if (!code) return "bg-gray-500";
    if (code >= 200 && code < 300) return "bg-green-500";
    if (code >= 400 && code < 500) return "bg-orange-500";
    if (code >= 500) return "bg-red-500";
    return "bg-gray-500";
  };

  const filteredLogs = logs.filter((line) => {
    if (filterLevel) {
      const level = getLogLevel(line);
      if (level !== filterLevel) return false;
    }
    if (searchText) {
      if (!line.toLowerCase().includes(searchText.toLowerCase())) return false;
    }
    return true;
  });

  const filteredRequests = requests.filter((req) => {
    if (filterProvider && req.provider !== filterProvider) return false;
    if (searchText) {
      const search = searchText.toLowerCase();
      if (
        !req.endpoint.toLowerCase().includes(search) &&
        !req.model?.toLowerCase().includes(search) &&
        !req.provider?.toLowerCase().includes(search)
      ) {
        return false;
      }
    }
    return true;
  });

  const uniqueProviders = [...new Set(requests.map((r) => r.provider).filter(Boolean))];

  if (!proxyStatus.running) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <FileText size={48} className="mx-auto text-neutral-600 mb-4" />
          <p className="text-neutral-400 mb-2">Proxy is not running</p>
          <p className="text-neutral-500 text-sm">Start the proxy to view request history and debug logs</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Logs</h1>
          <p className="text-xs text-neutral-500 mt-1">
            View request history and debug logs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={clsx(
              "flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors",
              autoRefresh
                ? "bg-green-600/20 text-green-400 hover:bg-green-600/30"
                : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
            )}
          >
            {autoRefresh ? <Pause size={14} /> : <Play size={14} />}
            {autoRefresh ? "Auto" : "Paused"}
          </button>
          <button
            onClick={() => (activeTab === "requests" ? loadRequests() : loadLogs())}
            disabled={isLoading}
            className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            {isLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            Refresh
          </button>
          <button
            onClick={activeTab === "requests" ? handleClearRequests : handleClearLogs}
            className="flex items-center gap-2 px-3 py-2 bg-red-600/20 text-red-400 hover:bg-red-600/30 rounded-lg text-sm transition-colors"
          >
            <Trash2 size={14} />
            Clear
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4 mb-4">
        <div className="flex bg-neutral-800 rounded-lg p-1">
          <button
            onClick={() => setActiveTab("requests")}
            className={clsx(
              "flex items-center gap-2 px-4 py-2 rounded-md text-sm transition-colors",
              activeTab === "requests"
                ? "bg-neutral-700 text-white"
                : "text-neutral-400 hover:text-white"
            )}
          >
            <ArrowUpDown size={14} />
            Requests
          </button>
          <button
            onClick={() => setActiveTab("proxyLogs")}
            className={clsx(
              "flex items-center gap-2 px-4 py-2 rounded-md text-sm transition-colors",
              activeTab === "proxyLogs"
                ? "bg-neutral-700 text-white"
                : "text-neutral-400 hover:text-white"
            )}
          >
            <FileText size={14} />
            Proxy Logs
          </button>
        </div>

        <input
          type="text"
          placeholder="Search..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-blue-500 w-48"
        />

        {activeTab === "requests" && uniqueProviders.length > 0 && (
          <select
            value={filterProvider || ""}
            onChange={(e) => setFilterProvider(e.target.value || null)}
            className="px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-blue-500"
          >
            <option value="">All Providers</option>
            {uniqueProviders.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        )}

        {activeTab === "proxyLogs" && (
          <select
            value={filterLevel || ""}
            onChange={(e) => setFilterLevel(e.target.value || null)}
            className="px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-blue-500"
          >
            <option value="">All Levels</option>
            <option value="info">Info</option>
            <option value="warn">Warning</option>
            <option value="error">Error</option>
            <option value="debug">Debug</option>
          </select>
        )}
      </div>

      {activeTab === "requests" && stats && (
        <div className="flex items-center gap-6 mb-4 p-3 bg-neutral-900 rounded-lg border border-neutral-800">
          <div>
            <p className="text-xs text-neutral-500">Total Requests</p>
            <p className="text-lg font-semibold">{stats.totalRequests}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">Success Rate</p>
            <p className="text-lg font-semibold">
              {stats.totalRequests > 0
                ? `${((stats.successfulRequests / stats.totalRequests) * 100).toFixed(0)}%`
                : "0%"}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">Input Tokens</p>
            <p className="text-lg font-semibold">
              {formatTokens(stats.totalInputTokens)}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">Output Tokens</p>
            <p className="text-lg font-semibold">
              {formatTokens(stats.totalOutputTokens)}
            </p>
          </div>
        </div>
      )}

      <div className="flex-1 bg-neutral-950 rounded-xl border border-neutral-800 overflow-hidden">
        {activeTab === "requests" ? (
          <div className="h-full overflow-y-auto">
            {filteredRequests.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center">
                  <ArrowUpDown size={32} className="mx-auto text-neutral-600 mb-2" />
                  <p className="text-neutral-500">No requests yet...</p>
                  <p className="text-neutral-600 text-sm">Requests will appear here as they're made</p>
                </div>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-neutral-900 border-b border-neutral-800">
                  <tr className="text-left text-neutral-500 text-xs">
                    <th className="px-4 py-2 w-20">Time</th>
                    <th className="px-4 py-2 w-16">Status</th>
                    <th className="px-4 py-2">Source / Model</th>
                    <th className="px-4 py-2 w-28 text-right">Input</th>
                    <th className="px-4 py-2 w-28 text-right">Output</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/50">
                  {filteredRequests.map((req) => {
                    const isExpanded = expandedRows.has(req.id);
                    const hasDetails = req.errorMessage || req.source || req.authIndex || req.reasoningTokens || req.cachedTokens;
                    return (
                      <React.Fragment key={req.id}>
                        <tr
                          className={clsx(
                            "hover:bg-neutral-900/50 transition-colors",
                            hasDetails && "cursor-pointer"
                          )}
                          onClick={() => hasDetails && toggleRowExpand(req.id)}
                        >
                          <td className="px-4 py-2 font-mono text-xs text-neutral-400">
                            <div className="flex items-center gap-1">
                              {hasDetails && (
                                isExpanded ? (
                                  <ChevronDown size={12} className="text-neutral-500" />
                                ) : (
                                  <ChevronRight size={12} className="text-neutral-500" />
                                )
                              )}
                              {formatTimestamp(req.timestamp)}
                            </div>
                          </td>
                          <td className="px-4 py-2">
                            <span
                              className={clsx(
                                "px-2 py-0.5 rounded text-xs font-bold text-white",
                                getStatusColor(req.statusCode)
                              )}
                            >
                              {req.statusCode || "?"}
                            </span>
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex flex-col">
                              <span className="font-medium text-neutral-200">
                                {req.source || req.provider || "unknown"}
                              </span>
                              <span className="text-xs text-neutral-500 truncate max-w-xs">
                                {req.model || "-"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-xs">
                            <span className="text-blue-400">{formatTokens(req.inputTokens)}</span>
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-xs">
                            <span className="text-green-400">{formatTokens(req.outputTokens)}</span>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-neutral-900/30">
                            <td colSpan={5} className="px-4 py-3">
                              <div className="text-xs space-y-2 pl-4 border-l-2 border-neutral-700">
                                {req.source && (
                                  <div className="flex items-start gap-2">
                                    <span className="text-neutral-500 w-24">Source:</span>
                                    <span className="text-neutral-300 font-mono">{req.source}</span>
                                  </div>
                                )}
                                {req.authIndex && (
                                  <div className="flex items-start gap-2">
                                    <span className="text-neutral-500 w-24">Auth Index:</span>
                                    <span className="text-neutral-300 font-mono">{req.authIndex}</span>
                                  </div>
                                )}
                                {(req.inputTokens !== undefined || req.outputTokens !== undefined) && (
                                  <div className="flex items-start gap-2">
                                    <span className="text-neutral-500 w-24">Tokens:</span>
                                    <span className="text-neutral-300">
                                      <span className="text-blue-400">{req.inputTokens || 0}</span>
                                      <span className="text-neutral-600"> in → </span>
                                      <span className="text-green-400">{req.outputTokens || 0}</span>
                                      <span className="text-neutral-600"> out</span>
                                      {req.reasoningTokens ? (
                                        <span className="text-purple-400 ml-2">({req.reasoningTokens} reasoning)</span>
                                      ) : null}
                                      {req.cachedTokens ? (
                                        <span className="text-yellow-400 ml-2">({req.cachedTokens} cached)</span>
                                      ) : null}
                                    </span>
                                  </div>
                                )}
                                {req.errorMessage && (
                                  <div className="flex items-start gap-2">
                                    <AlertCircle size={12} className="text-red-400 mt-0.5 flex-shrink-0" />
                                    <span className="text-red-400 font-mono break-all">{req.errorMessage}</span>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="h-full overflow-y-auto p-4 font-mono text-xs">
            {filteredLogs.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <p className="text-neutral-600">No logs yet...</p>
              </div>
            ) : (
              <>
                {filteredLogs.map((line, index) => {
                  const level = getLogLevel(line);
                  return (
                    <div
                      key={index}
                      className={clsx(
                        "py-0.5 border-l-2 pl-2 mb-0.5",
                        level === "error" && "border-red-500 text-red-400",
                        level === "warn" && "border-yellow-500 text-yellow-400",
                        level === "info" && "border-neutral-600 text-neutral-300",
                        level === "debug" && "border-neutral-700 text-neutral-500"
                      )}
                    >
                      {line}
                    </div>
                  );
                })}
                <div ref={logsEndRef} />
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between text-xs text-neutral-500">
        <span>
          {activeTab === "requests"
            ? `${filteredRequests.length} requests`
            : `${filteredLogs.length} log entries`}
        </span>
        {autoRefresh && (
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            Live updating
          </span>
        )}
      </div>
    </div>
  );
}
