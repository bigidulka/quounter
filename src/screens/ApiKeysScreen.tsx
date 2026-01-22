import { useEffect, useState } from "react";
import { useAppStore } from "../lib/store";
import { useSettingsStore } from "../lib/settingsStore";
import { Key, Plus, Trash2, Copy, Eye, EyeOff, RefreshCw, Loader2, Wand2, Pencil, Check, X } from "lucide-react";
import { fetchApiKeys, addApiKey, deleteApiKey, updateApiKey } from "../lib/api";

function generateRandomKey(): string {
  const prefix = "sk-";
  const characters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let randomPart = "";
  for (let i = 0; i < 32; i++) {
    randomPart += characters.charAt(Math.floor(Math.random() * characters.length));
  }
  return prefix + randomPart;
}

export function ApiKeysScreen() {
  const { proxyStatus } = useAppStore();
  const { hideSensitiveInfo } = useSettingsStore();
  const [apiKeys, setApiKeys] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [showKeys, setShowKeys] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [showingAddKey, setShowingAddKey] = useState(false);
  const [editingKeyIndex, setEditingKeyIndex] = useState<number | null>(null);
  const [editedKeyValue, setEditedKeyValue] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const isKeyVisible = (index: number) => {
    if (hideSensitiveInfo) return false;
    return showKeys[index] ?? false;
  };

  const loadKeys = async () => {
    if (!proxyStatus.running) return;
    setIsLoading(true);
    try {
      const keys = await fetchApiKeys();
      setApiKeys(keys);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadKeys();
  }, [proxyStatus.running]);

  const handleAddKey = async () => {
    if (!newKey.trim()) return;
    setIsLoading(true);
    try {
      await addApiKey(newKey.trim());
      setNewKey("");
      setShowingAddKey(false);
      await loadKeys();
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateKey = async (oldKey: string, newKeyValue: string) => {
    if (!newKeyValue.trim() || newKeyValue === oldKey) {
      setEditingKeyIndex(null);
      setEditedKeyValue("");
      return;
    }
    setIsLoading(true);
    try {
      await updateApiKey(oldKey, newKeyValue.trim());
      setEditingKeyIndex(null);
      setEditedKeyValue("");
      await loadKeys();
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteKey = async (key: string) => {
    if (!confirm("Delete this API key?")) return;
    setIsLoading(true);
    try {
      await deleteApiKey(key);
      await loadKeys();
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const toggleShowKey = (index: number) => {
    setShowKeys((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const maskKey = (key: string) => {
    if (key.length <= 8) return "••••••••";
    return key.slice(0, 6) + "••••••••" + key.slice(-4);
  };

  const startEditing = (index: number, key: string) => {
    setEditingKeyIndex(index);
    setEditedKeyValue(key);
  };

  const cancelEditing = () => {
    setEditingKeyIndex(null);
    setEditedKeyValue("");
  };

  const handleGenerateKey = () => {
    setNewKey(generateRandomKey());
    setShowingAddKey(true);
  };

  if (!proxyStatus.running) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <Key size={48} className="mx-auto text-neutral-600 mb-4" />
          <p className="text-neutral-400 mb-2">Proxy is not running</p>
          <p className="text-neutral-500 text-sm">
            Start the proxy to manage authentication keys for CLI agents
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">API Keys</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Manage authentication keys for CLI agents
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleGenerateKey}
            className="flex items-center gap-2 px-3 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-sm font-medium transition-colors"
            title="Generate random API key"
          >
            <Wand2 size={16} />
            Generate
          </button>
          <button
            onClick={() => setShowingAddKey(true)}
            className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} />
            Add
          </button>
          <button
            onClick={loadKeys}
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

      <div className="flex-1 overflow-y-auto">

      {error && (
        <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400 text-sm">
          {error}
        </div>
      )}

      <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-800 flex items-center justify-between">
          <h2 className="font-medium">API Keys</h2>
          <span className="text-neutral-500 text-sm">{apiKeys.length}</span>
        </div>

        {apiKeys.length === 0 && !showingAddKey ? (
          <div className="p-8 text-center">
            <Key size={40} className="mx-auto text-neutral-600 mb-3" />
            <p className="text-neutral-400 mb-2">No API keys configured</p>
            <p className="text-neutral-500 text-sm mb-4">
              API keys are used to authenticate requests to the proxy server
            </p>
            <button
              onClick={handleGenerateKey}
              className="flex items-center gap-2 px-4 py-2 mx-auto bg-purple-600 hover:bg-purple-700 rounded-lg text-sm font-medium transition-colors"
            >
              <Wand2 size={16} />
              Generate First Key
            </button>
          </div>
        ) : (
          <div className="divide-y divide-neutral-800">
            {apiKeys.map((key, index) => (
              <div
                key={index}
                className="px-4 py-3 flex items-center justify-between hover:bg-neutral-800/50 transition-colors"
              >
                {editingKeyIndex === index ? (
                  <div className="flex items-center gap-2 flex-1 animate-in fade-in duration-150">
                    <input
                      type="text"
                      value={editedKeyValue}
                      onChange={(e) => setEditedKeyValue(e.target.value)}
                      className="flex-1 px-3 py-1.5 bg-neutral-800 border border-neutral-600 rounded text-sm font-mono focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleUpdateKey(key, editedKeyValue);
                        if (e.key === "Escape") cancelEditing();
                      }}
                    />
                    <button
                      onClick={() => handleUpdateKey(key, editedKeyValue)}
                      className="p-2 text-green-400 hover:bg-green-500/10 rounded transition-colors"
                      title="Save"
                    >
                      <Check size={16} />
                    </button>
                    <button
                      onClick={cancelEditing}
                      className="p-2 text-neutral-500 hover:text-white hover:bg-neutral-700 rounded transition-colors"
                      title="Cancel"
                    >
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <Key size={16} className="text-neutral-500 flex-shrink-0" />
                      <code className="text-sm font-mono text-neutral-300 truncate select-all">
                        {isKeyVisible(index) ? key : maskKey(key)}
                      </code>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => toggleShowKey(index)}
                        disabled={hideSensitiveInfo}
                        className="p-2 text-neutral-500 hover:text-white hover:bg-neutral-700 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        title={hideSensitiveInfo ? "Disabled (Hide Sensitive Info is on)" : isKeyVisible(index) ? "Hide" : "Show"}
                      >
                        {isKeyVisible(index) ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        onClick={() => copyToClipboard(key, index)}
                        className={`p-2 rounded transition-all duration-200 ${
                          copiedIndex === index 
                            ? "text-green-400 bg-green-500/10" 
                            : "text-neutral-500 hover:text-white hover:bg-neutral-700"
                        }`}
                        title={copiedIndex === index ? "Copied!" : "Copy"}
                      >
                        {copiedIndex === index ? (
                          <Check size={14} className="animate-in zoom-in duration-150" />
                        ) : (
                          <Copy size={14} />
                        )}
                      </button>
                      <button
                        onClick={() => startEditing(index, key)}
                        className="p-2 text-neutral-500 hover:text-white hover:bg-neutral-700 rounded transition-colors"
                        title="Edit"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => handleDeleteKey(key)}
                        className="p-2 text-neutral-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}

            {showingAddKey && (
              <div className="px-4 py-3 flex items-center gap-2 bg-neutral-800/30 animate-in slide-in-from-top-2 fade-in duration-200">
                <input
                  type="text"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="Enter API key..."
                  className="flex-1 px-3 py-1.5 bg-neutral-800 border border-neutral-600 rounded text-sm font-mono focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/50 transition-all"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddKey();
                    if (e.key === "Escape") {
                      setShowingAddKey(false);
                      setNewKey("");
                    }
                  }}
                />
                <button
                  onClick={() => setNewKey(generateRandomKey())}
                  className="p-2 text-purple-400 hover:bg-purple-500/10 rounded transition-colors"
                  title="Generate"
                >
                  <Wand2 size={16} />
                </button>
                <button
                  onClick={handleAddKey}
                  disabled={!newKey.trim()}
                  className="p-2 text-green-400 hover:bg-green-500/10 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Save"
                >
                  <Check size={16} />
                </button>
                <button
                  onClick={() => {
                    setShowingAddKey(false);
                    setNewKey("");
                  }}
                  className="p-2 text-neutral-500 hover:text-white hover:bg-neutral-700 rounded transition-colors"
                  title="Cancel"
                >
                  <X size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="mt-4 text-xs text-neutral-500">
        API keys are used to authenticate requests to the proxy server
      </p>

      <div className="mt-6 bg-neutral-900 rounded-xl border border-neutral-800 p-4">
        <h3 className="text-sm font-medium mb-2">Usage</h3>
        <p className="text-xs text-neutral-500 mb-3">
          Use these API keys in the Authorization header when making requests:
        </p>
        <code className="block bg-neutral-800 px-3 py-2 rounded text-xs font-mono text-neutral-300">
          Authorization: Bearer YOUR_API_KEY
        </code>
      </div>
      </div>
    </div>
  );
}
