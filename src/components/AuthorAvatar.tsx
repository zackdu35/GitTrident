import React, { useEffect, useMemo, useState } from "react";
import { authorInitials, resolveAuthorAvatarCandidates } from "../utils/gitUi";
import type { GitHubAuthStatus } from "../types";

// Module-level cache: key -> resolved working URL (or null if all candidates failed)
const resolvedAvatarCache = new Map<string, string | null>();
const inflightLookups = new Map<string, Promise<string | null>>();

function probeImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

function resolveFirstWorkingUrl(
  cacheKey: string,
  candidates: string[]
): Promise<string | null> {
  if (resolvedAvatarCache.has(cacheKey)) {
    return Promise.resolve(resolvedAvatarCache.get(cacheKey) ?? null);
  }
  const existing = inflightLookups.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    for (const url of candidates) {
      const ok = await probeImage(url);
      if (ok) {
        resolvedAvatarCache.set(cacheKey, url);
        return url;
      }
    }
    resolvedAvatarCache.set(cacheKey, null);
    return null;
  })().finally(() => {
    inflightLookups.delete(cacheKey);
  });

  inflightLookups.set(cacheKey, task);
  return task;
}

interface Props {
  name: string;
  email: string;
  hash: string;
  githubStatus?: GitHubAuthStatus;
  className?: string;
  textClassName?: string;
}

/**
 * Safe author avatar component: preloads candidate image URLs offscreen so
 * WebKit/WKWebView never renders a broken `?` image icon.
 */
export const AuthorAvatar: React.FC<Props> = React.memo(
  ({
    name,
    email,
    hash,
    githubStatus,
    className = "w-8 h-8 rounded-[4px]",
    textClassName = "text-xs font-bold text-[#dce0ec]",
  }) => {
    const candidates = useMemo(
      () => resolveAuthorAvatarCandidates(name, email, hash, githubStatus),
      [name, email, hash, githubStatus?.connected, githubStatus?.avatarUrl, githubStatus?.username, githubStatus?.name]
    );
    const cacheKey = candidates.join("|");

    const [workingUrl, setWorkingUrl] = useState<string | null>(() =>
      cacheKey && resolvedAvatarCache.has(cacheKey)
        ? resolvedAvatarCache.get(cacheKey) ?? null
        : null
    );

    useEffect(() => {
      if (!cacheKey) {
        setWorkingUrl(null);
        return;
      }
      if (resolvedAvatarCache.has(cacheKey)) {
        setWorkingUrl(resolvedAvatarCache.get(cacheKey) ?? null);
        return;
      }
      let cancelled = false;
      resolveFirstWorkingUrl(cacheKey, candidates).then((url) => {
        if (!cancelled) setWorkingUrl(url);
      });
      return () => {
        cancelled = true;
      };
    }, [cacheKey, candidates]);

    if (workingUrl) {
      return (
        <img
          src={workingUrl}
          alt={name}
          className={`${className} object-cover shrink-0`}
        />
      );
    }

    return (
      <div
        className={`${className} bg-[#313646] flex items-center justify-center shrink-0 leading-none select-none`}
      >
        <span className={textClassName}>{authorInitials(name)}</span>
      </div>
    );
  }
);
