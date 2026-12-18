import React, { useEffect, useState } from "react";
import {
  X,
  Lock,
  Globe,
  Download,
  GitPullRequest,
  KeyRound,
  CheckCircle2,
  FolderOpen,
  RefreshCw,
} from "lucide-react";
import { GitHubIcon } from "./GitHubIcon";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api } from "../api";
import type {
  GitHubAuthStatus,
  GitHubRepoItem,
  RepoSnapshot,
  WorkspaceState,
} from "../types";

interface Props {
  initialTab: "account" | "clone" | "pr";
  workspace: WorkspaceState;
  activeRepo: RepoSnapshot | null;
  githubStatus: GitHubAuthStatus;
  onClose: () => void;
  onWorkspaceUpdated: (ws: WorkspaceState) => void;
  onRefreshGithubStatus: () => void;
  onPrCreated: () => void;
  onToast: (msg: string) => void;
}

export const GitHubModal: React.FC<Props> = ({
  initialTab,
  workspace,
  activeRepo,
  githubStatus,
  onClose,
  onWorkspaceUpdated,
  onRefreshGithubStatus,
  onPrCreated,
  onToast,
}) => {
  const [tab, setTab] = useState<"account" | "clone" | "pr">(initialTab);

  // Account PAT state
  const [patInput, setPatInput] = useState(workspace.githubPat || "");
  const [savingPat, setSavingPat] = useState(false);

  // Clone state
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const [destDir, setDestDir] = useState("");
  const [useSsh, setUseSsh] = useState(false);
  const [cloningName, setCloningName] = useState<string | null>(null);

  useEffect(() => {
    api.getDefaultCloneDir().then((dir) => {
      setDestDir((prev) => prev || dir);
    }).catch(() => {});
  }, []);

  // PR creation state
  const [prTitle, setPrTitle] = useState(activeRepo?.headBranch || "");
  const [prBody, setPrBody] = useState("");
  const [prHead, setPrHead] = useState(activeRepo?.headBranch || "");
  const [prBase, setPrBase] = useState("main");
  const [prDraft, setPrDraft] = useState(false);
  const [creatingPr, setCreatingPr] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (tab === "clone" && githubStatus.connected && repos.length === 0) {
      loadRepos();
    }
  }, [tab, githubStatus.connected]);

  const loadRepos = async () => {
    setLoadingRepos(true);
    setErrorMsg(null);
    try {
      const list = await api.listGithubRepos();
      setRepos(list);
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setLoadingRepos(false);
    }
  };

  const handleSavePat = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPat(true);
    setErrorMsg(null);
    try {
      const ws = await api.saveGithubPat(patInput.trim() || null);
      onWorkspaceUpdated(ws);
      await onRefreshGithubStatus();
      onToast("Configuration GitHub enregistrée !");
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setSavingPat(false);
    }
  };

  const handlePickDest = async () => {
    const picked = await openDialog({
      directory: true,
      multiple: false,
      title: "Choisir le dossier où cloner le dépôt",
    });
    if (typeof picked === "string") {
      setDestDir(picked);
    }
  };

  const handleClone = async (item: GitHubRepoItem) => {
    setCloningName(item.fullName);
    setErrorMsg(null);
    try {
      const url = useSsh ? item.sshUrl : item.cloneUrl;
      const ws = await api.cloneGithubRepo(
        url,
        destDir,
        item.name,
        workspace.activeGroupId
      );
      onWorkspaceUpdated(ws);
      onToast(`Dépôt ${item.name} cloné et ouvert !`);
      onClose();
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setCloningName(null);
    }
  };

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRepo?.githubSlug) return;
    setCreatingPr(true);
    setErrorMsg(null);
    try {
      const pr = await api.createGithubPr(
        activeRepo.githubSlug,
        prTitle,
        prBody,
        prHead,
        prBase,
        prDraft
      );
      onToast(`Pull Request #${pr.number} créée !`);
      onPrCreated();
      openUrl(pr.htmlUrl);
      onClose();
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setCreatingPr(false);
    }
  };

  const activeGroup = workspace.groups.find(
    (g) => g.id === workspace.activeGroupId
  );

  return (
    <div
      className="fixed inset-0 bg-black/65 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#191d25] border border-[#2f3646] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        {/* Top Header */}
        <div className="px-4 py-3 bg-[#13161d] border-b border-[#262c3a] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitHubIcon className="w-5 h-5 text-white" />
            <span className="text-sm font-bold text-white">
              Intégration GitHub
            </span>
            {githubStatus.connected && (
              <span className="px-2 py-0.5 rounded-full bg-[#2ecc71]/15 border border-[#2ecc71]/40 text-[#2ecc71] text-[10px] font-semibold">
                Connecté : @{githubStatus.username} (
                {githubStatus.source === "gh_cli" ? "auto gh CLI" : "Token PAT"})
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#272d3b] text-[#9aa3b4] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 bg-[#151820] border-b border-[#262c3a] flex items-center gap-4 text-xs">
          <button
            onClick={() => setTab("clone")}
            className={`py-2.5 border-b-2 font-semibold cursor-pointer ${
              tab === "clone"
                ? "border-[#00d8ff] text-[#00d8ff]"
                : "border-transparent text-[#8f98a8] hover:text-white"
            }`}
          >
            Cloner un dépôt
          </button>
          <button
            onClick={() => setTab("pr")}
            className={`py-2.5 border-b-2 font-semibold cursor-pointer ${
              tab === "pr"
                ? "border-[#00d8ff] text-[#00d8ff]"
                : "border-transparent text-[#8f98a8] hover:text-white"
            }`}
          >
            Créer une Pull Request
          </button>
          <button
            onClick={() => setTab("account")}
            className={`py-2.5 border-b-2 font-semibold cursor-pointer ${
              tab === "account"
                ? "border-[#00d8ff] text-[#00d8ff]"
                : "border-transparent text-[#8f98a8] hover:text-white"
            }`}
          >
            Compte & Authentification
          </button>
        </div>

        {errorMsg && (
          <div className="mx-4 mt-3 px-3 py-2 rounded bg-[#3a1f28] border border-[#ff6b81]/40 text-[#ff8fa0] text-xs">
            {errorMsg}
          </div>
        )}

        {/* Tab 1: Clone from GitHub */}
        {tab === "clone" && (
          <div className="p-4 flex-1 flex flex-col min-h-0 space-y-3 text-xs">
            {!githubStatus.connected ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-[#aeb7c7]">
                  Connecte ton compte GitHub (automatique via{" "}
                  <code className="text-[#00d8ff]">gh auth login</code> ou avec un
                  Token Personnel) pour parcourir et cloner tes dépôts privés et
                  publics en 1 clic.
                </p>
                <button
                  onClick={() => setTab("account")}
                  className="px-4 py-2 rounded bg-[#00d8ff] text-[#0e1116] font-bold cursor-pointer"
                >
                  Configurer le compte GitHub
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 bg-[#11141a] border border-[#2a303e] rounded px-2.5 py-1.5">
                    <span className="text-[#7e8798] shrink-0">Dossier cible :</span>
                    <input
                      value={destDir}
                      onChange={(e) => setDestDir(e.target.value)}
                      className="flex-1 bg-transparent text-white font-mono-code focus:outline-none text-[11px]"
                    />
                    <button
                      onClick={handlePickDest}
                      className="px-2 py-0.5 rounded bg-[#232836] hover:bg-[#2d3345] text-[#cbd2df] flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Parcourir
                    </button>
                  </div>

                  <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#11141a] border border-[#2a303e] text-[#cbd2df] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useSsh}
                      onChange={(e) => setUseSsh(e.target.checked)}
                      className="accent-[#00d8ff]"
                    />
                    <span>SSH</span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder="Filtrer tes dépôts GitHub..."
                    className="flex-1 px-3 py-1.5 rounded bg-[#11141a] border border-[#2a303e] text-white focus:outline-none focus:border-[#00d8ff]"
                  />
                  <button
                    onClick={loadRepos}
                    disabled={loadingRepos}
                    className="p-1.5 rounded bg-[#232836] hover:bg-[#2e3546] text-[#cbd2df] cursor-pointer"
                    title="Rafraîchir la liste"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${loadingRepos ? "animate-spin" : ""}`}
                    />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto border border-[#262c3a] rounded-lg divide-y divide-[#222734] bg-[#13161d]">
                  {loadingRepos ? (
                    <div className="p-8 text-center text-[#8d96a7]">
                      Récupération de tes dépôts GitHub...
                    </div>
                  ) : (
                    repos
                      .filter((r) =>
                        r.fullName
                          .toLowerCase()
                          .includes(repoSearch.toLowerCase())
                      )
                      .map((r) => (
                        <div
                          key={r.fullName}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#1b202b]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-white">
                              {r.private ? (
                                <Lock className="w-3.5 h-3.5 text-[#feca57] shrink-0" />
                              ) : (
                                <Globe className="w-3.5 h-3.5 text-[#00d8ff] shrink-0" />
                              )}
                              <span className="truncate">{r.fullName}</span>
                            </div>
                            {r.description && (
                              <div className="text-[11px] text-[#848e9f] truncate mt-0.5">
                                {r.description}
                              </div>
                            )}
                          </div>
                          <button
                            disabled={!!cloningName}
                            onClick={() => handleClone(r)}
                            className="px-3 py-1.5 rounded bg-[#00d8ff]/18 hover:bg-[#00d8ff]/30 border border-[#00d8ff]/40 text-[#00d8ff] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {cloningName === r.fullName
                              ? "Clonage..."
                              : `Cloner dans "${activeGroup?.name || "Onglet"}"`}
                          </button>
                        </div>
                      ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 2: Create Pull Request */}
        {tab === "pr" && (
          <form onSubmit={handleCreatePr} className="p-4 space-y-3 text-xs">
            {!activeRepo?.githubSlug ? (
              <div className="p-6 text-center text-[#9aa3b4]">
                Le dépôt actif n'a pas de remote <code>github.com</code> configuré.
              </div>
            ) : (
              <>
                <div className="text-[#9aa3b4]">
                  Dépôt cible :{" "}
                  <span className="text-white font-semibold">
                    {activeRepo.githubSlug}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#8d96a7] mb-1">
                      Branche source (head)
                    </label>
                    <select
                      value={prHead}
                      onChange={(e) => setPrHead(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#11141a] border border-[#2a303e] text-white"
                    >
                      {activeRepo.localBranches.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#8d96a7] mb-1">
                      Branche cible (base)
                    </label>
                    <input
                      value={prBase}
                      onChange={(e) => setPrBase(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#11141a] border border-[#2a303e] text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-[#8d96a7] mb-1">
                    Titre de la Pull Request
                  </label>
                  <input
                    required
                    value={prTitle}
                    onChange={(e) => setPrTitle(e.target.value)}
                    placeholder="Ex: feat: ajout des groupes d'onglets"
                    className="w-full px-3 py-1.5 rounded bg-[#11141a] border border-[#2a303e] text-white focus:outline-none focus:border-[#00d8ff]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#8d96a7] mb-1">
                    Description
                  </label>
                  <textarea
                    rows={5}
                    value={prBody}
                    onChange={(e) => setPrBody(e.target.value)}
                    placeholder="Résumé des changements..."
                    className="w-full px-3 py-1.5 rounded bg-[#11141a] border border-[#2a303e] text-white focus:outline-none focus:border-[#00d8ff]"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <label className="flex items-center gap-1.5 text-[#aeb7c7] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prDraft}
                      onChange={(e) => setPrDraft(e.target.checked)}
                      className="accent-[#00d8ff]"
                    />
                    <span>Créer en mode Draft</span>
                  </label>

                  <button
                    type="submit"
                    disabled={creatingPr || !prTitle.trim()}
                    className="px-4 py-2 rounded bg-[#2ecc71] text-[#0c140e] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <GitPullRequest className="w-4 h-4" />
                    {creatingPr ? "Création..." : "Créer la Pull Request"}
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {/* Tab 3: Account & Auth */}
        {tab === "account" && (
          <div className="p-4 space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-[#13161d] border border-[#262c3a] flex items-center justify-between">
              <div className="flex items-center gap-3">
                {githubStatus.avatarUrl ? (
                  <img
                    src={githubStatus.avatarUrl}
                    alt="avatar"
                    className="w-10 h-10 rounded-full"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#232836] flex items-center justify-center">
                    <GitHubIcon className="w-5 h-5 text-[#9aa3b4]" />
                  </div>
                )}
                <div>
                  <div className="font-bold text-white text-sm">
                    {githubStatus.connected
                      ? `${githubStatus.name || githubStatus.username} (@${
                          githubStatus.username
                        })`
                      : "Non connecté"}
                  </div>
                  <div className="text-[#8d96a7] text-[11px]">
                    {githubStatus.source === "gh_cli"
                      ? "Authentifié automatiquement via ton GitHub CLI (`gh`) local."
                      : githubStatus.source === "pat"
                      ? "Authentifié via Personal Access Token."
                      : "Connecte `gh auth login` dans un terminal ou colle un Token ci-dessous."}
                  </div>
                </div>
              </div>
              {githubStatus.connected && (
                <CheckCircle2 className="w-5 h-5 text-[#2ecc71]" />
              )}
            </div>

            <form onSubmit={handleSavePat} className="space-y-2.5">
              <label className="flex items-center gap-1.5 font-semibold text-[#cbd2df]">
                <KeyRound className="w-3.5 h-3.5 text-[#00d8ff]" />
                <span>Personal Access Token GitHub (optionnel si `gh` est actif)</span>
              </label>
              <input
                type="password"
                value={patInput}
                onChange={(e) => setPatInput(e.target.value)}
                placeholder="ghp_... ou github_pat_..."
                className="w-full px-3 py-2 rounded bg-[#11141a] border border-[#2a303e] text-white font-mono-code focus:outline-none focus:border-[#00d8ff]"
              />
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() =>
                    openUrl(
                      "https://github.com/settings/tokens/new?scopes=repo,read:user&description=GitTrident"
                    )
                  }
                  className="text-[#00d8ff] hover:underline cursor-pointer"
                >
                  Générer un token sur GitHub.com →
                </button>
                <button
                  type="submit"
                  disabled={savingPat}
                  className="px-4 py-1.5 rounded bg-[#00d8ff] text-[#0d1117] font-bold cursor-pointer"
                >
                  {savingPat ? "Vérification..." : "Enregistrer"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
