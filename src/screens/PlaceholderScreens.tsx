import { Construction, ExternalLink } from "lucide-react";
import { open } from "@tauri-apps/plugin-shell";

const QUOUNTER_VERSION = "1.0.1";
const GITHUB_URL = "https://github.com/brainplusplus/quounter";

interface PlaceholderProps {
  title: string;
  description?: string;
}

export function PlaceholderScreen({ title, description }: PlaceholderProps) {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center">
        <Construction size={48} className="mx-auto text-neutral-600 mb-4" />
        <h2 className="text-xl font-semibold mb-2">{title}</h2>
        <p className="text-neutral-500 text-sm max-w-md">
          {description || "This feature is coming soon in a future update."}
        </p>
      </div>
    </div>
  );
}

export function AboutScreen() {
  const openLink = async (url: string) => {
    try {
      await open(url);
    } catch (e) {
      console.error("Failed to open link:", e);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center max-w-lg">
        <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl mx-auto mb-6 flex items-center justify-center">
          <span className="text-3xl font-bold text-white">Q</span>
        </div>
        <h1 className="text-2xl font-bold mb-2">Quounter</h1>
        <p className="text-neutral-400 mb-4">Version {QUOUNTER_VERSION}</p>
        <p className="text-neutral-500 text-sm mb-6">
          Manage multiple AI accounts, track quotas, and configure CLI agents.
          Cross-platform app for Linux and Windows.
        </p>
        <div className="flex flex-wrap justify-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => openLink(GITHUB_URL)}
            className="flex items-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors"
          >
            <ExternalLink size={16} />
            GitHub
          </button>
        </div>
        <div className="text-xs text-neutral-600 space-y-1">
          <p>Built with Tauri, React, and Rust</p>
          <p>Licensed under MIT</p>
        </div>
      </div>
    </div>
  );
}
