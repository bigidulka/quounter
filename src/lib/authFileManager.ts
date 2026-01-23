import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";

export interface ManagedAuthFile {
  id: string;
  name: string;
  rawName: string;
  provider: string;
  email?: string;
  account?: string;
  status: "active" | "disabled" | "error" | "cooling" | "ready" | "unknown" | "quota_out";
  statusMessage?: string;
  path: string;
  isEnabled: boolean;
  isQuotaOut: boolean;
  lastUpdated: number;
}

export interface ToggleResult {
  success: boolean;
  file: ManagedAuthFile | null;
  error?: string;
}

interface RawAuthFile {
  id: string;
  name: string;
  provider: string;
  email?: string;
  account?: string;
  status: string;
  disabled: boolean;
  quota_out: boolean;
  path: string;
}

interface AuthFileManagerState {
  files: Map<string, ManagedAuthFile>;
  isLoading: boolean;
  lastScanTime: number | null;
  error: string | null;
  pendingToggles: Map<string, { name: string; provider: string; targetEnabled: boolean }>;
  
  scanFiles: (force?: boolean) => Promise<void>;
  toggleFile: (fileId: string) => Promise<ToggleResult>;
  setQuotaOut: (fileId: string, quotaOut: boolean) => Promise<boolean>;
  deleteFile: (fileId: string) => Promise<boolean>;
  getFileById: (fileId: string) => ManagedAuthFile | undefined;
  getFilesByProvider: (provider: string) => ManagedAuthFile[];
  getAllFiles: () => ManagedAuthFile[];
  getEnabledFiles: () => ManagedAuthFile[];
  getDisabledFiles: () => ManagedAuthFile[];
  getActiveFiles: () => ManagedAuthFile[];
  
  _updateFile: (file: ManagedAuthFile) => void;
  _removeFile: (fileId: string) => void;
  _setError: (error: string | null) => void;
}

function normalizeFileName(name: string): string {
  return name
    .replace(/\.disabled$/, "")
    .replace(/\.quota_out$/, "");
}

function generateStableId(name: string, provider: string): string {
  const baseName = normalizeFileName(name);
  return `${provider}:${baseName}`;
}

function toManagedFile(raw: RawAuthFile): ManagedAuthFile {
  const nameHasDisabledSuffix = raw.name.endsWith(".disabled");
  const nameHasQuotaOutSuffix = raw.name.includes(".quota_out");
  const isDisabled = raw.disabled || nameHasDisabledSuffix;
  const isQuotaOut = raw.quota_out || nameHasQuotaOutSuffix;

  const baseName = normalizeFileName(raw.name);

  let diskName = baseName;
  if (isQuotaOut && isDisabled) {
    diskName = `${baseName}.quota_out.disabled`;
  } else if (isQuotaOut) {
    diskName = `${baseName}.quota_out`;
  } else if (isDisabled) {
    diskName = `${baseName}.disabled`;
  }

  let status: ManagedAuthFile["status"] = "unknown";
  if (isDisabled) status = "disabled";
  else if (isQuotaOut) status = "quota_out";
  else if (raw.status === "ready" || raw.status === "active") status = "active";
  else if (raw.status === "cooling") status = "cooling";
  else if (raw.status === "error") status = "error";
  else if (raw.status === "quota_out") status = "quota_out";

  return {
    id: generateStableId(raw.name, raw.provider),
    name: baseName,
    rawName: diskName,
    provider: raw.provider,
    email: raw.email,
    account: raw.account,
    status,
    path: raw.path,
    isEnabled: !isDisabled,
    isQuotaOut,
    lastUpdated: Date.now(),
  };
}

export const useAuthFileManager = create<AuthFileManagerState>((set, get) => ({
  files: new Map(),
  isLoading: false,
  lastScanTime: null,
  error: null,
  pendingToggles: new Map(),
  
  scanFiles: async (force = false) => {
    if (get().isLoading && !force) return;
    
    set({ isLoading: true, error: null });
    
    try {
      const rawFiles = await invoke<RawAuthFile[]>("scan_local_auth_files");
      const newFiles = new Map<string, ManagedAuthFile>();
      const pendingToggles = get().pendingToggles;
      
      for (const raw of rawFiles) {
        const managed = toManagedFile(raw);
        
        const pendingInfo = pendingToggles.get(managed.id);
        if (pendingInfo) {
          managed.isEnabled = pendingInfo.targetEnabled;
          managed.status = pendingInfo.targetEnabled ? "active" : "disabled";
        }
        
        newFiles.set(managed.id, managed);
      }
      
      set({
        files: newFiles,
        isLoading: false,
        lastScanTime: Date.now(),
      });
    } catch (e) {
      set({
        isLoading: false,
        error: String(e),
      });
    }
  },
  
  toggleFile: async (fileId: string): Promise<ToggleResult> => {
    const file = get().files.get(fileId);
    if (!file) {
      return { success: false, file: null, error: "File not found" };
    }
    
    const pendingToggles = new Map(get().pendingToggles);
    if (pendingToggles.has(fileId)) {
      return { success: false, file, error: "Toggle already in progress" };
    }
    
    const targetEnabled = !file.isEnabled;
    const baseName = normalizeFileName(file.rawName);
    
    const nameToSend = file.isEnabled
      ? baseName
      : (file.rawName.endsWith(".disabled") ? file.rawName : `${baseName}.disabled`);
    
    const expectedRawName = targetEnabled ? baseName : `${baseName}.disabled`;
    
    pendingToggles.set(fileId, { 
      name: file.name, 
      provider: file.provider, 
      targetEnabled 
    });
    set({ pendingToggles });
    
    const optimisticFile: ManagedAuthFile = {
      ...file,
      rawName: expectedRawName,
      isEnabled: targetEnabled,
      status: targetEnabled ? "active" : "disabled",
      lastUpdated: Date.now(),
    };
    
    get()._updateFile(optimisticFile);
    
    try {
      await invoke("toggle_auth_file", { 
        name: nameToSend, 
        disable: file.isEnabled
      });
      
      let confirmed: ManagedAuthFile | undefined;
      for (let i = 0; i < 5; i++) {
        await get().scanFiles(true);
        const current = get().files.get(fileId);
        if (current && current.isEnabled === targetEnabled) {
          confirmed = current;
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      
      const updatedToggles = new Map(get().pendingToggles);
      updatedToggles.delete(fileId);
      set({ pendingToggles: updatedToggles });
      
      return { 
        success: true, 
        file: confirmed || get().files.get(fileId) || optimisticFile 
      };
    } catch (e) {
      get()._updateFile(file);
      
      const updatedToggles = new Map(get().pendingToggles);
      updatedToggles.delete(fileId);
      set({ pendingToggles: updatedToggles });
      
      return { 
        success: false, 
        file, 
        error: String(e) 
      };
    }
  },
  
  deleteFile: async (fileId: string): Promise<boolean> => {
    const file = get().files.get(fileId);
    if (!file) return false;
    
    try {
      await invoke("delete_auth_file", { name: file.rawName });
      get()._removeFile(fileId);
      return true;
    } catch (e) {
      get()._setError(String(e));
      return false;
    }
  },
  
  getFileById: (fileId: string) => {
    return get().files.get(fileId);
  },
  
  getFilesByProvider: (provider: string) => {
    return Array.from(get().files.values())
      .filter(f => f.provider === provider)
      .sort((a, b) => {
        const emailA = a.email || a.account || a.name;
        const emailB = b.email || b.account || b.name;
        return emailA.localeCompare(emailB);
      });
  },
  
  getAllFiles: () => {
    return Array.from(get().files.values()).sort((a, b) => {
      const emailA = a.email || a.account || a.name;
      const emailB = b.email || b.account || b.name;
      return emailA.localeCompare(emailB);
    });
  },
  
  getEnabledFiles: () => {
    return Array.from(get().files.values()).filter(f => f.isEnabled);
  },
  
  getDisabledFiles: () => {
    return Array.from(get().files.values()).filter(f => !f.isEnabled);
  },
  
  getActiveFiles: () => {
    return Array.from(get().files.values()).filter(f => f.isEnabled && !f.isQuotaOut);
  },
  
  setQuotaOut: async (fileId: string, quotaOut: boolean): Promise<boolean> => {
    const file = get().files.get(fileId);
    if (!file) return false;
    
    const optimisticFile: ManagedAuthFile = {
      ...file,
      isQuotaOut: quotaOut,
      status: quotaOut ? "quota_out" : (file.isEnabled ? "active" : "disabled"),
      lastUpdated: Date.now(),
    };
    get()._updateFile(optimisticFile);
    
    try {
      await invoke("set_auth_file_quota_out", { 
        name: file.rawName, 
        quotaOut 
      });
      
      await get().scanFiles(true);
      return true;
    } catch (e) {
      get()._updateFile(file);
      get()._setError(String(e));
      return false;
    }
  },
  
  _updateFile: (file: ManagedAuthFile) => {
    const files = new Map(get().files);
    files.set(file.id, file);
    set({ files });
  },
  
  _removeFile: (fileId: string) => {
    const files = new Map(get().files);
    files.delete(fileId);
    set({ files });
  },
  
  _setError: (error: string | null) => {
    set({ error });
  },
}));

export function useProviderFiles(provider: string): ManagedAuthFile[] {
  const files = useAuthFileManager((state) => state.getFilesByProvider(provider));
  return files;
}

export function useIsTogglePending(fileId: string): boolean {
  return useAuthFileManager((state) => state.pendingToggles.has(fileId));
}

export async function syncWithProxyState(
  proxyFiles: Array<{
    id: string;
    name: string;
    provider: string;
    status: string;
    status_message?: string;
    disabled: boolean;
    email?: string;
    account?: string;
  }>
): Promise<void> {
  const manager = useAuthFileManager.getState();
  const currentFiles = manager.files;
  const pendingToggles = manager.pendingToggles;
  
  for (const proxyFile of proxyFiles) {
    const stableId = generateStableId(proxyFile.name, proxyFile.provider);
    
    const existingFile = currentFiles.get(stableId);
    
    if (existingFile) {
      if (Date.now() - existingFile.lastUpdated < 3000) {
        continue;
      }
      
      if (pendingToggles.has(stableId)) {
        continue;
      }
      
      const updatedFile: ManagedAuthFile = {
        ...existingFile,
        status: proxyFile.disabled ? "disabled" : 
                proxyFile.status === "ready" || proxyFile.status === "active" ? "active" :
                proxyFile.status === "cooling" ? "cooling" :
                proxyFile.status === "error" ? "error" : "unknown",
        statusMessage: proxyFile.status_message,
        isEnabled: !proxyFile.disabled,
        lastUpdated: Date.now(),
      };
      manager._updateFile(updatedFile);
    }
  }
}
